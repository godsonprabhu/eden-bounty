"""Login performance (Server-Timing) and investor portal content isolation tests."""

from datetime import UTC, datetime
import time
import uuid

import pytest

from app.core.login_throttle import login_failure_throttle
from app.core.security import hash_password
from app.models.admin import AdminUser
from app.models.portal import PORTAL_ROLE_CUSTOMER, PORTAL_ROLE_INVESTOR, PortalUser
from tests.test_portal import ORIGIN


@pytest.mark.asyncio
async def test_admin_customer_investor_login_performance_and_server_timing(db_session, async_client):
    await login_failure_throttle.reset()
    pw = "PerfVerify#2026!"
    suffix = uuid.uuid4().hex[:6]

    admin_email = f"perf-adm-{suffix}@example.com"
    cust_email = f"perf-cust-{suffix}@example.com"
    inv_email = f"perf-inv-{suffix}@example.com"

    db_session.add(
        AdminUser(
            email=admin_email,
            password_hash=hash_password(pw),
            first_name="Perf",
            last_name="Admin",
            is_active=True,
        )
    )
    db_session.add(
        PortalUser(
            email=cust_email,
            password_hash=hash_password(pw),
            role=PORTAL_ROLE_CUSTOMER,
            full_name="Perf Customer",
            is_active=True,
            email_verified_at=datetime.now(UTC),
        )
    )
    db_session.add(
        PortalUser(
            email=inv_email,
            password_hash=hash_password(pw),
            role=PORTAL_ROLE_INVESTOR,
            full_name="Perf Investor",
            is_active=True,
            email_verified_at=datetime.now(UTC),
        )
    )
    await db_session.commit()

    timings: dict[str, dict[str, str | float]] = {}
    for label, endpoint, email in [
        ("ADMIN", "/api/v1/auth/login", admin_email),
        ("CUSTOMER", "/api/v1/auth/login", cust_email),
        ("INVESTOR", "/api/v1/investor/login", inv_email),
    ]:
        t0 = time.perf_counter()
        res = await async_client.post(endpoint, json={"email": email, "password": pw}, headers=ORIGIN)
        elapsed_ms = (time.perf_counter() - t0) * 1000
        assert res.status_code == 200, f"{label} login failed: {res.text}"
        assert res.json()["data"]["account_type"] == label
        st = res.headers.get("Server-Timing", "")
        assert "db;dur=" in st and "argon2;dur=" in st and "total;dur=" in st
        timings[label] = {"elapsed_ms": round(elapsed_ms, 1), "server_timing": st}
        assert elapsed_ms < 2000

    print("LOGIN_TIMINGS:", timings)



@pytest.mark.asyncio
async def test_supabase_managed_portal_account_cannot_use_legacy_password_login(db_session, async_client):
    email = f"supabase-managed-{uuid.uuid4().hex[:8]}@example.com"
    db_session.add(
        PortalUser(
            email=email,
            password_hash="!supabase-auth-managed",
            auth_provider="SUPABASE",
            role=PORTAL_ROLE_CUSTOMER,
            full_name="Supabase Managed",
            is_active=True,
            email_verified_at=datetime.now(UTC),
        )
    )
    await db_session.commit()

    response = await async_client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "AnyPassword#2026!"},
        headers=ORIGIN,
    )

    assert response.status_code == 401
    assert "session" not in response.headers.get("set-cookie", "").lower()
