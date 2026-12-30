"""Tests for POST /api/v1/public/contact persistence and Admin Enquiries Repository integration."""

import re
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

import asyncpg.exceptions
import pytest
from app.api.v1.endpoints.public import submit_general_contact
from app.core.config import settings
from app.core.rate_limit import ReservationStatus, public_rate_limiter
from app.core.security import (
    generate_csrf_token,
    generate_session_token,
    hash_password,
    hash_session_token,
)
from app.db.seeds import seed_divisions, seed_roles
from app.models.admin import AdminRole, AdminSession, AdminUser, AdminUserRole
from app.models.division import Division
from app.models.enquiry import Enquiry
from app.schemas.public import ContactEnquiryRequest
from fastapi import Request, status
from httpx import AsyncClient
from sqlalchemy import delete, func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession

TRUSTED_ORIGIN = "https://www.edenbounty.org"


def _contact_payload(**overrides):
    base = {
        "first_name": "Ahmad",
        "last_name": "Razali",
        "email": "Ahmad.Razali@Example.com",
        "company_name": "Apex Logistics Sdn Bhd",
        "country": "Malaysia",
        "comments": "Requesting corporate liaison contact regarding bulk trade opportunities.",
    }
    base.update(overrides)
    return base


async def _create_admin_session(db_session: AsyncSession) -> tuple[str, str]:
    await seed_roles(db_session)
    email = "contact_repo_admin@edenbounty.org"
    await db_session.execute(delete(AdminUser).where(AdminUser.email == email))
    await db_session.commit()

    role = await db_session.get(AdminRole, "OPERATIONS_ADMIN")
    user = AdminUser(
        email=email,
        password_hash=hash_password("CorporatePass2026!#"),
        first_name="Repo",
        last_name="Admin",
        is_active=True,
    )
    db_session.add(user)
    await db_session.flush()
    db_session.add(AdminUserRole(admin_user_id=user.id, role_id=role.id))

    raw_token = generate_session_token()
    csrf_token = generate_csrf_token()
    db_session.add(
        AdminSession(
            id=hash_session_token(raw_token),
            admin_user_id=user.id,
            csrf_token=csrf_token,
            expires_at=datetime.now(UTC) + timedelta(hours=1),
        )
    )
    await db_session.commit()
    return raw_token, csrf_token


@pytest.fixture(autouse=True)
async def _setup_and_cleanup(db_session: AsyncSession):
    await public_rate_limiter.reset()
    await seed_divisions(db_session)
    await db_session.execute(delete(Enquiry))
    await db_session.commit()
    yield
    await public_rate_limiter.reset()
    await db_session.execute(delete(Enquiry))
    admin_ids = select(AdminUser.id).where(AdminUser.email == "contact_repo_admin@edenbounty.org")
    await db_session.execute(delete(AdminSession).where(AdminSession.admin_user_id.in_(admin_ids)))
    await db_session.execute(delete(AdminUserRole).where(AdminUserRole.admin_user_id.in_(admin_ids)))
    await db_session.execute(delete(AdminUser).where(AdminUser.email == "contact_repo_admin@edenbounty.org"))
    await db_session.commit()


@pytest.mark.asyncio
async def test_guest_contact_persists_to_postgres_and_appears_in_admin_repository(
    db_session: AsyncSession,
    async_client: AsyncClient,
):
    res = await async_client.post(
        "/api/v1/public/contact",
        json=_contact_payload(),
        headers={"Origin": TRUSTED_ORIGIN, "User-Agent": "pytest-contact-client/1.0"},
    )
    assert res.status_code == status.HTTP_201_CREATED
    body = res.json()
    assert body["success"] is True
    data = body["data"]
    assert data["status"] == "RECEIVED"
    assert data["recipient"] == "info@edenbounty.org"
    ref = data["reference_number"]
    assert re.fullmatch(r"EB-CON-\d{8}-[0-9A-F]{12}", ref)

    # Verify PostgreSQL row in `enquiries`
    enquiry = (
        await db_session.execute(select(Enquiry).where(Enquiry.reference_number == ref))
    ).scalar_one_or_none()
    assert enquiry is not None
    assert enquiry.full_name == "Ahmad Razali"
    assert enquiry.company_name == "Apex Logistics Sdn Bhd"
    assert enquiry.business_email == "ahmad.razali@example.com"
    assert enquiry.contact_number is None
    assert enquiry.country == "Malaysia"
    assert enquiry.initial_division_id == "general-contact"
    assert enquiry.current_division_id == "general-contact"
    assert enquiry.product_focus == "General Corporate Contact"
    assert (
        enquiry.additional_notes
        == "Requesting corporate liaison contact regarding bulk trade opportunities."
    )
    assert enquiry.status == "NEW"
    assert enquiry.customer_id is None
    assert enquiry.client_user_agent == "pytest-contact-client/1.0"

    # Verify Admin Commercial Enquiries Repository endpoints return it
    cookie, csrf_token = await _create_admin_session(db_session)
    cookies = {settings.SESSION_COOKIE_NAME: cookie}

    list_res = await async_client.get("/api/v1/admin/rfqs", cookies=cookies)
    assert list_res.status_code == status.HTTP_200_OK
    list_items = list_res.json()["data"]["items"]
    assert any(
        item["reference_number"] == ref
        and item["division_id"] == "general-contact"
        and item["division_name"] == "General Contact"
        and item["status"] == "NEW"
        for item in list_items
    )

    search_res = await async_client.post(
        "/api/v1/admin/rfqs/search",
        json={"search": ref, "division_id": "general-contact"},
        cookies=cookies,
        headers={"X-CSRF-Token": csrf_token},
    )
    assert search_res.status_code == status.HTTP_200_OK
    search_items = search_res.json()["data"]["items"]
    assert len(search_items) == 1
    assert search_items[0]["reference_number"] == ref
    assert search_items[0]["company_name"] == "Apex Logistics Sdn Bhd"

    detail_res = await async_client.get(
        f"/api/v1/admin/rfqs/{enquiry.id}",
        cookies=cookies,
    )
    assert detail_res.status_code == status.HTTP_200_OK
    dossier = detail_res.json()["data"]
    assert dossier["reference_number"] == ref
    assert dossier["full_name"] == "Ahmad Razali"
    assert dossier["business_email"] == "ahmad.razali@example.com"
    assert (
        dossier["additional_notes"]
        == "Requesting corporate liaison contact regarding bulk trade opportunities."
    )
    assert dossier["current_division"]["id"] == "general-contact"
    assert dossier["current_division"]["name"] == "General Contact"


@pytest.mark.asyncio
async def test_general_contact_division_is_hidden_from_public_catalogue_and_rfq(
    async_client: AsyncClient,
):
    div_res = await async_client.get("/api/v1/public/divisions")
    assert div_res.status_code == status.HTTP_200_OK
    div_ids = {d["id"] for d in div_res.json()["data"]}
    assert "general-contact" not in div_ids
    assert len(div_ids) == 6

    rfq_res = await async_client.post(
        "/api/v1/public/rfq/enquire",
        json={
            "division_id": "general-contact",
            "full_name": "Buyer Test",
            "company_name": "Buyer Corp",
            "business_email": "buyer@example.com",
            "country": "Malaysia",
            "product_focus": "General",
        },
    )
    assert rfq_res.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.asyncio
async def test_contact_sanitizes_html_and_rejects_invalid_inputs(
    db_session: AsyncSession,
    async_client: AsyncClient,
):
    # Invalid inputs -> 422 and zero rows inserted
    invalid_cases = [
        _contact_payload(email="not-an-email"),
        _contact_payload(comments="hi"),
        _contact_payload(first_name="<script>alert(1)</script>"),
        _contact_payload(first_name="A" * 80, last_name="B" * 80),
        _contact_payload(unexpected_field="injected"),
    ]
    for bad in invalid_cases:
        res = await async_client.post(
            "/api/v1/public/contact",
            json=bad,
            headers={"Origin": TRUSTED_ORIGIN},
        )
        assert res.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT

    count_after_invalid = await db_session.scalar(select(func.count(Enquiry.id)))
    assert count_after_invalid == 0

    # XSS tags in valid input are stripped before DB persistence
    xss_res = await async_client.post(
        "/api/v1/public/contact",
        json=_contact_payload(
            first_name="Ahmad <script>alert(1)</script>",
            last_name="<b>Razali</b>",
            company_name="Apex <i>Logistics</i>",
            comments="Hello <iframe src='evil'></iframe> team, please reach out.",
        ),
        headers={"Origin": TRUSTED_ORIGIN},
    )
    assert xss_res.status_code == status.HTTP_201_CREATED
    ref = xss_res.json()["data"]["reference_number"]

    enquiry = (
        await db_session.execute(select(Enquiry).where(Enquiry.reference_number == ref))
    ).scalar_one()
    assert enquiry.full_name == "Ahmad Razali"
    assert enquiry.company_name == "Apex Logistics"
    assert enquiry.additional_notes == "Hello  team, please reach out."
    assert "<script>" not in enquiry.full_name
    assert "<iframe" not in (enquiry.additional_notes or "")


@pytest.mark.asyncio
async def test_contact_honeypot_does_not_persist_or_consume_quota(
    db_session: AsyncSession,
    async_client: AsyncClient,
):
    test_ip = "198.51.100.210"
    for _ in range(settings.PUBLIC_SUBMISSION_LIMIT_10MIN + 1):
        res = await async_client.post(
            "/api/v1/public/contact",
            json=_contact_payload(website_url_hp="https://spam.example"),
            headers={"Origin": TRUSTED_ORIGIN, "X-Forwarded-For": test_ip},
        )
        assert res.status_code == status.HTTP_201_CREATED
        assert res.json()["data"]["reference_number"].startswith("EB-CON-")

    count = await db_session.scalar(select(func.count(Enquiry.id)))
    assert count == 0


@pytest.mark.asyncio
async def test_contact_foreign_origin_rejected_without_persisting(
    db_session: AsyncSession,
    async_client: AsyncClient,
):
    res = await async_client.post(
        "/api/v1/public/contact",
        json=_contact_payload(),
        headers={"Origin": "https://attacker.example"},
    )
    assert res.status_code == status.HTTP_403_FORBIDDEN
    count = await db_session.scalar(select(func.count(Enquiry.id)))
    assert count == 0


@pytest.mark.asyncio
async def test_contact_rate_limiting_enforces_submission_quota(
    db_session: AsyncSession,
    async_client: AsyncClient,
):
    test_ip = "198.51.100.211"
    for idx in range(settings.PUBLIC_SUBMISSION_LIMIT_10MIN):
        res = await async_client.post(
            "/api/v1/public/contact",
            json=_contact_payload(email=f"guest{idx}@example.com"),
            headers={"Origin": TRUSTED_ORIGIN, "X-Forwarded-For": test_ip},
        )
        assert res.status_code == status.HTTP_201_CREATED

    blocked = await async_client.post(
        "/api/v1/public/contact",
        json=_contact_payload(email="blocked@example.com"),
        headers={"Origin": TRUSTED_ORIGIN, "X-Forwarded-For": test_ip},
    )
    assert blocked.status_code == status.HTTP_429_TOO_MANY_REQUESTS
    count = await db_session.scalar(select(func.count(Enquiry.id)))
    assert count == settings.PUBLIC_SUBMISSION_LIMIT_10MIN


@pytest.mark.asyncio
async def test_contact_confirmed_db_abort_releases_quota_and_never_returns_reference(
    db_session: AsyncSession,
):
    test_ip = "198.51.100.212"
    req = Request(
        scope={
            "type": "http",
            "method": "POST",
            "path": "/api/v1/public/contact",
            "client": (test_ip, 54321),
            "headers": [(b"origin", TRUSTED_ORIGIN.encode("utf-8"))],
        }
    )
    payload = ContactEnquiryRequest(**_contact_payload(email="db_fail@example.com"))
    real_rollback = db_session.rollback

    async def commit_with_deadlock_abort():
        await real_rollback()
        orig = asyncpg.exceptions.DeadlockDetectedError("deadlock detected by server")
        raise OperationalError("COMMIT", {}, orig)

    with (
        patch.object(db_session, "commit", side_effect=commit_with_deadlock_abort),
        pytest.raises(OperationalError),
    ):
        await submit_general_contact(req, payload, db_session)

    count = await db_session.scalar(select(func.count(Enquiry.id)))
    assert count == 0
    assert len(public_rate_limiter._submissions[test_ip]) == 0
    assert len(public_rate_limiter._pending_tokens_by_ip[test_ip]) == 0
    records = [
        r for r in public_rate_limiter._reservation_records.values() if r.ip == test_ip
    ]
    assert len(records) == 1
    assert records[0].status == ReservationStatus.RELEASED


@pytest.mark.asyncio
async def test_contact_missing_general_contact_division_returns_500_without_consuming_quota(
    db_session: AsyncSession,
    async_client: AsyncClient,
):
    test_ip = "198.51.100.213"
    await db_session.execute(delete(Division).where(Division.id == "general-contact"))
    await db_session.commit()

    try:
        res = await async_client.post(
            "/api/v1/public/contact",
            json=_contact_payload(),
            headers={"Origin": TRUSTED_ORIGIN, "X-Forwarded-For": test_ip},
        )
        assert res.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
        assert "EB-CON-" not in res.text
        count = await db_session.scalar(select(func.count(Enquiry.id)))
        assert count == 0
        assert len(public_rate_limiter._submissions[test_ip]) == 0
    finally:
        await seed_divisions(db_session)

@pytest.mark.asyncio
async def test_contact_idempotency_returns_original_reference_for_identical_retry(
    db_session: AsyncSession,
    async_client: AsyncClient,
):
    key = "contact-retry-key-00000001"
    payload = _contact_payload()
    first = await async_client.post(
        "/api/v1/public/contact",
        json={**payload, "idempotency_key": key},
        headers={"Origin": TRUSTED_ORIGIN},
    )
    retry = await async_client.post(
        "/api/v1/public/contact",
        json=payload,
        headers={"Origin": TRUSTED_ORIGIN, "Idempotency-Key": key},
    )

    assert first.status_code == status.HTTP_201_CREATED
    assert retry.status_code == status.HTTP_201_CREATED
    assert retry.json()["data"]["reference_number"] == first.json()["data"]["reference_number"]
    assert await db_session.scalar(select(func.count(Enquiry.id))) == 1


@pytest.mark.asyncio
async def test_contact_idempotency_rejects_changed_payload_for_same_key(
    db_session: AsyncSession,
    async_client: AsyncClient,
):
    key = "contact-retry-key-00000002"
    first = await async_client.post(
        "/api/v1/public/contact",
        json=_contact_payload(idempotency_key=key),
        headers={"Origin": TRUSTED_ORIGIN},
    )
    changed = await async_client.post(
        "/api/v1/public/contact",
        json=_contact_payload(
            idempotency_key=key,
            comments="A materially different contact request with changed content.",
        ),
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert first.status_code == status.HTTP_201_CREATED
    assert changed.status_code == status.HTTP_409_CONFLICT
    assert await db_session.scalar(select(func.count(Enquiry.id))) == 1


@pytest.mark.asyncio
async def test_contact_idempotency_rejects_conflicting_header_and_body_keys(
    async_client: AsyncClient,
):
    response = await async_client.post(
        "/api/v1/public/contact",
        json=_contact_payload(idempotency_key="contact-body-key-00000001"),
        headers={
            "Origin": TRUSTED_ORIGIN,
            "Idempotency-Key": "contact-header-key-00000001",
        },
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST

