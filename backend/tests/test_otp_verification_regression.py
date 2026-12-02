"""Regression tests for customer and investor password-reset OTP verification and lifecycle."""

from datetime import UTC, datetime, timedelta
import logging
import uuid

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.core.login_throttle import login_failure_throttle, password_reset_throttle
from app.core.security import hash_password, verify_password
from app.models.account_security import PortalPasswordResetOtp
from app.models.admin import AdminUser
from app.models.portal import PORTAL_ROLE_CUSTOMER, PORTAL_ROLE_INVESTOR, PortalSession, PortalUser
from tests.test_portal import ORIGIN


async def _create_user(db_session, *, email: str, role: str, password: str = "InitialPass#2026!") -> PortalUser:
    user = PortalUser(
        email=email,
        password_hash=hash_password(password),
        role=role,
        full_name=f"Regression {role.title()}",
        is_active=True,
        email_verified_at=datetime.now(UTC),
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


@pytest.mark.asyncio
async def test_investor_complete_otp_workflow_and_diagnostic_logging(db_session, async_client, monkeypatch, caplog):
    await password_reset_throttle.reset()
    await login_failure_throttle.reset()
    monkeypatch.setattr("app.api.v1.endpoints.password.email_delivery_available", lambda: True)
    sent: list[tuple[str, str]] = []

    async def fake_send(to, full_name, otp):
        sent.append((to, otp))
        return True

    monkeypatch.setattr("app.api.v1.endpoints.password.send_password_reset_otp_email", fake_send)

    inv_email = f"inv-reg-{uuid.uuid4().hex[:6]}@example.com"
    cust_email = f"cust-iso-{uuid.uuid4().hex[:6]}@example.com"
    investor = await _create_user(db_session, email=inv_email, role=PORTAL_ROLE_INVESTOR)
    customer = await _create_user(db_session, email=cust_email, role=PORTAL_ROLE_CUSTOMER, password="CustomerStay#2026!")

    db_session.add(
        PortalSession(
            id=f"inv-sess-{uuid.uuid4().hex[:8]}",
            portal_user_id=investor.id,
            role=PORTAL_ROLE_INVESTOR,
            csrf_token="csrf-1",
            expires_at=datetime.now(UTC) + timedelta(hours=2),
        )
    )
    await db_session.commit()

    # 1. Request OTP
    req = await async_client.post("/api/v1/auth/password/otp/request", json={"email": inv_email}, headers=ORIGIN)
    assert req.status_code == 202
    assert len(sent) == 1
    otp = sent[0][1]

    # 2. Verify OTP with safe diagnostic logging
    with caplog.at_level(logging.INFO):
        verify = await async_client.post(
            "/api/v1/auth/password/otp/verify",
            json={"email": inv_email, "otp": otp},
            headers={**ORIGIN, "X-Request-Id": "req-otp-test-1"},
        )
    assert verify.status_code == 200
    vdata = verify.json()["data"]
    assert vdata["success"] is True
    reset_token = vdata["reset_token"]
    assert reset_token
    assert "request_id=req-otp-test-1" in caplog.text
    assert "account_type=INVESTOR" in caplog.text
    assert "result=verified" in caplog.text
    assert otp not in caplog.text
    assert reset_token not in caplog.text

    # 3. Reused OTP is rejected
    reuse_otp = await async_client.post(
        "/api/v1/auth/password/otp/verify",
        json={"email": inv_email, "otp": otp},
        headers=ORIGIN,
    )
    assert reuse_otp.status_code == 400

    # 4. Complete password reset -> returns investor login_path, revokes old session
    new_pw = "InvestorUpdated#2026!"
    reset_res = await async_client.post(
        "/api/v1/auth/password/otp/reset",
        json={"reset_token": reset_token, "new_password": new_pw},
        headers=ORIGIN,
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["data"] == {"account_type": "INVESTOR", "login_path": "/investors/login"}

    await db_session.refresh(investor)
    await db_session.refresh(customer)
    assert verify_password(new_pw, investor.password_hash)
    assert verify_password("CustomerStay#2026!", customer.password_hash)  # isolation
    assert (
        await db_session.execute(select(PortalSession).where(PortalSession.portal_user_id == investor.id))
    ).scalars().all() == []

    # 5. Reused reset token is rejected
    reuse_token = await async_client.post(
        "/api/v1/auth/password/otp/reset",
        json={"reset_token": reset_token, "new_password": "AnotherPass#2026!"},
        headers=ORIGIN,
    )
    assert reuse_token.status_code == 400

    # 6. Investor can log in with new password at /api/v1/investor/login
    login_res = await async_client.post(
        "/api/v1/investor/login",
        json={"email": inv_email, "password": new_pw},
        headers=ORIGIN,
    )
    assert login_res.status_code == 200


@pytest.mark.asyncio
async def test_otp_resend_multiple_requests_incorrect_expired_max_attempts_and_admin_isolation(
    db_session, async_client, monkeypatch, caplog
):
    await password_reset_throttle.reset()
    await login_failure_throttle.reset()
    monkeypatch.setattr("app.api.v1.endpoints.password.email_delivery_available", lambda: True)
    otps: list[str] = []

    async def fake_send(to, full_name, otp):
        otps.append(otp)
        return True

    monkeypatch.setattr("app.api.v1.endpoints.password.send_password_reset_otp_email", fake_send)
    email = f"inv-multi-{uuid.uuid4().hex[:6]}@example.com"
    user = await _create_user(db_session, email=email, role=PORTAL_ROLE_INVESTOR)

    # 1. First OTP request
    assert (await async_client.post("/api/v1/auth/password/otp/request", json={"email": email}, headers=ORIGIN)).status_code == 202

    # 2. Immediate resend blocked by 60s cooldown (429)
    assert (await async_client.post("/api/v1/auth/password/otp/request", json={"email": email}, headers=ORIGIN)).status_code == 429

    # 3. Multiple OTP requests after cooldown invalidate previous OTP
    monkeypatch.setattr(settings, "PASSWORD_RESET_OTP_COOLDOWN_SECONDS", 0)
    assert (await async_client.post("/api/v1/auth/password/otp/request", json={"email": email}, headers=ORIGIN)).status_code == 202
    assert len(otps) == 2
    first_otp, second_otp = otps[0], otps[1]
    if first_otp != second_otp:
        old_try = await async_client.post(
            "/api/v1/auth/password/otp/verify",
            json={"email": email, "otp": first_otp},
            headers=ORIGIN,
        )
        assert old_try.status_code == 400

    # 4. Expired OTP is rejected and logged safely
    row = (
        await db_session.execute(
            select(PortalPasswordResetOtp)
            .where(PortalPasswordResetOtp.portal_user_id == user.id, PortalPasswordResetOtp.used_at.is_(None))
            .order_by(PortalPasswordResetOtp.created_at.desc())
        )
    ).scalar_one()
    row.expires_at = datetime.now(UTC) - timedelta(seconds=5)
    await db_session.commit()
    with caplog.at_level(logging.WARNING):
        exp_res = await async_client.post(
            "/api/v1/auth/password/otp/verify",
            json={"email": email, "otp": second_otp},
            headers=ORIGIN,
        )
    assert exp_res.status_code == 400
    assert "reason=expired" in caplog.text
    assert second_otp not in caplog.text

    # 5. Incorrect OTP & max attempt limit (5)
    await password_reset_throttle.reset()
    assert (await async_client.post("/api/v1/auth/password/otp/request", json={"email": email}, headers=ORIGIN)).status_code == 202
    third_otp = otps[2]
    wrong = "000000" if third_otp != "000000" else "999999"
    for _ in range(5):
        r = await async_client.post("/api/v1/auth/password/otp/verify", json={"email": email, "otp": wrong}, headers=ORIGIN)
        assert r.status_code == 400
    locked_res = await async_client.post(
        "/api/v1/auth/password/otp/verify",
        json={"email": email, "otp": third_otp},
        headers=ORIGIN,
    )
    assert locked_res.status_code == 400

    # 6. Admin email never gets an OTP
    admin_email = f"adm-iso-{uuid.uuid4().hex[:6]}@example.com"
    db_session.add(
        AdminUser(
            email=admin_email,
            password_hash=hash_password("AdminPass#2026!"),
            first_name="Admin",
            last_name="Iso",
            is_active=True,
        )
    )
    await db_session.commit()
    before_count = len(otps)
    adm_req = await async_client.post("/api/v1/auth/password/otp/request", json={"email": admin_email}, headers=ORIGIN)
    assert adm_req.status_code == 202
    assert len(otps) == before_count
