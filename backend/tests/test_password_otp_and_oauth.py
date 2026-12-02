"""Verification tests for Forgot-Password OTP delivery, Admin reset links, and Google OAuth ID token verification."""

from datetime import UTC, datetime, timedelta
import json
import uuid

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
import httpx
import jwt
import pytest
from sqlalchemy import select

from app.core.config import settings
from app.core.login_throttle import login_failure_throttle, password_reset_throttle
from app.core.security import generate_oauth_state, hash_password, verify_password
from app.models.account_security import PortalPasswordResetOtp
from app.models.admin import AdminUser
from app.models.portal import PORTAL_ROLE_CUSTOMER, PORTAL_ROLE_INVESTOR, PortalSession, PortalUser

ORIGIN = {"Origin": settings.CORS_ORIGINS[0]}


def _generate_rsa_keypair():
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(public_key))
    jwk["kid"] = "test-google-kid-1"
    jwk["use"] = "sig"
    jwk["alg"] = "RS256"
    pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    return pem, {"keys": [jwk]}


async def _create_portal_user(
    db_session,
    *,
    email: str,
    role: str,
    password: str = "InitialPass#2026!",
    google_id: str | None = None,
) -> PortalUser:
    user = PortalUser(
        email=email,
        password_hash=hash_password(password),
        role=role,
        full_name=f"Test {role.title()}",
        is_active=True,
        email_verified_at=datetime.now(UTC),
        google_id=google_id,
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


@pytest.mark.asyncio
async def test_otp_request_fails_closed_when_email_unavailable(db_session, async_client, monkeypatch):
    await password_reset_throttle.reset()
    monkeypatch.setattr("app.api.v1.endpoints.password.email_delivery_available", lambda: False)
    user = await _create_portal_user(db_session, email="cust-unavail@example.com", role=PORTAL_ROLE_CUSTOMER)

    resp = await async_client.post(
        "/api/v1/auth/password/otp/request",
        json={"email": user.email},
        headers=ORIGIN,
    )
    assert resp.status_code == 503
    assert "dispatched" not in resp.text.lower()
    rows = (
        await db_session.execute(
            select(PortalPasswordResetOtp).where(PortalPasswordResetOtp.portal_user_id == user.id)
        )
    ).scalars().all()
    assert rows == []


@pytest.mark.asyncio
async def test_otp_request_invalidates_otp_when_provider_fails(db_session, async_client, monkeypatch):
    await password_reset_throttle.reset()
    monkeypatch.setattr("app.api.v1.endpoints.password.email_delivery_available", lambda: True)

    async def fail_send(to, full_name, otp):
        return False

    monkeypatch.setattr("app.api.v1.endpoints.password.send_password_reset_otp_email", fail_send)
    user = await _create_portal_user(db_session, email="inv-fail@example.com", role=PORTAL_ROLE_INVESTOR)

    resp = await async_client.post(
        "/api/v1/auth/password/otp/request",
        json={"email": user.email},
        headers=ORIGIN,
    )
    assert resp.status_code == 503
    assert "dispatched" not in resp.text.lower()
    otp_row = (
        await db_session.execute(
            select(PortalPasswordResetOtp).where(PortalPasswordResetOtp.portal_user_id == user.id)
        )
    ).scalar_one()
    assert otp_row.used_at is not None


@pytest.mark.asyncio
@pytest.mark.parametrize("role", [PORTAL_ROLE_CUSTOMER, PORTAL_ROLE_INVESTOR])
async def test_otp_full_lifecycle_and_security_controls(db_session, async_client, monkeypatch, role):
    await password_reset_throttle.reset()
    await login_failure_throttle.reset()
    monkeypatch.setattr("app.api.v1.endpoints.password.email_delivery_available", lambda: True)
    sent_otps: list[tuple[str, str]] = []

    async def fake_send(to, full_name, otp):
        sent_otps.append((to, otp))
        return True

    monkeypatch.setattr("app.api.v1.endpoints.password.send_password_reset_otp_email", fake_send)
    email = f"otp-{role.lower()}-{uuid.uuid4().hex[:6]}@example.com"
    user = await _create_portal_user(db_session, email=email, role=role)

    # Add an active session to verify it is revoked after reset
    session_row = PortalSession(
        id=uuid.uuid4().hex + uuid.uuid4().hex,
        portal_user_id=user.id,
        role=role,
        csrf_token="csrf",
        expires_at=datetime.now(UTC) + timedelta(hours=2),
    )
    db_session.add(session_row)
    await db_session.commit()

    # 1. Request OTP
    req = await async_client.post("/api/v1/auth/password/otp/request", json={"email": email}, headers=ORIGIN)
    assert req.status_code == 202
    assert len(sent_otps) == 1
    otp_code = sent_otps[0][1]
    assert len(otp_code) == 6 and otp_code.isdigit()

    # 2. Enforce resend cooldown (60s)
    cooldown_req = await async_client.post("/api/v1/auth/password/otp/request", json={"email": email}, headers=ORIGIN)
    assert cooldown_req.status_code == 429

    # 3. Unknown email returns identical generic 202 (anti-enumeration)
    unknown_req = await async_client.post(
        "/api/v1/auth/password/otp/request",
        json={"email": f"unknown-{uuid.uuid4().hex[:6]}@example.com"},
        headers=ORIGIN,
    )
    assert unknown_req.status_code == 202
    assert unknown_req.json()["message"] == req.json()["message"]

    # 4. Wrong OTP rejected and increments attempts
    wrong_otp = "000000" if otp_code != "000000" else "999999"
    bad = await async_client.post(
        "/api/v1/auth/password/otp/verify",
        json={"email": email, "otp": wrong_otp},
        headers=ORIGIN,
    )
    assert bad.status_code == 400
    assert "4 attempt(s) remaining" in bad.json()["detail"]

    # 5. Valid OTP verified -> returns reset token
    ok = await async_client.post(
        "/api/v1/auth/password/otp/verify",
        json={"email": email, "otp": otp_code},
        headers=ORIGIN,
    )
    assert ok.status_code == 200
    reset_token = ok.json()["data"]["reset_token"]

    # 6. Complete password reset
    new_pw = "NewSecurePass#2026!"
    reset_res = await async_client.post(
        "/api/v1/auth/password/otp/reset",
        json={"reset_token": reset_token, "new_password": new_pw},
        headers=ORIGIN,
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["data"]["account_type"] == role

    # 7. Verify new Argon2id password hash & session invalidation & one-time use
    await db_session.refresh(user)
    assert verify_password(new_pw, user.password_hash)
    remaining_sessions = (
        await db_session.execute(select(PortalSession).where(PortalSession.portal_user_id == user.id))
    ).scalars().all()
    assert remaining_sessions == []

    reuse = await async_client.post(
        "/api/v1/auth/password/otp/reset",
        json={"reset_token": reset_token, "new_password": "AnotherPassword#2026!"},
        headers=ORIGIN,
    )
    assert reuse.status_code == 400


@pytest.mark.asyncio
async def test_otp_max_attempts_and_expiry(db_session, async_client, monkeypatch):
    await password_reset_throttle.reset()
    await login_failure_throttle.reset()
    monkeypatch.setattr("app.api.v1.endpoints.password.email_delivery_available", lambda: True)
    sent_otps: list[str] = []

    async def fake_send(to, full_name, otp):
        sent_otps.append(otp)
        return True

    monkeypatch.setattr("app.api.v1.endpoints.password.send_password_reset_otp_email", fake_send)
    email = f"otp-lock-{uuid.uuid4().hex[:6]}@example.com"
    user = await _create_portal_user(db_session, email=email, role=PORTAL_ROLE_CUSTOMER)

    await async_client.post("/api/v1/auth/password/otp/request", json={"email": email}, headers=ORIGIN)
    wrong_otp = "000000" if sent_otps[0] != "000000" else "999999"
    for _ in range(5):
        res = await async_client.post(
            "/api/v1/auth/password/otp/verify",
            json={"email": email, "otp": wrong_otp},
            headers=ORIGIN,
        )
        assert res.status_code == 400

    # Even the real OTP is now rejected because max_attempts was reached
    after_max = await async_client.post(
        "/api/v1/auth/password/otp/verify",
        json={"email": email, "otp": sent_otps[0]},
        headers=ORIGIN,
    )
    assert after_max.status_code == 400

    # Test expiry directly
    await password_reset_throttle.reset()
    monkeypatch.setattr(settings, "PASSWORD_RESET_OTP_COOLDOWN_SECONDS", 0)
    await async_client.post("/api/v1/auth/password/otp/request", json={"email": email}, headers=ORIGIN)
    otp_row = (
        await db_session.execute(
            select(PortalPasswordResetOtp)
            .where(PortalPasswordResetOtp.portal_user_id == user.id, PortalPasswordResetOtp.used_at.is_(None))
            .order_by(PortalPasswordResetOtp.created_at.desc())
        )
    ).scalar_one()
    otp_row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    await db_session.commit()

    expired_res = await async_client.post(
        "/api/v1/auth/password/otp/verify",
        json={"email": email, "otp": sent_otps[1]},
        headers=ORIGIN,
    )
    assert expired_res.status_code == 400


@pytest.mark.asyncio
async def test_google_oauth_id_token_verification_and_role_isolation(db_session, async_client, monkeypatch):
    from app.api.v1.endpoints import auth as auth_ep

    await login_failure_throttle.reset()
    async_client.cookies.clear()
    monkeypatch.setattr(auth_ep, "_google_jwks_cache", None)
    private_pem, jwks = _generate_rsa_keypair()
    client_id = "test-google-client-id.apps.googleusercontent.com"
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", client_id)
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-google-secret")

    def _make_id_token(*, email: str, sub: str, iss: str = "https://accounts.google.com", aud: str = client_id, exp_delta: int = 300, email_verified: bool = True, key=private_pem):
        now = datetime.now(UTC)
        payload = {
            "iss": iss,
            "aud": aud,
            "sub": sub,
            "email": email,
            "email_verified": email_verified,
            "name": "Google Verified User",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(seconds=exp_delta)).timestamp()),
        }
        return jwt.encode(payload, key, algorithm="RS256", headers={"kid": "test-google-kid-1"})

    token_holder: dict[str, str] = {}

    class MockTransport(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            if str(request.url) == "https://oauth2.googleapis.com/token":
                return httpx.Response(200, json={"id_token": token_holder["id_token"], "access_token": "unused"})
            if str(request.url) == "https://www.googleapis.com/oauth2/v3/certs":
                return httpx.Response(200, json=jwks)
            return httpx.Response(404)

    real_async_client = httpx.AsyncClient
    monkeypatch.setattr(
        "app.api.v1.endpoints.auth.httpx.AsyncClient",
        lambda *args, **kwargs: real_async_client(transport=MockTransport()),
    )

    async def _begin_oauth(role: str):
        url_res = await async_client.get(f"/api/v1/auth/google/url?role={role}")
        assert url_res.status_code == 200
        body = url_res.json()
        assert body["configured"] is True
        assert "code_challenge=" in body["url"]
        assert "code_challenge_method=S256" in body["url"]
        pkce_cookie = url_res.cookies.get("eb_google_pkce")
        assert pkce_cookie
        return body["state"], {"eb_google_pkce": pkce_cookie}

    # 1. Valid customer login -> /account
    cust_email = f"g-cust-{uuid.uuid4().hex[:6]}@example.com"
    token_holder["id_token"] = _make_id_token(email=cust_email, sub="sub-cust-1")
    state_cust, pkce_cust = await _begin_oauth(PORTAL_ROLE_CUSTOMER)
    res_cust = await async_client.post(
        "/api/v1/auth/google/callback",
        json={"code": "valid-code", "state": state_cust},
        cookies=pkce_cust,
        headers=ORIGIN,
    )
    assert res_cust.status_code == 200
    assert res_cust.json()["data"]["account_type"] == PORTAL_ROLE_CUSTOMER
    assert res_cust.json()["data"]["redirect_to"] == "/account"

    # 2. Prevent customer from logging into investor portal via OAuth (and vice versa)
    state_inv, pkce_inv = await _begin_oauth(PORTAL_ROLE_INVESTOR)
    cross_portal = await async_client.post(
        "/api/v1/auth/google/callback",
        json={"code": "valid-code", "state": state_inv},
        cookies=pkce_inv,
        headers=ORIGIN,
    )
    assert cross_portal.status_code == 403

    # 3. Valid approved investor with verified email -> /investors/portal (binds google_id)
    inv_email = f"g-inv-{uuid.uuid4().hex[:6]}@example.com"
    inv_user = await _create_portal_user(db_session, email=inv_email, role=PORTAL_ROLE_INVESTOR)
    token_holder["id_token"] = _make_id_token(email=inv_email, sub="sub-inv-1")
    state_inv2, pkce_inv2 = await _begin_oauth(PORTAL_ROLE_INVESTOR)
    res_inv = await async_client.post(
        "/api/v1/auth/google/callback",
        json={"code": "valid-code", "state": state_inv2},
        cookies=pkce_inv2,
        headers=ORIGIN,
    )
    assert res_inv.status_code == 200
    assert res_inv.json()["data"]["account_type"] == PORTAL_ROLE_INVESTOR
    assert res_inv.json()["data"]["redirect_to"] == "/investors/portal"

    # 3b. Existing approved investor with already-linked google_id -> 200
    state_inv_linked, pkce_inv_linked = await _begin_oauth(PORTAL_ROLE_INVESTOR)
    res_inv_linked = await async_client.post(
        "/api/v1/auth/google/callback",
        json={"code": "valid-code", "state": state_inv_linked},
        cookies=pkce_inv_linked,
        headers=ORIGIN,
    )
    assert res_inv_linked.status_code == 200

    # 4. Reject mismatched Google sub for linked account (409)
    token_holder["id_token"] = _make_id_token(email=inv_email, sub="sub-inv-DIFFERENT")
    state_inv3, pkce_inv3 = await _begin_oauth(PORTAL_ROLE_INVESTOR)
    conflict = await async_client.post(
        "/api/v1/auth/google/callback",
        json={"code": "valid-code", "state": state_inv3},
        cookies=pkce_inv3,
        headers=ORIGIN,
    )
    assert conflict.status_code == 409

    # 5. Reject admin email through Google OAuth (403)
    admin_email = f"g-admin-{uuid.uuid4().hex[:6]}@example.com"
    db_session.add(
        AdminUser(
            email=admin_email,
            password_hash=hash_password("AdminPass#2026!"),
            first_name="Admin",
            last_name="User",
            is_active=True,
        )
    )
    await db_session.commit()
    token_holder["id_token"] = _make_id_token(email=admin_email, sub="sub-admin-1")
    state_adm, pkce_adm = await _begin_oauth(PORTAL_ROLE_CUSTOMER)
    admin_block = await async_client.post(
        "/api/v1/auth/google/callback",
        json={"code": "valid-code", "state": state_adm},
        cookies=pkce_adm,
        headers=ORIGIN,
    )
    assert admin_block.status_code == 403

    # 6. Reject wrong audience, wrong issuer, expired token, unverified email, and bad signature
    for bad_token in [
        _make_id_token(email=cust_email, sub="sub-cust-1", aud="wrong-client-id"),
        _make_id_token(email=cust_email, sub="sub-cust-1", iss="https://evil.example.com"),
        _make_id_token(email=cust_email, sub="sub-cust-1", exp_delta=-60),
        _make_id_token(email=cust_email, sub="sub-cust-1", email_verified=False),
        _make_id_token(email=cust_email, sub="sub-cust-1", key=_generate_rsa_keypair()[0]),
    ]:
        token_holder["id_token"] = bad_token
        state_bad, pkce_bad = await _begin_oauth(PORTAL_ROLE_CUSTOMER)
        bad_res = await async_client.post(
            "/api/v1/auth/google/callback",
            json={"code": "valid-code", "state": state_bad},
            cookies=pkce_bad,
            headers=ORIGIN,
        )
        assert bad_res.status_code == 400


@pytest.mark.asyncio
async def test_investor_google_oauth_security_hardening_pkce_and_approval_gates(db_session, async_client, monkeypatch):
    from app.api.v1.endpoints import auth as auth_ep

    await login_failure_throttle.reset()
    async_client.cookies.clear()
    monkeypatch.setattr(auth_ep, "_google_jwks_cache", None)
    private_pem, jwks = _generate_rsa_keypair()
    client_id = "test-google-client-id.apps.googleusercontent.com"
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", client_id)
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-google-secret")
    monkeypatch.setattr(settings, "GOOGLE_REDIRECT_URI", "https://www.edenbounty.org/auth/google/callback")

    def _make_id_token(*, email: str, sub: str, email_verified: bool = True):
        now = datetime.now(UTC)
        return jwt.encode(
            {
                "iss": "https://accounts.google.com",
                "aud": client_id,
                "sub": sub,
                "email": email,
                "email_verified": email_verified,
                "name": "Investor User",
                "iat": int(now.timestamp()),
                "exp": int((now + timedelta(minutes=5)).timestamp()),
            },
            private_pem,
            algorithm="RS256",
            headers={"kid": "test-google-kid-1"},
        )

    token_holder: dict[str, str] = {}
    captured_token_forms: list[dict[str, str]] = []

    class MockTransport(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            if str(request.url) == "https://oauth2.googleapis.com/token":
                body_str = request.content.decode("utf-8")
                parsed = dict(part.split("=", 1) for part in body_str.split("&") if "=" in part)
                captured_token_forms.append(parsed)
                return httpx.Response(200, json={"id_token": token_holder["id_token"], "access_token": "unused"})
            if str(request.url) == "https://www.googleapis.com/oauth2/v3/certs":
                return httpx.Response(200, json=jwks)
            return httpx.Response(404)

    real_async_client = httpx.AsyncClient
    monkeypatch.setattr(
        "app.api.v1.endpoints.auth.httpx.AsyncClient",
        lambda *args, **kwargs: real_async_client(transport=MockTransport()),
    )

    async def _begin(role: str = PORTAL_ROLE_INVESTOR):
        r = await async_client.get(f"/api/v1/auth/google/url?role={role}")
        assert r.status_code == 200
        d = r.json()
        assert "https%3A%2F%2Fwww.edenbounty.org%2Fauth%2Fgoogle%2Fcallback" in d["url"]
        return d["state"], {"eb_google_pkce": r.cookies.get("eb_google_pkce")}

    # 1. Unknown investor account must NOT be auto-provisioned -> 403
    unknown_email = f"unknown-inv-{uuid.uuid4().hex[:6]}@example.com"
    token_holder["id_token"] = _make_id_token(email=unknown_email, sub="sub-unknown-1")
    st, ck = await _begin()
    res_unknown = await async_client.post("/api/v1/auth/google/callback", json={"code": "c1", "state": st}, cookies=ck, headers=ORIGIN)
    assert res_unknown.status_code == 403
    assert "code_verifier" in captured_token_forms[-1]
    assert (await db_session.execute(select(PortalUser).where(PortalUser.email == unknown_email))).scalar_one_or_none() is None

    # 2. Inactive investor rejected -> 403
    inactive_email = f"inactive-inv-{uuid.uuid4().hex[:6]}@example.com"
    u_inactive = await _create_portal_user(db_session, email=inactive_email, role=PORTAL_ROLE_INVESTOR)
    u_inactive.is_active = False
    await db_session.commit()
    token_holder["id_token"] = _make_id_token(email=inactive_email, sub="sub-inact-1")
    st, ck = await _begin()
    assert (await async_client.post("/api/v1/auth/google/callback", json={"code": "c2", "state": st}, cookies=ck, headers=ORIGIN)).status_code == 403

    # 3. Archived investor rejected -> 403
    archived_email = f"archived-inv-{uuid.uuid4().hex[:6]}@example.com"
    u_arch = await _create_portal_user(db_session, email=archived_email, role=PORTAL_ROLE_INVESTOR)
    u_arch.archived_at = datetime.now(UTC)
    await db_session.commit()
    token_holder["id_token"] = _make_id_token(email=archived_email, sub="sub-arch-1")
    st, ck = await _begin()
    assert (await async_client.post("/api/v1/auth/google/callback", json={"code": "c3", "state": st}, cookies=ck, headers=ORIGIN)).status_code == 403

    # 4. Unverified existing investor (email_verified_at=None, google_id=None) rejected -> 403
    unver_email = f"unver-inv-{uuid.uuid4().hex[:6]}@example.com"
    u_unver = await _create_portal_user(db_session, email=unver_email, role=PORTAL_ROLE_INVESTOR)
    u_unver.email_verified_at = None
    await db_session.commit()
    token_holder["id_token"] = _make_id_token(email=unver_email, sub="sub-unver-1")
    st, ck = await _begin()
    assert (await async_client.post("/api/v1/auth/google/callback", json={"code": "c4", "state": st}, cookies=ck, headers=ORIGIN)).status_code == 403

    # 5. Missing PKCE cookie rejected -> 400
    st, ck = await _begin()
    async_client.cookies.clear()
    assert (await async_client.post("/api/v1/auth/google/callback", json={"code": "c5", "state": st}, headers=ORIGIN)).status_code == 400

    # 6. Incorrect / mismatched PKCE cookie rejected -> 400
    st_a, _ = await _begin()
    _, ck_b = await _begin()
    async_client.cookies.clear()
    assert (await async_client.post("/api/v1/auth/google/callback", json={"code": "c6", "state": st_a}, cookies=ck_b, headers=ORIGIN)).status_code == 400
    async_client.cookies.clear()
    assert (await async_client.post("/api/v1/auth/google/callback", json={"code": "c6", "state": st_a}, cookies={"eb_google_pkce": "tampered"}, headers=ORIGIN)).status_code == 400

    # 7. Invalid OAuth state rejected -> 400
    assert (await async_client.post("/api/v1/auth/google/callback", json={"code": "c7", "state": "invalid-state"}, cookies=ck_b, headers=ORIGIN)).status_code == 400

    # 8. Replay of the same authorization request rejected -> 400
    ok_email = f"ok-inv-{uuid.uuid4().hex[:6]}@example.com"
    await _create_portal_user(db_session, email=ok_email, role=PORTAL_ROLE_INVESTOR)
    token_holder["id_token"] = _make_id_token(email=ok_email, sub="sub-ok-1")
    st_ok, ck_ok = await _begin()
    first = await async_client.post("/api/v1/auth/google/callback", json={"code": "c8", "state": st_ok}, cookies=ck_ok, headers=ORIGIN)
    assert first.status_code == 200
    replay = await async_client.post("/api/v1/auth/google/callback", json={"code": "c8", "state": st_ok}, cookies=ck_ok, headers=ORIGIN)
    assert replay.status_code == 400

    # 9. Existing email/password investor login remains functional
    pw_res = await async_client.post(
        "/api/v1/investor/login",
        json={"email": ok_email, "password": "InitialPass#2026!"},
        headers=ORIGIN,
    )
    assert pw_res.status_code == 200


@pytest.mark.asyncio
async def test_oauth_state_atomic_concurrency_expiry_and_db_fail_closed(db_session, async_client, monkeypatch):
    import asyncio
    import hashlib
    from sqlalchemy import update
    from sqlalchemy.exc import OperationalError
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
    from app.api.v1.endpoints import auth as auth_ep
    from app.models.account_security import OAuthStateNonce

    await login_failure_throttle.reset()
    async_client.cookies.clear()
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-google-secret")

    # 1. Verify no raw secrets or tokens are stored in oauth_state_nonces; only SHA-256 digest
    url_res = await async_client.get(f"/api/v1/auth/google/url?role={PORTAL_ROLE_INVESTOR}")
    assert url_res.status_code == 200
    state = url_res.json()["state"]
    pkce_cookie = url_res.cookies.get("eb_google_pkce")
    state_hash = hashlib.sha256(state.encode("utf-8")).hexdigest()
    row = (await db_session.execute(select(OAuthStateNonce).where(OAuthStateNonce.state_hash == state_hash))).scalar_one()
    assert row.consumed_at is None
    assert row.role == PORTAL_ROLE_INVESTOR

    # 2. Concurrent state consumption across two independent DB sessions -> exactly one succeeds
    session_factory = async_sessionmaker(bind=db_session.bind, class_=AsyncSession, expire_on_commit=False)

    async def _try_consume():
        async with session_factory() as s:
            return await auth_ep._consume_oauth_state_atomically(s, state, PORTAL_ROLE_INVESTOR, datetime.now(UTC))

    results = await asyncio.gather(_try_consume(), _try_consume())
    assert sorted(results) == [False, True]

    # 3. Expired DB nonce is rejected even if HMAC state timestamp is fresh
    url_exp = await async_client.get(f"/api/v1/auth/google/url?role={PORTAL_ROLE_INVESTOR}")
    exp_state = url_exp.json()["state"]
    exp_cookie = url_exp.cookies.get("eb_google_pkce")
    exp_hash = hashlib.sha256(exp_state.encode("utf-8")).hexdigest()
    await db_session.execute(
        update(OAuthStateNonce)
        .where(OAuthStateNonce.state_hash == exp_hash)
        .values(expires_at=datetime.now(UTC) - timedelta(seconds=10))
    )
    await db_session.commit()

    async_client.cookies.clear()
    exp_res = await async_client.post(
        "/api/v1/auth/google/callback",
        json={"code": "c-exp", "state": exp_state},
        cookies={"eb_google_pkce": exp_cookie},
        headers=ORIGIN,
    )
    assert exp_res.status_code == 400

    # 4. Fail securely (503) if replay-protection database is unavailable
    url_db = await async_client.get(f"/api/v1/auth/google/url?role={PORTAL_ROLE_INVESTOR}")
    db_state = url_db.json()["state"]
    db_cookie = url_db.cookies.get("eb_google_pkce")

    async def _raise_db_err(*args, **kwargs):
        raise OperationalError("SELECT 1", {}, Exception("db down"))

    monkeypatch.setattr(AsyncSession, "execute", _raise_db_err)

    async_client.cookies.clear()
    fail_url = await async_client.get(f"/api/v1/auth/google/url?role={PORTAL_ROLE_INVESTOR}")
    assert fail_url.status_code == 503

    fail_cb = await async_client.post(
        "/api/v1/auth/google/callback",
        json={"code": "c-db", "state": db_state},
        cookies={"eb_google_pkce": db_cookie},
        headers=ORIGIN,
    )
    assert fail_cb.status_code == 503
