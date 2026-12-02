"""Regression tests for public contact endpoint origin validation, CORS, and CSRF preservation."""

import pytest
from fastapi import status
from httpx import AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.rate_limit import public_rate_limiter
from app.core.security import generate_csrf_token, generate_session_token, hash_password, hash_session_token
from app.db.seeds import seed_divisions, seed_roles
from app.models.admin import AdminRole, AdminSession, AdminUser, AdminUserRole
from app.models.enquiry import Enquiry

CONTACT_PAYLOAD = {
    "first_name": "Ahmad",
    "last_name": "Razali",
    "email": "ahmad.razali@example.com",
    "company_name": "Apex Logistics Sdn Bhd",
    "country": "Malaysia",
    "comments": "Requesting corporate liaison contact regarding bulk trade opportunities.",
}


@pytest.fixture(autouse=True)
async def _reset_rate_limiter_and_seed(db_session: AsyncSession):
    await public_rate_limiter.reset()
    await seed_divisions(db_session)
    await db_session.execute(delete(Enquiry))
    await db_session.commit()
    yield
    await public_rate_limiter.reset()
    await db_session.execute(delete(Enquiry))
    await db_session.commit()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "origin",
    [
        "https://www.edenbounty.org",
        "https://edenbounty.org",
        "https://eden-bounty-client.vercel.app",
    ],
)
async def test_public_contact_accepts_trusted_production_origins(
    async_client: AsyncClient,
    origin: str,
):
    response = await async_client.post(
        "/api/v1/public/contact",
        json=CONTACT_PAYLOAD,
        headers={"Origin": origin},
    )
    assert response.status_code == status.HTTP_201_CREATED
    body = response.json()
    assert body["success"] is True
    assert body["data"]["status"] == "RECEIVED"
    assert body["data"]["reference_number"].startswith("EB-CON-")


@pytest.mark.asyncio
async def test_public_contact_accepts_trusted_referer_without_origin(async_client: AsyncClient):
    response = await async_client.post(
        "/api/v1/public/contact",
        json=CONTACT_PAYLOAD,
        headers={"Referer": "https://www.edenbounty.org/contact"},
    )
    assert response.status_code == status.HTTP_201_CREATED
    assert response.json()["data"]["reference_number"].startswith("EB-CON-")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "headers",
    [
        {"Origin": "https://unrelated-domain.example"},
        {"Origin": "https://sub.edenbounty.org"},
        {"Origin": "https://edenbounty.org.evil.example"},
        {"Origin": "http://www.edenbounty.org"},
        {"Referer": "https://unrelated-domain.example/contact"},
    ],
)
async def test_public_contact_rejects_unrelated_origins(
    async_client: AsyncClient,
    headers: dict[str, str],
):
    response = await async_client.post(
        "/api/v1/public/contact",
        json=CONTACT_PAYLOAD,
        headers=headers,
    )
    assert response.status_code == status.HTTP_403_FORBIDDEN
    assert response.json()["detail"] == "Request origin not permitted by security policy"


@pytest.mark.asyncio
async def test_csrf_still_enforced_for_trusted_production_origin(
    db_session: AsyncSession,
    async_client: AsyncClient,
):
    await seed_roles(db_session)
    email = "csrf_domain_regression@edenbounty.org"
    await db_session.execute(delete(AdminUser).where(AdminUser.email == email))
    await db_session.commit()

    role = await db_session.get(AdminRole, "OPERATIONS_ADMIN")
    user = AdminUser(
        email=email,
        password_hash=hash_password("CorporatePass2026!#"),
        first_name="Test",
        last_name="Admin",
        is_active=True,
    )
    db_session.add(user)
    await db_session.flush()
    db_session.add(AdminUserRole(admin_user_id=user.id, role_id=role.id))

    raw_token = generate_session_token()
    csrf_token = generate_csrf_token()
    from datetime import UTC, datetime, timedelta

    db_session.add(
        AdminSession(
            id=hash_session_token(raw_token),
            admin_user_id=user.id,
            csrf_token=csrf_token,
            expires_at=datetime.now(UTC) + timedelta(hours=1),
        )
    )
    await db_session.commit()

    # Even with trusted production Origin, missing X-CSRF-Token must still be rejected.
    res_missing_csrf = await async_client.post(
        "/api/v1/auth/logout",
        cookies={settings.SESSION_COOKIE_NAME: raw_token},
        headers={"Origin": "https://www.edenbounty.org"},
    )
    assert res_missing_csrf.status_code == status.HTTP_403_FORBIDDEN
    assert "csrf" in res_missing_csrf.json()["detail"].lower()

    # With valid X-CSRF-Token and trusted production Origin, logout succeeds.
    res_valid = await async_client.post(
        "/api/v1/auth/logout",
        cookies={settings.SESSION_COOKIE_NAME: raw_token},
        headers={
            "Origin": "https://www.edenbounty.org",
            "X-CSRF-Token": csrf_token,
        },
    )
    assert res_valid.status_code == status.HTTP_200_OK
