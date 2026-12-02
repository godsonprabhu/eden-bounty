"""Administrator Authentication API Endpoints.

Phase C13.2 — Administrator Authentication & Session Management.
Endpoints:
- POST /api/v1/auth/login
- POST /api/v1/auth/logout
- GET  /api/v1/auth/me
"""

import asyncio
import hashlib
import time
import urllib.parse
from datetime import UTC, datetime, timedelta
from typing import Annotated

import httpx
import jwt
from app.api.deps import (
    get_current_session_and_user,
    get_db,
    validate_request_origin,
    verify_csrf_token,
)
from app.core.config import settings
from app.core.login_throttle import login_failure_throttle
from app.core.security import (
    generate_csrf_token,
    generate_oauth_state,
    generate_pkce_pair,
    generate_session_token,
    hash_password,
    hash_session_token,
    make_unusable_password,
    sign_pkce_cookie,
    validate_password_policy,
    verify_dummy_password,
    verify_oauth_state,
    verify_password,
    verify_pkce_cookie,
)
from app.models.account_security import TOKEN_PURPOSE_VERIFY, AccountEmailRegistry, OAuthStateNonce
from app.models.admin import AdminSession, AdminUser
from app.models.portal import (
    PORTAL_ROLE_CUSTOMER,
    PORTAL_ROLE_INVESTOR,
    PortalUser,
)
from app.schemas.auth import (
    AdminUserMeResponse,
    AdminUserPublic,
    AuthMeResponseEnvelope,
    GoogleAuthUrlResponse,
    GoogleCallbackRequest,
    LoginRequest,
    LoginResponseData,
    LoginResponseEnvelope,
    LogoutResponseEnvelope,
    RegisterRequest,
    RegisterResponseData,
    RegisterResponseEnvelope,
    ResendVerificationRequest,
    VerifyEmailRequest,
    VerifyEmailResponseEnvelope,
)
from app.schemas.portal import PortalUserPublic
from app.services.audit import record_security_event
from app.services.password_links import (
    DELIVERY_EMAIL,
    _send_link_email,
    issue_link,
    redeem_verification_token,
)
from app.services.portal_auth import (
    PORTAL_HOME,
    authenticate_portal_user,
    create_portal_session,
    record_failed_sign_in,
)
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import delete, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/login",
    response_model=LoginResponseEnvelope,
    status_code=status.HTTP_200_OK,
    summary="Authenticate administrator and establish session",
)
async def login(
    request: Request,
    response: Response,
    login_data: LoginRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> LoginResponseEnvelope:
    """Authenticates central administrative staff.

    Enforces:
    - Origin validation if header present.
    - Constant-time password verification via Argon2id.
    - Timing-attack mitigations for unknown email addresses.
    - Layered throttling: 5 failures per account per client address, a per-address cap across
      accounts (HTTP 429), and a higher account-wide lockout (see app/core/login_throttle.py).
    - Concurrency-safe lockout updates.
    - SIGN_IN_FAILED audit events (no passwords or tokens recorded).
    - Cryptographically secure session generation with SHA-256 database storage.
    - Secure HttpOnly session cookie creation.
    - Per-session CSRF token generation.
    """
    t_start = time.perf_counter()
    # 1. Validate request origin if browser supplied Origin/Referer
    validate_request_origin(request)

    normalized_email = str(login_data.email).strip().lower()

    # 2. Per-client-address limit (password spraying across accounts) -> HTTP 429. Applies to
    #    administrators and customers alike. See app/core/login_throttle.py for all three layers.
    await login_failure_throttle.ensure_allowed(request)
    client_throttled = await login_failure_throttle.is_blocked_for_account(request, normalized_email)

    # 3. Query user with row-level lock to prevent concurrent attempt race conditions
    t_db0 = time.perf_counter()
    stmt = (
        select(AdminUser)
        .options(selectinload(AdminUser.roles))
        .where(AdminUser.email == normalized_email)
        .with_for_update()
    )
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()
    t_db1 = time.perf_counter()

    now = datetime.now(UTC)

    # 4. No administrator with this email: try a portal account (CUSTOMER or INVESTOR).
    #    The role comes strictly from the stored account record, never from client input.
    if not user:
        outcome = await authenticate_portal_user(
            db, normalized_email, login_data.password, role=None, throttled=client_throttled
        )
        portal_user = outcome.user
        if not portal_user:
            await record_failed_sign_in(
                db, request, normalized_email, portal="main", reason=outcome.reason,
                account_table="portal_users" if outcome.account else None,
                account_id=outcome.account.id if outcome.account else None,
                account_email=outcome.account.email if outcome.account else None,
            )
            if outcome.reason == "email_unverified":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Please verify your email address before signing in.",
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
            )
        await login_failure_throttle.record_success(request, normalized_email)
        portal_csrf_token = await create_portal_session(db, portal_user, request, response)
        redirect_target = PORTAL_HOME.get(portal_user.role, "/account")
        return LoginResponseEnvelope(
            success=True,
            data=LoginResponseData(
                user=PortalUserPublic.model_validate(portal_user),
                csrf_token=portal_csrf_token,
                account_type=portal_user.role,
                redirect_to=redirect_target,
            ),
        )

    async def reject(reason: str) -> None:
        await record_failed_sign_in(
            db, request, normalized_email, portal="main", reason=reason,
            account_table="admin_users", account_id=user.id, account_email=user.email,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    # 5. Handle deactivated or soft-deleted user
    if not user.is_active or user.deleted_at is not None:
        await asyncio.to_thread(verify_dummy_password)
        await reject("inactive")

    # 6. Account-wide lockout (failures from any address)
    if user.locked_until:
        if user.locked_until > now:
            await asyncio.to_thread(verify_dummy_password)
            await reject("account_locked")
        # Lockout period expired; reset counters for this attempt
        user.locked_until = None
        user.failed_login_attempts = 0

    # 7. This client address has used up its attempts for this account: refuse without touching
    #    the account-wide counter, so a single attacker cannot lock the real administrator out.
    if client_throttled:
        await asyncio.to_thread(verify_dummy_password)
        await reject("client_throttled")

    # 8. Verify password with Argon2id (offloaded to threadpool to keep event loop responsive)
    t_pw0 = time.perf_counter()
    is_valid = await asyncio.to_thread(verify_password, login_data.password, user.password_hash)
    t_pw1 = time.perf_counter()

    if not is_valid:
        user.failed_login_attempts += 1
        if user.failed_login_attempts >= settings.ACCOUNT_LOCKOUT_MAX_ATTEMPTS:
            user.locked_until = now + timedelta(minutes=settings.LOCKOUT_DURATION_MINUTES)
        await db.commit()
        await reject("bad_password")

    await login_failure_throttle.record_success(request, normalized_email)

    # 9. Successful authentication: reset lockout counters and record login timestamp
    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now

    # 8. Generate session tokens
    raw_session_token = generate_session_token()
    session_digest = hash_session_token(raw_session_token)
    csrf_token = generate_csrf_token()
    session_ttl = (
        settings.SESSION_REMEMBER_MAX_AGE_SECONDS
        if login_data.remember_me
        else settings.SESSION_MAX_AGE_SECONDS
    )
    expires_at = now + timedelta(seconds=session_ttl)

    # Extract client metadata
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")

    # 9. Store hashed session record in PostgreSQL
    new_session = AdminSession(
        id=session_digest,
        admin_user_id=user.id,
        ip_address=client_ip,
        user_agent=user_agent,
        csrf_token=csrf_token,
        expires_at=expires_at,
        created_at=now,
        last_activity_at=now,
    )
    db.add(new_session)
    await db.commit()

    # 10. Configure HttpOnly session cookie (browser-session-only by default; persistent only if remember_me=True)
    cookie_kwargs: dict[str, object] = {
        "key": settings.SESSION_COOKIE_NAME,
        "value": raw_session_token,
        "path": settings.SESSION_COOKIE_PATH,
        "secure": settings.session_cookie_secure,
        "httponly": settings.SESSION_COOKIE_HTTPONLY,
        "samesite": settings.SESSION_COOKIE_SAMESITE,
    }
    if login_data.remember_me:
        cookie_kwargs["max_age"] = session_ttl
        cookie_kwargs["expires"] = expires_at
    response.set_cookie(**cookie_kwargs)

    t_end = time.perf_counter()
    response.headers["Server-Timing"] = (
        f"db;dur={(t_db1 - t_db0) * 1000:.1f}, "
        f"argon2;dur={(t_pw1 - t_pw0) * 1000:.1f}, "
        f"total;dur={(t_end - t_start) * 1000:.1f}"
    )

    role_ids = [role.id for role in user.roles]
    redirect_target = "/admin/change-password" if getattr(user, "must_change_password", False) else "/admin"

    return LoginResponseEnvelope(
        success=True,
        data=LoginResponseData(
            user=AdminUserPublic(
                id=user.id,
                email=user.email,
                first_name=user.first_name,
                last_name=user.last_name,
                job_title=user.job_title,
                roles=role_ids,
                must_change_password=getattr(user, "must_change_password", False),
            ),
            csrf_token=csrf_token,
            account_type="ADMIN",
            redirect_to=redirect_target,
        ),
    )


@router.post(
    "/logout",
    response_model=LogoutResponseEnvelope,
    status_code=status.HTTP_200_OK,
    summary="Terminate active administrator session",
    dependencies=[Depends(verify_csrf_token)],
)
async def logout(
    request: Request,
    response: Response,
    auth: Annotated[tuple[AdminSession, AdminUser], Depends(get_current_session_and_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> LogoutResponseEnvelope:
    """Terminates the active administrator session and removes the session cookie.

    Requires:
    - Active authenticated session cookie.
    - Valid X-CSRF-Token header matching session CSRF token.
    - Allowed origin header.
    """
    admin_session, admin_user = auth

    # Revoke session in database and record the sign-out
    await db.delete(admin_session)
    record_security_event(db, "ADMIN_LOGOUT", "admin_users", admin_user.id, actor_admin=admin_user, request=request)
    await db.commit()

    # Clear session cookie in browser
    response.delete_cookie(
        key=settings.SESSION_COOKIE_NAME,
        path=settings.SESSION_COOKIE_PATH,
        secure=settings.session_cookie_secure,
        httponly=settings.SESSION_COOKIE_HTTPONLY,
        samesite=settings.SESSION_COOKIE_SAMESITE,
    )

    return LogoutResponseEnvelope(
        success=True,
        message="Logged out successfully",
    )


@router.get(
    "/me",
    response_model=AuthMeResponseEnvelope,
    status_code=status.HTTP_200_OK,
    summary="Retrieve authenticated administrator identity",
)
async def get_me(
    auth: Annotated[tuple[AdminSession, AdminUser], Depends(get_current_session_and_user)],
) -> AuthMeResponseEnvelope:
    """Returns profile, assigned roles, and active session CSRF token for authenticated administrator."""
    session, user = auth
    role_ids = [role.id for role in user.roles]

    return AuthMeResponseEnvelope(
        success=True,
        data=AdminUserMeResponse(
            id=user.id,
            email=user.email,
            first_name=user.first_name,
            last_name=user.last_name,
            job_title=user.job_title,
            roles=role_ids,
            must_change_password=getattr(user, "must_change_password", False),
            last_login_at=user.last_login_at,
            csrf_token=session.csrf_token,
        ),
    )


@router.post(
    "/register",
    response_model=RegisterResponseEnvelope,
    status_code=status.HTTP_201_CREATED,
    summary="Public registration for customer or investor portal accounts",
)
async def register(
    request: Request,
    payload: RegisterRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RegisterResponseEnvelope:
    validate_request_origin(request)
    await login_failure_throttle.ensure_allowed(request)

    # 1. Role gating: only CUSTOMER or INVESTOR
    if payload.role not in (PORTAL_ROLE_CUSTOMER, PORTAL_ROLE_INVESTOR):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Registration is only available for customer and investor accounts.",
        )

    # 2. Validate password strength against company policy
    valid_password, reason = validate_password_policy(payload.password)
    if not valid_password:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=reason or "Password does not meet security requirements.")

    normalized_email = str(payload.email).strip().lower()

    # 3. Check for existing email in account_email_registry across admin and portal tables
    reg_stmt = select(AccountEmailRegistry).where(AccountEmailRegistry.email_normalized == normalized_email)
    existing_reg = (await db.execute(reg_stmt)).scalar_one_or_none()
    if existing_reg:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    # 4. Hash password with Argon2id
    password_hash = hash_password(payload.password)

    now = datetime.now(UTC)
    auto_verify = settings.should_auto_verify_on_register

    # 5. Create portal user (auto-verified in preview/development mode without SMTP)
    new_user = PortalUser(
        email=normalized_email,
        password_hash=password_hash,
        role=payload.role,
        full_name=payload.full_name.strip(),
        company_name=payload.company_name.strip() if payload.company_name else None,
        contact_number=payload.contact_number.strip() if payload.contact_number else None,
        country=payload.country.strip() if payload.country else None,
        is_active=True,
        email_verified_at=now if auto_verify else None,
        created_by_admin_id=None,
    )
    db.add(new_user)
    await db.flush()

    # 6. Issue email verification token (when verification is required)
    if auto_verify:
        delivery = "AUTO_VERIFIED"
        message = "Account created successfully. You may now sign in."
    else:
        issued = await issue_link(db, new_user, TOKEN_PURPOSE_VERIFY, request=request)
        delivery = issued.delivery
        if issued.delivery == DELIVERY_EMAIL:
            await _send_link_email(new_user.email, new_user.full_name, issued)
            message = "Account created successfully. A verification link has been sent to your email address."
        else:
            message = (
                "Account created successfully. Because email delivery is operating in manual verification mode, "
                "your activation link must be retrieved through an authorized administrator."
            )

    record_security_event(
        db,
        f"PUBLIC_REGISTER_{payload.role}",
        "portal_users",
        new_user.id,
        actor_email=new_user.email,
        new_state={"role": payload.role, "delivery": delivery, "auto_verified": auto_verify},
        request=request,
    )
    await db.commit()
    await db.refresh(new_user)

    return RegisterResponseEnvelope(
        success=True,
        data=RegisterResponseData(
            user=PortalUserPublic.model_validate(new_user),
            delivery=delivery,
            verification_link=None,
            message=message,
        ),
    )


@router.post(
    "/verify-email",
    response_model=VerifyEmailResponseEnvelope,
    status_code=status.HTTP_200_OK,
    summary="Verify account email address using single-use verification token",
)
async def verify_email(
    request: Request,
    payload: VerifyEmailRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VerifyEmailResponseEnvelope:
    validate_request_origin(request)
    user = await redeem_verification_token(db, payload.token, request=request)
    redirect_target = PORTAL_HOME.get(user.role, "/login")
    return VerifyEmailResponseEnvelope(
        success=True,
        message="Email address verified successfully. You may now sign in.",
        redirect_to=redirect_target,
    )


@router.post(
    "/resend-verification",
    status_code=status.HTTP_200_OK,
    summary="Resend verification email to unverified account",
)
async def resend_verification(
    request: Request,
    payload: ResendVerificationRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, str | bool]:
    validate_request_origin(request)
    await login_failure_throttle.ensure_allowed(request)
    email = str(payload.email).strip().lower()

    stmt = select(PortalUser).where(PortalUser.email == email).with_for_update()
    user = (await db.execute(stmt)).scalar_one_or_none()

    if user and user.email_verified_at is None and user.is_active:
        issued = await issue_link(db, user, TOKEN_PURPOSE_VERIFY, request=request)
        if issued.delivery == DELIVERY_EMAIL:
            await _send_link_email(user.email, user.full_name, issued)
        await db.commit()

    return {
        "success": True,
        "message": "If an unverified account exists for this email address, a verification link has been sent or queued.",
    }


GOOGLE_PKCE_COOKIE = "eb_google_pkce"
GOOGLE_PKCE_COOKIE_PATH = "/api/v1/auth/google/callback"
GOOGLE_OAUTH_STATE_TTL_SECONDS = 900


def _resolve_google_redirect_uri() -> str:
    configured = settings.GOOGLE_REDIRECT_URI.strip()
    if configured:
        return configured
    return f"{settings.PUBLIC_SITE_URL.rstrip('/')}/auth/google/callback"


def _clear_pkce_cookie(resp: Response) -> None:
    resp.delete_cookie(
        key=GOOGLE_PKCE_COOKIE,
        path=GOOGLE_PKCE_COOKIE_PATH,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
    )


async def _record_oauth_state(db: AsyncSession, state: str, role: str) -> None:
    """Persists the SHA-256 digest of a newly issued OAuth state token in PostgreSQL."""
    now = datetime.now(UTC)
    state_hash = hashlib.sha256(state.encode("utf-8")).hexdigest()
    try:
        await db.execute(
            delete(OAuthStateNonce).where(OAuthStateNonce.expires_at < now - timedelta(days=1))
        )
        db.add(
            OAuthStateNonce(
                state_hash=state_hash,
                role=role,
                expires_at=now + timedelta(seconds=GOOGLE_OAUTH_STATE_TTL_SECONDS),
            )
        )
        await db.commit()
    except SQLAlchemyError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication state store is temporarily unavailable. Please try again.",
        ) from exc


async def _consume_oauth_state_atomically(db: AsyncSession, state: str, role: str, now: datetime) -> bool:
    """Atomically consumes an unexpired, unused OAuth state nonce in PostgreSQL."""
    state_hash = hashlib.sha256(state.encode("utf-8")).hexdigest()
    try:
        stmt = (
            update(OAuthStateNonce)
            .where(
                OAuthStateNonce.state_hash == state_hash,
                OAuthStateNonce.role == role,
                OAuthStateNonce.consumed_at.is_(None),
                OAuthStateNonce.expires_at > now,
            )
            .values(consumed_at=now)
            .returning(OAuthStateNonce.state_hash)
        )
        consumed = (await db.execute(stmt)).scalar_one_or_none()
        await db.commit()
        return consumed is not None
    except SQLAlchemyError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication state store is temporarily unavailable. Please try again.",
        ) from exc


@router.get(
    "/google/url",
    response_model=GoogleAuthUrlResponse,
    summary="Get Google OAuth authorization URL",
)
async def google_auth_url(
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    role: str = "CUSTOMER",
) -> GoogleAuthUrlResponse:
    if role not in (PORTAL_ROLE_CUSTOMER, PORTAL_ROLE_INVESTOR):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google sign-in is only available for customer and investor accounts.",
        )

    if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
        return GoogleAuthUrlResponse(
            configured=False,
            url=None,
            state=None,
            message="Google OAuth 2.0 is not configured on this server.",
        )

    state = generate_oauth_state(role, settings.APP_SECRET_KEY)
    await _record_oauth_state(db, state, role)
    code_verifier, code_challenge = generate_pkce_pair()
    pkce_cookie_val = sign_pkce_cookie(state, code_verifier, settings.APP_SECRET_KEY)
    response.set_cookie(
        key=GOOGLE_PKCE_COOKIE,
        value=pkce_cookie_val,
        max_age=GOOGLE_OAUTH_STATE_TTL_SECONDS,
        path=GOOGLE_PKCE_COOKIE_PATH,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
    )

    redirect_uri = _resolve_google_redirect_uri()
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "code_challenge": code_challenge,
        "code_challenge_method": "S256",
        "access_type": "offline",
        "prompt": "select_account",
    }
    url = f"https://accounts.google.com/o/oauth2/v2/auth?{urllib.parse.urlencode(params)}"
    return GoogleAuthUrlResponse(
        configured=True,
        url=url,
        state=state,
        message=None,
    )


@router.get(
    "/google/callback",
    summary="Google OAuth 2.0 browser redirect handler",
)
async def google_callback_redirect(request: Request):
    """Handles direct browser redirects from Google and forwards them to the frontend callback view."""
    qs = str(request.query_params)
    dest = f"{settings.PUBLIC_SITE_URL.rstrip('/')}/auth/google/callback"
    if qs:
        dest = f"{dest}?{qs}"
    return RedirectResponse(url=dest, status_code=status.HTTP_303_SEE_OTHER)


GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ("https://accounts.google.com", "accounts.google.com")
_google_jwks_cache: tuple[datetime, dict] | None = None


async def _fetch_google_jwks(client: httpx.AsyncClient, *, force_refresh: bool = False) -> dict:
    """Fetches and caches Google's OIDC JWKS keys for server-side ID token signature verification."""
    global _google_jwks_cache
    now = datetime.now(UTC)
    if not force_refresh and _google_jwks_cache is not None:
        cached_at, cached_jwks = _google_jwks_cache
        if (now - cached_at) < timedelta(minutes=15):
            return cached_jwks
    resp = await client.get(GOOGLE_JWKS_URL)
    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to retrieve Google verification keys. Please try again.",
        )
    jwks = resp.json()
    _google_jwks_cache = (now, jwks)
    return jwks


async def _verify_google_id_token(client: httpx.AsyncClient, id_token: str, client_id: str) -> dict:
    """Verifies a Google OIDC ID token's signature, issuer, audience, expiry, and email verification."""
    try:
        header = jwt.get_unverified_header(id_token)
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Google ID token header.",
        ) from exc

    kid = header.get("kid")
    jwks = await _fetch_google_jwks(client)
    key_dict = next((k for k in jwks.get("keys", []) if k.get("kid") == kid), None)
    if key_dict is None:
        # Key may have rotated; force-refresh once
        jwks = await _fetch_google_jwks(client, force_refresh=True)
        key_dict = next((k for k in jwks.get("keys", []) if k.get("kid") == kid), None)
    if key_dict is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to verify Google ID token signing key.",
        )

    try:
        signing_key = jwt.PyJWK.from_dict(key_dict).key
        claims = jwt.decode(
            id_token,
            key=signing_key,
            algorithms=["RS256"],
            audience=client_id,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google authentication token has expired. Please try again.",
        ) from exc
    except jwt.InvalidAudienceError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google authentication token audience mismatch.",
        ) from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google ID token signature or claims verification failed.",
        ) from exc

    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google authentication token issuer is not trusted.",
        )

    email = str(claims.get("email", "")).strip().lower()
    if not email or claims.get("email_verified") is not True:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A verified email address is required from Google.",
        )
    return claims


@router.post(
    "/google/callback",
    response_model=LoginResponseEnvelope,
    summary="Google OAuth 2.0 exchange and session establishment",
)
async def google_callback(
    request: Request,
    response: Response,
    payload: GoogleCallbackRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> LoginResponseEnvelope | JSONResponse:
    try:
        validate_request_origin(request)
        await login_failure_throttle.ensure_allowed(request)

        # 1. Verify state token HMAC, expiration, and PKCE cookie binding
        valid_state, state_role = verify_oauth_state(payload.state, settings.APP_SECRET_KEY)
        if not valid_state or not state_role:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired Google OAuth state. Please try again.",
            )

        code_verifier = verify_pkce_cookie(
            request.cookies.get(GOOGLE_PKCE_COOKIE),
            payload.state,
            settings.APP_SECRET_KEY,
        )
        if not code_verifier:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Missing or invalid Google PKCE verification session. Please try again.",
            )

        effective_role = payload.role or state_role
        if payload.role and payload.role != state_role:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="State token role does not match request role.",
            )

        # 2. Role gating
        if effective_role not in (PORTAL_ROLE_CUSTOMER, PORTAL_ROLE_INVESTOR):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Google authentication is not permitted for administrative roles.",
            )

        now = datetime.now(UTC)
        if not await _consume_oauth_state_atomically(db, payload.state, effective_role, now):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid, expired, or already used Google OAuth authorization state. Please sign in again.",
            )

        # 3. Server-side token exchange (with PKCE code_verifier) and OIDC ID token verification
        if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Google OAuth credentials are not configured on this server.",
            )

        redirect_uri = _resolve_google_redirect_uri()
        token_url = "https://oauth2.googleapis.com/token"
        async with httpx.AsyncClient(timeout=10.0) as client:
            token_resp = await client.post(
                token_url,
                data={
                    "client_id": settings.GOOGLE_CLIENT_ID,
                    "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    "code": payload.code,
                    "code_verifier": code_verifier,
                    "grant_type": "authorization_code",
                    "redirect_uri": redirect_uri,
                },
            )
            if token_resp.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Failed to exchange authorization code with Google.",
                )
            token_data = token_resp.json()
            id_token = token_data.get("id_token")
            if not id_token or not isinstance(id_token, str):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Google did not return a valid ID token.",
                )
            claims = await _verify_google_id_token(client, id_token, settings.GOOGLE_CLIENT_ID)

        email = str(claims["email"]).strip().lower()
        google_id = str(claims["sub"])
        name = str(claims.get("name") or email.split("@")[0])

        # 4. Account takeover & privilege escalation prevention:
        # Check if this email belongs to an administrator account
        admin_stmt = select(AdminUser).where(AdminUser.email == email)
        if (await db.execute(admin_stmt)).scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Administrator accounts must authenticate using corporate credentials, not public Google sign-in.",
            )

        # 5. Check existing portal user
        portal_stmt = select(PortalUser).where(PortalUser.email == email).with_for_update()
        user = (await db.execute(portal_stmt)).scalar_one_or_none()

        if user:
            if user.role != effective_role:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"This account is registered for the {user.role.lower()} portal. Please sign in through the correct portal.",
                )
            if user.archived_at is not None:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account has been archived.")
            if not user.is_active:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account has been deactivated.")
            if user.locked_until and user.locked_until > now:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This account is temporarily locked. Please try again later.",
                )
            if user.google_id and user.google_id != google_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This email is linked to a different Google account.",
                )
            if not user.google_id:
                if effective_role == PORTAL_ROLE_INVESTOR and user.email_verified_at is None:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Investor account email must be verified before linking a Google identity.",
                    )
                user.google_id = google_id
            if user.email_verified_at is None:
                user.email_verified_at = now
            user.failed_login_attempts = 0
            user.locked_until = None
            user.last_login_at = now
        else:
            if effective_role == PORTAL_ROLE_INVESTOR:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="No authorized investor account exists for this Google identity. Investor access requires prior administrative approval.",
                )
            user = PortalUser(
                email=email,
                password_hash=make_unusable_password(),
                role=effective_role,
                full_name=name,
                is_active=True,
                email_verified_at=now,
                google_id=google_id,
                created_by_admin_id=None,
            )
            db.add(user)
            await db.flush()

        record_security_event(
            db,
            f"GOOGLE_AUTH_LOGIN_{effective_role}",
            "portal_users",
            user.id,
            actor_email=user.email,
            new_state={"role": effective_role, "google_id_linked": True},
            request=request,
        )
        await db.commit()
        await db.refresh(user)

        # 6. Establish portal session, issue role cookie, and clear temporary PKCE cookie
        csrf_token = await create_portal_session(db, user, request, response)
        _clear_pkce_cookie(response)
        return LoginResponseEnvelope(
            success=True,
            data=LoginResponseData(
                user=PortalUserPublic.model_validate(user),
                csrf_token=csrf_token,
                account_type=user.role,
                redirect_to=PORTAL_HOME[user.role],
            ),
        )
    except HTTPException as exc:
        err_resp = JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
            headers=exc.headers or None,
        )
        _clear_pkce_cookie(err_resp)
        return err_resp
