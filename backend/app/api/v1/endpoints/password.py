"""Public password endpoints for customer and investor accounts (security remediation, finding 1).

- POST /api/v1/auth/password/otp/request — request a 6-digit single-use OTP via email.
- POST /api/v1/auth/password/otp/verify  — verify 6-digit OTP and obtain a single-use reset ticket.
- POST /api/v1/auth/password/otp/reset   — update password with reset ticket and invalidate all sessions.
- POST /api/v1/auth/password/forgot      — legacy alias to otp/request for compatibility.
- POST /api/v1/auth/password/status      — check an invitation/reset link before showing the form.
- POST /api/v1/auth/password/reset       — legacy link-based password completion.

Administrator passwords are not handled here: administrators are provisioned and reset with the
``create-admin`` CLI (DEPLOYMENT_GUIDE.md). A forgot-password request for an administrator email
gets the same generic answer as an unknown address and does nothing.
"""

import asyncio
from datetime import UTC, datetime, timedelta
import hashlib
import logging
import secrets
from typing import Annotated
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, validate_request_origin
from app.core.config import settings
from app.core.login_throttle import login_failure_throttle, password_reset_throttle
from app.core.rate_limit import get_client_ip
from app.core.security import (
    constant_time_compare,
    hash_password,
    hash_session_token,
    validate_password_policy,
    verify_dummy_password,
)
from app.models.account_security import PortalPasswordResetOtp, TOKEN_PURPOSE_RESET
from app.models.admin import AdminUser
from app.models.portal import PortalSession, PortalUser
from app.schemas.portal import (
    CompletePasswordLinkIn,
    Envelope,
    ForgotPasswordIn,
    LinkCompletedOut,
    LinkStatusOut,
    LinkTokenIn,
    Message,
    RequestPasswordOtpIn,
    ResetPasswordWithOtpIn,
    VerifyPasswordOtpIn,
    VerifyPasswordOtpOut,
)
from app.services.audit import record_security_event
from app.services.mailer import email_delivery_available, send_password_reset_otp_email
from app.services.password_links import (
    DELIVERY_EMAIL,
    deliver_in_background,
    delivery_mode,
    find_valid_token,
    issue_link,
    login_path_for,
    redeem_link,
    revoke_outstanding_tokens,
)

router = APIRouter(prefix="/auth/password", tags=["Authentication: password links"])
logger = logging.getLogger(__name__)


def _request_id(request: Request) -> str:
    return request.headers.get("x-request-id") or str(uuid.uuid4())

INVALID_LINK = "This link is invalid or has expired. Please request a new one."
GENERIC_OTP_RESPONSE = (
    "If an account is associated with this email address, a 6-digit verification code has been dispatched. "
    "The code expires in 5 minutes."
)


def generate_numeric_otp(length: int = 6) -> str:
    """Generates a cryptographically secure numeric OTP using OS CSPRNG."""
    return "".join(secrets.choice("0123456789") for _ in range(length))


@router.post("/otp/request", response_model=Message, status_code=status.HTTP_202_ACCEPTED)
async def request_password_otp(
    payload: RequestPasswordOtpIn,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Message:
    """Initiates password recovery via 6-digit email OTP.

    Refuses with HTTP 503 if email delivery is unavailable or provider delivery fails,
    so the UI never falsely claims an OTP was dispatched. Timing-safe generic responses
    prevent email enumeration attacks, and administrator emails are explicitly blocked.
    """
    validate_request_origin(request)
    await password_reset_throttle.check_ip(request)

    if not email_delivery_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Password recovery email delivery is currently unavailable. "
                "Please contact an administrator for assistance."
            ),
        )

    email = str(payload.email).strip().lower()
    await password_reset_throttle.check_resend_cooldown(email)

    if not await password_reset_throttle.allow_email(email):
        return Message(message=GENERIC_OTP_RESPONSE)

    # 1. Never allow administrator password recovery through customer/investor OTP flow
    admin_stmt = select(AdminUser.id).where(AdminUser.email == email)
    admin_id = (await db.execute(admin_stmt)).scalar_one_or_none()
    if admin_id:
        await asyncio.to_thread(verify_dummy_password)
        record_security_event(
            db,
            "ADMIN_PASSWORD_RESET_OTP_REFUSED",
            "admin_users",
            admin_id,
            actor_email=email,
            new_state={"reason": "admin_not_allowed_in_portal_recovery"},
            request=request,
        )
        await db.commit()
        return Message(message=GENERIC_OTP_RESPONSE)

    # 2. Check for active, non-archived portal user
    portal_stmt = select(PortalUser).where(PortalUser.email == email).with_for_update()
    user = (await db.execute(portal_stmt)).scalar_one_or_none()

    now = datetime.now(UTC)
    if user and user.is_active and user.archived_at is None and user.auth_provider != "SUPABASE":
        # Invalidate any earlier unverified or active OTPs for this user
        await db.execute(
            update(PortalPasswordResetOtp)
            .where(
                PortalPasswordResetOtp.portal_user_id == user.id,
                PortalPasswordResetOtp.used_at.is_(None),
            )
            .values(used_at=now)
        )

        # Generate 6-digit cryptographically secure OTP
        otp = generate_numeric_otp(6)
        salt = secrets.token_hex(16)
        otp_hash = hashlib.sha256(f"{salt}{otp}".encode("utf-8")).hexdigest()
        ttl_minutes = settings.PASSWORD_RESET_OTP_TTL_MINUTES
        expires_at = now + timedelta(minutes=ttl_minutes)

        otp_record = PortalPasswordResetOtp(
            portal_user_id=user.id,
            otp_hash=otp_hash,
            salt=salt,
            attempts=0,
            max_attempts=5,
            created_at=now,
            expires_at=expires_at,
            verified_at=None,
            used_at=None,
            reset_token_hash=None,
            requested_ip=get_client_ip(request),
        )
        db.add(otp_record)

        sent = await send_password_reset_otp_email(user.email, user.full_name, otp)
        if not sent:
            # Invalidate the undelivered OTP immediately so nothing usable remains
            otp_record.used_at = now
            record_security_event(
                db,
                f"{user.role}_PASSWORD_RESET_OTP_EMAIL_FAILED",
                "portal_users",
                user.id,
                actor_email=user.email,
                new_state={"delivery": "EMAIL", "otp_invalidated": True},
                request=request,
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to send verification code email at this time. Please try again later.",
            )

        record_security_event(
            db,
            f"{user.role}_PASSWORD_RESET_OTP_REQUESTED",
            "portal_users",
            user.id,
            actor_email=user.email,
            new_state={"delivery": "EMAIL", "expires_in_minutes": ttl_minutes},
            request=request,
        )
        await db.commit()
    else:
        await asyncio.to_thread(verify_dummy_password)

    return Message(message=GENERIC_OTP_RESPONSE)


@router.post("/otp/verify", response_model=Envelope[VerifyPasswordOtpOut])
async def verify_password_otp(
    payload: VerifyPasswordOtpIn,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Envelope[VerifyPasswordOtpOut]:
    """Verifies a single-use 6-digit OTP and generates an ephemeral reset ticket."""
    validate_request_origin(request)
    await login_failure_throttle.ensure_allowed(request)
    req_id = _request_id(request)
    email = str(payload.email).strip().lower()
    clean_otp = str(payload.otp).strip()

    portal_stmt = select(PortalUser).where(PortalUser.email == email)
    user = (await db.execute(portal_stmt)).scalar_one_or_none()
    if not user or not user.is_active or user.archived_at is not None or user.auth_provider == "SUPABASE":
        logger.warning(
            "OTP verify rejected request_id=%s account_type=%s otp_id=none expired=unknown result=rejected reason=inactive_or_unknown_user",
            req_id,
            user.role if user else "UNKNOWN",
        )
        await asyncio.to_thread(verify_dummy_password)
        await login_failure_throttle.record_failure(request)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )

    now = datetime.now(UTC)
    otp_stmt = (
        select(PortalPasswordResetOtp)
        .where(
            PortalPasswordResetOtp.portal_user_id == user.id,
            PortalPasswordResetOtp.verified_at.is_(None),
            PortalPasswordResetOtp.used_at.is_(None),
        )
        .order_by(PortalPasswordResetOtp.created_at.desc())
        .with_for_update()
    )
    otp_record = (await db.execute(otp_stmt)).scalars().first()

    if not otp_record or otp_record.expires_at <= now:
        expired = bool(otp_record and otp_record.expires_at <= now)
        if otp_record and otp_record.expires_at <= now:
            otp_record.used_at = now
            await db.commit()
        logger.warning(
            "OTP verify rejected request_id=%s account_type=%s otp_id=%s expired=%s result=rejected reason=%s",
            req_id,
            user.role,
            str(otp_record.id) if otp_record else "none",
            expired,
            "expired" if expired else "no_active_otp",
        )
        await login_failure_throttle.record_failure(request)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code has expired. Please request a new code.",
        )

    if otp_record.attempts >= otp_record.max_attempts:
        otp_record.used_at = now
        await db.commit()
        logger.warning(
            "OTP verify rejected request_id=%s account_type=%s otp_id=%s expired=false result=rejected reason=max_attempts_exceeded",
            req_id,
            user.role,
            str(otp_record.id),
        )
        await login_failure_throttle.record_failure(request)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Too many incorrect attempts. This code has been invalidated. Please request a new code.",
        )

    expected_hash = hashlib.sha256(f"{otp_record.salt}{clean_otp}".encode("utf-8")).hexdigest()
    if not constant_time_compare(otp_record.otp_hash, expected_hash):
        otp_record.attempts += 1
        if otp_record.attempts >= otp_record.max_attempts:
            otp_record.used_at = now
        await db.commit()
        await login_failure_throttle.record_failure(request)
        remaining = max(0, otp_record.max_attempts - otp_record.attempts)
        logger.warning(
            "OTP verify rejected request_id=%s account_type=%s otp_id=%s expired=false result=rejected reason=otp_mismatch",
            req_id,
            user.role,
            str(otp_record.id),
        )
        if remaining > 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid verification code. {remaining} attempt(s) remaining.",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Too many incorrect attempts. This code has been invalidated. Please request a new code.",
        )

    # Valid OTP verified: generate single-use reset ticket valid for 10 minutes
    otp_record.verified_at = now
    raw_reset_token = secrets.token_urlsafe(32)
    otp_record.reset_token_hash = hash_session_token(raw_reset_token)
    otp_record.expires_at = now + timedelta(minutes=10)
    record_security_event(
        db,
        f"{user.role}_PASSWORD_RESET_OTP_VERIFIED",
        "portal_users",
        user.id,
        actor_email=user.email,
        new_state={"verified": True},
        request=request,
    )
    await db.commit()
    logger.info(
        "OTP verify succeeded request_id=%s account_type=%s otp_id=%s expired=false result=verified reason=none",
        req_id,
        user.role,
        str(otp_record.id),
    )

    return Envelope(
        data=VerifyPasswordOtpOut(
            success=True,
            reset_token=raw_reset_token,
            message="Verification code confirmed. You may now set a new password.",
        )
    )


@router.post("/otp/reset", response_model=Envelope[LinkCompletedOut])
async def reset_password_with_otp(
    payload: ResetPasswordWithOtpIn,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Envelope[LinkCompletedOut]:
    """Sets a new password using a verified OTP reset ticket, invalidating all active sessions."""
    validate_request_origin(request)
    await login_failure_throttle.ensure_allowed(request)
    now = datetime.now(UTC)

    digest = hash_session_token(payload.reset_token.strip())
    stmt = (
        select(PortalPasswordResetOtp, PortalUser)
        .join(PortalUser, PortalPasswordResetOtp.portal_user_id == PortalUser.id)
        .where(
            PortalPasswordResetOtp.reset_token_hash == digest,
            PortalPasswordResetOtp.verified_at.is_not(None),
            PortalPasswordResetOtp.used_at.is_(None),
        )
        .with_for_update()
    )
    result = (await db.execute(stmt)).first()
    if not result:
        await login_failure_throttle.record_failure(request)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset session. Please request a new code.",
        )

    otp_record, user = result
    if not user.is_active or user.archived_at is not None or user.auth_provider == "SUPABASE":
        otp_record.used_at = now
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset session. Please request a new code.",
        )
    if otp_record.expires_at <= now:
        otp_record.used_at = now
        await db.commit()
        await login_failure_throttle.record_failure(request)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reset session has expired. Please request a new code.",
        )

    # Validate password policy
    is_valid, reason = validate_password_policy(payload.new_password)
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=reason or "Password does not meet security requirements.",
        )

    # Invalidate OTP record and any other outstanding OTPs for this user
    otp_record.used_at = now
    await db.execute(
        update(PortalPasswordResetOtp)
        .where(
            PortalPasswordResetOtp.portal_user_id == user.id,
            PortalPasswordResetOtp.used_at.is_(None),
        )
        .values(used_at=now)
    )

    # Update password and clear lockouts
    user.password_hash = hash_password(payload.new_password)
    user.password_changed_at = now
    user.failed_login_attempts = 0
    user.locked_until = None
    if user.email_verified_at is None:
        user.email_verified_at = now

    # Invalidate all active sessions for this account across devices
    await db.execute(delete(PortalSession).where(PortalSession.portal_user_id == user.id))
    # Revoke any outstanding invitation or verification links
    await revoke_outstanding_tokens(db, user, now)

    record_security_event(
        db,
        f"{user.role}_PASSWORD_RESET_OTP_COMPLETED",
        "portal_users",
        user.id,
        actor_email=user.email,
        new_state={"sessions_revoked": True},
        request=request,
    )
    await db.commit()

    return Envelope(data=LinkCompletedOut(account_type=user.role, login_path=login_path_for(user.role)))


# ---------------------------------------------------------------- Backward-compatible legacy endpoints
def forgot_response(mode: str) -> str:
    """Wording depends only on the global delivery mode, never on the address submitted."""
    if mode == DELIVERY_EMAIL:
        return (
            "If an account exists for this email address, a password reset link has been sent to it. "
            f"The link expires in {settings.RESET_TOKEN_TTL_MINUTES} minutes."
        )
    return (
        "If an account exists for this email address, your request has been recorded and our team "
        "will contact you through your registered details to help you reset your password."
    )


@router.post("/forgot", response_model=Message, status_code=status.HTTP_202_ACCEPTED)
async def forgot_password(
    payload: ForgotPasswordIn,
    request: Request,
    background: BackgroundTasks,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Message:
    """Never reveals whether the address belongs to an account. Email is sent after the response
    is returned, so response time does not depend on it either."""
    validate_request_origin(request)
    await password_reset_throttle.check_ip(request)
    mode = delivery_mode()
    email = str(payload.email).strip().lower()

    if await password_reset_throttle.allow_email(email):
        user = (await db.execute(select(PortalUser).where(PortalUser.email == email))).scalar_one_or_none()
        if user is not None and user.is_active and user.archived_at is None and user.auth_provider != "SUPABASE":
            if mode == DELIVERY_EMAIL:
                issued = await issue_link(db, user, TOKEN_PURPOSE_RESET, request=request)
                background.add_task(deliver_in_background, user.id, user.role, user.email, user.full_name, issued)
            record_security_event(
                db, f"{user.role}_PASSWORD_RESET_REQUESTED", "portal_users", user.id,
                actor_email=user.email, new_state={"delivery": mode}, request=request,
            )
            await db.commit()

    return Message(message=forgot_response(mode))


@router.post("/status", response_model=Envelope[LinkStatusOut])
async def link_status(
    payload: LinkTokenIn,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Envelope[LinkStatusOut]:
    validate_request_origin(request)
    await login_failure_throttle.ensure_allowed(request)
    found = await find_valid_token(db, payload.token)
    if not found:
        await login_failure_throttle.record_failure(request)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=INVALID_LINK)
    token, user = found
    return Envelope(
        data=LinkStatusOut(
            purpose=token.purpose, account_type=user.role, login_path=login_path_for(user.role), expires_at=token.expires_at
        )
    )


@router.post("/reset", response_model=Envelope[LinkCompletedOut])
async def complete_password_link(
    payload: CompletePasswordLinkIn,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Envelope[LinkCompletedOut]:
    validate_request_origin(request)
    await login_failure_throttle.ensure_allowed(request)
    user = await redeem_link(db, payload.token, payload.new_password, request)
    if user is None:
        await db.rollback()
        await login_failure_throttle.record_failure(request)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=INVALID_LINK)
    return Envelope(data=LinkCompletedOut(account_type=user.role, login_path=login_path_for(user.role)))


__all__ = ["INVALID_LINK", "router"]
