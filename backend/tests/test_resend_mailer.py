"""Mocked HTTP tests for Resend HTTPS transactional email transport and security guards."""

import json
import logging
import uuid

import httpx
import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.core.config import Settings, settings
from app.core.login_throttle import password_reset_throttle
from app.core.security import hash_password
from app.models.account_security import PortalAuthToken, PortalPasswordResetOtp
from app.models.portal import PORTAL_ROLE_INVESTOR, PortalUser
from app.services import mailer
from tests.test_portal import ORIGIN, admin_session, clean_portal_tables, post  # noqa: F401


def test_settings_guard_strips_resend_key_outside_production():
    dev = Settings(
        APP_ENV="development",
        EMAIL_PROVIDER="resend",
        RESEND_API_KEY="re_dev_should_be_cleared",
    )
    assert dev.RESEND_API_KEY == ""
    assert dev.SMTP_ENABLED is False


def test_settings_guard_requires_resend_key_in_production():
    with pytest.raises(ValidationError, match="RESEND_API_KEY"):
        Settings(
            APP_ENV="production",
            DEBUG=False,
            DATABASE_URL="postgresql+asyncpg://u:p@db.example.com:5432/prod",
            CORS_ORIGINS=["https://www.edenbounty.org"],
            PUBLIC_SITE_URL="https://www.edenbounty.org",
            EMAIL_PROVIDER="resend",
            RESEND_API_KEY="",
        )

    prod = Settings(
        APP_ENV="production",
        DEBUG=False,
        DATABASE_URL="postgresql+asyncpg://u:p@db.example.com:5432/prod",
        CORS_ORIGINS=["https://www.edenbounty.org"],
        PUBLIC_SITE_URL="https://www.edenbounty.org",
        EMAIL_PROVIDER="resend",
        RESEND_API_KEY="re_live_valid_key_placeholder",
    )
    assert prod.EMAIL_PROVIDER == "resend"
    assert prod.EMAIL_FROM == "info@edenbounty.org"


@pytest.mark.asyncio
async def test_resend_send_email_success_and_error_logging(monkeypatch, caplog):
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "resend")
    monkeypatch.setattr(settings, "EMAIL_FROM", "info@edenbounty.org")
    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_secret_api_key_value")

    captured: list[tuple[str, dict, dict]] = []
    next_response = {"status": 200, "body": {"id": "re_msg_001"}, "exc": None}

    class MockTransport(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            if next_response["exc"] is not None:
                raise next_response["exc"]
            captured.append(
                (
                    str(request.url),
                    dict(request.headers),
                    json.loads(request.content.decode("utf-8")),
                )
            )
            return httpx.Response(next_response["status"], json=next_response["body"])

    real_async_client = httpx.AsyncClient
    monkeypatch.setattr(
        "app.services.mailer.httpx.AsyncClient",
        lambda *args, **kwargs: real_async_client(transport=MockTransport()),
    )

    with caplog.at_level(logging.DEBUG):
        ok = await mailer.send_password_reset_otp_email("investor@example.com", "Investor One", "654321")
    assert ok is True
    assert len(captured) == 1
    url, headers, payload = captured[0]
    assert url == "https://api.resend.com/emails"
    assert headers["authorization"] == "Bearer re_secret_api_key_value"
    assert payload["from"] == "EDEN BOUNTY <info@edenbounty.org>"
    assert payload["to"] == ["investor@example.com"]
    assert "654321" in payload["text"]
    assert "re_secret_api_key_value" not in caplog.text
    assert "654321" not in caplog.text

    # Non-2xx response -> False, no secret/OTP logged
    next_response["status"] = 422
    next_response["body"] = {"message": "Validation failed"}
    with caplog.at_level(logging.DEBUG):
        rejected = await mailer.send_password_reset_otp_email("investor@example.com", "Investor One", "987654")
    assert rejected is False
    assert "rejected by Resend (status=422)" in caplog.text
    assert "re_secret_api_key_value" not in caplog.text
    assert "987654" not in caplog.text

    # Network timeout -> False, no secret/OTP logged
    next_response["exc"] = httpx.ReadTimeout("timed out")
    with caplog.at_level(logging.DEBUG):
        timed_out = await mailer.send_password_reset_otp_email("investor@example.com", "Investor One", "112233")
    assert timed_out is False
    assert "via Resend (ReadTimeout)" in caplog.text
    assert "re_secret_api_key_value" not in caplog.text
    assert "112233" not in caplog.text


@pytest.mark.asyncio
async def test_resend_otp_and_admin_reset_link_workflows(db_session, async_client, monkeypatch):
    await password_reset_throttle.reset()
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "resend")
    monkeypatch.setattr(settings, "EMAIL_FROM", "info@edenbounty.org")
    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_workflow_test_key")

    resend_ok = True
    sent_payloads: list[dict] = []

    class MockTransport(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            sent_payloads.append(json.loads(request.content.decode("utf-8")))
            if resend_ok:
                return httpx.Response(200, json={"id": f"re_{uuid.uuid4().hex[:8]}"})
            return httpx.Response(502, json={"message": "Bad gateway"})

    real_async_client = httpx.AsyncClient
    monkeypatch.setattr(
        "app.services.mailer.httpx.AsyncClient",
        lambda *args, **kwargs: real_async_client(transport=MockTransport()),
    )

    email = f"resend-inv-{uuid.uuid4().hex[:6]}@example.com"
    inv = PortalUser(
        email=email,
        password_hash=hash_password("InvestorPass#2026!"),
        role=PORTAL_ROLE_INVESTOR,
        full_name="Resend Investor",
        is_active=True,
    )
    db_session.add(inv)
    await db_session.commit()
    await db_session.refresh(inv)

    # 1. Forgot-password OTP succeeds via Resend
    otp_ok = await async_client.post("/api/v1/auth/password/otp/request", json={"email": email}, headers=ORIGIN)
    assert otp_ok.status_code == 202
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["from"] == "EDEN BOUNTY <info@edenbounty.org>"
    assert sent_payloads[0]["to"] == [email]

    # 2. Forgot-password OTP fails closed (503) & invalidates OTP when Resend fails
    await password_reset_throttle.reset()
    resend_ok = False
    otp_fail = await async_client.post("/api/v1/auth/password/otp/request", json={"email": email}, headers=ORIGIN)
    assert otp_fail.status_code == 503
    latest_otp = (
        await db_session.execute(
            select(PortalPasswordResetOtp)
            .where(PortalPasswordResetOtp.portal_user_id == inv.id)
            .order_by(PortalPasswordResetOtp.created_at.desc())
        )
    ).scalars().first()
    assert latest_otp is not None and latest_otp.used_at is not None

    # 3. Admin-issued reset link reports FAILED and revokes token on Resend failure, then SENT on retry
    admin = await admin_session(db_session, async_client)
    link_fail = await post(async_client, f"/admin/portal-users/{inv.id}/password-link", admin)
    assert link_fail.status_code == 200
    assert link_fail.json()["data"]["delivery"] == "EMAIL"
    assert link_fail.json()["data"]["delivery_status"] == "FAILED"
    tok_fail = (
        await db_session.execute(
            select(PortalAuthToken)
            .where(PortalAuthToken.portal_user_id == inv.id)
            .order_by(PortalAuthToken.created_at.desc())
        )
    ).scalars().first()
    assert tok_fail is not None and tok_fail.revoked_at is not None

    resend_ok = True
    link_ok = await post(async_client, f"/admin/portal-users/{inv.id}/password-link", admin)
    assert link_ok.status_code == 200
    assert link_ok.json()["data"]["delivery"] == "EMAIL"
    assert link_ok.json()["data"]["delivery_status"] == "SENT"
    assert sent_payloads[-1]["to"] == [email]
