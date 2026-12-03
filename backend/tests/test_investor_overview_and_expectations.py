"""Tests for Investor Overview Dashboard calculations, MYR/INR conversion, expectations, and security isolation."""

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.login_throttle import login_failure_throttle
from app.core.security import hash_password
from app.db.seeds import seed_divisions, seed_roles
from app.models.admin import AdminUser, AdminUserRole
from app.models.division import Division
from app.models.portal import (
    PORTAL_ROLE_CUSTOMER,
    PORTAL_ROLE_INVESTOR,
    Investment,
    InvestorDividend,
    PortalUser,
)

PASSWORD = "CorporatePass2026!#"
ORIGIN = {"Origin": "http://localhost:3000"}


async def _create_portal_user(db: AsyncSession, *, email: str, role: str, full_name: str = "Test User") -> PortalUser:
    user = PortalUser(
        email=email,
        password_hash=hash_password(PASSWORD),
        role=role,
        full_name=full_name,
        company_name="Apex Holdings Sdn. Bhd." if role == PORTAL_ROLE_INVESTOR else None,
        contact_number="+60123456789",
        country="Malaysia",
        is_active=True,
        email_verified_at=datetime.now(UTC),
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def _create_super_admin(db: AsyncSession, email: str) -> AdminUser:
    await seed_roles(db)
    admin = AdminUser(
        email=email,
        password_hash=hash_password(PASSWORD),
        first_name="Super",
        last_name="Admin",
        is_active=True,
    )
    db.add(admin)
    await db.flush()
    db.add(AdminUserRole(admin_user_id=admin.id, role_id="SUPER_ADMIN"))
    await db.commit()
    await db.refresh(admin)
    return admin


async def _login_investor(client: AsyncClient, email: str) -> tuple[dict[str, str], str]:
    res = await client.post("/api/v1/investor/login", json={"email": email, "password": PASSWORD}, headers=ORIGIN)
    assert res.status_code == 200
    csrf = res.json()["data"]["csrf_token"]
    return dict(res.cookies), csrf


@pytest.mark.asyncio
async def test_investor_overview_empty_and_currency_validation(db_session: AsyncSession, async_client: AsyncClient):
    await login_failure_throttle.reset()
    inv_email = f"empty-inv-{uuid.uuid4().hex[:6]}@example.com"
    inv = await _create_portal_user(db_session, email=inv_email, role=PORTAL_ROLE_INVESTOR, full_name="Empty Investor")

    # Unauthenticated request rejected (401)
    unauth = await async_client.get("/api/v1/investor/dashboard")
    assert unauth.status_code == 401

    cookies, _ = await _login_investor(async_client, inv_email)
    res = await async_client.get("/api/v1/investor/dashboard?currency=MYR", cookies=cookies)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["profile"]["email"] == inv_email
    assert data["profile"]["investor_code"].startswith("EB-INV-")
    assert data["profile"]["id"] == str(inv.id)
    assert data["financial_summary"]["total_capital_invested"] == "0.00"
    assert data["financial_summary"]["active_investment_principal"] == "0.00"
    assert data["financial_summary"]["current_investment_value"] is None
    assert data["financial_summary"]["profit_received"] == "0.00"
    assert data["financial_summary"]["pending_profit"] == "0.00"
    assert data["financial_summary"]["total_recognized_profit"] == "0.00"
    assert data["financial_summary"]["realized_roi_percent"] is None
    assert data["financial_summary"]["total_roi_percent"] is None
    assert data["allocation_details"] == []
    assert data["performance_series"] == []

    bad_cur = await async_client.get("/api/v1/investor/dashboard?currency=XYZ", cookies=cookies)
    assert bad_cur.status_code == 400


@pytest.mark.asyncio
async def test_investor_overview_calculations_myr_inr_and_isolation(db_session: AsyncSession, async_client: AsyncClient):
    await login_failure_throttle.reset()
    await seed_divisions(db_session)
    divs = (await db_session.execute(select(Division).limit(2))).scalars().all()
    assert len(divs) >= 2

    inv_a_email = f"inv-a-{uuid.uuid4().hex[:6]}@example.com"
    inv_b_email = f"inv-b-{uuid.uuid4().hex[:6]}@example.com"
    cust_email = f"cust-{uuid.uuid4().hex[:6]}@example.com"
    inv_a = await _create_portal_user(db_session, email=inv_a_email, role=PORTAL_ROLE_INVESTOR, full_name="Investor Alpha")
    inv_b = await _create_portal_user(db_session, email=inv_b_email, role=PORTAL_ROLE_INVESTOR, full_name="Investor Beta")
    await _create_portal_user(db_session, email=cust_email, role=PORTAL_ROLE_CUSTOMER, full_name="Customer Only")

    today = datetime.now(UTC).date()
    # Investor A: 100,000.00 MYR + 50,000.00 MYR + 10,000.00 CANCELLED (excluded)
    db_session.add_all([
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv_a.id,
            division_id=divs[0].id,
            amount=Decimal("100000.00"),
            currency="MYR",
            invested_on=today - timedelta(days=120),
            status="ACTIVE",
            summary="Primary allocation",
        ),
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv_a.id,
            division_id=divs[1].id,
            amount=Decimal("50000.00"),
            currency="MYR",
            invested_on=today - timedelta(days=20),
            status="ACTIVE",
            summary="Secondary allocation",
        ),
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv_a.id,
            division_id=divs[0].id,
            amount=Decimal("10000.00"),
            currency="MYR",
            invested_on=today - timedelta(days=10),
            status="CANCELLED",
        ),
        # Investor B: 999,999.00 MYR (must never leak to Investor A)
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv_b.id,
            division_id=divs[0].id,
            amount=Decimal("999999.00"),
            currency="MYR",
            invested_on=today - timedelta(days=5),
            status="ACTIVE",
        ),
        # Investor A Dividends: 12,000.00 Paid + 3,000.00 Declared
        InvestorDividend(
            investor_id=inv_a.id,
            financial_year=2026,
            period="Q1",
            net_amount=Decimal("12000.00"),
            currency="MYR",
            status="Paid",
            payment_date=datetime.now(UTC) - timedelta(days=15),
            is_published=True,
        ),
        InvestorDividend(
            investor_id=inv_a.id,
            financial_year=2026,
            period="Q2",
            net_amount=Decimal("3000.00"),
            currency="MYR",
            status="Declared",
            declaration_date=datetime.now(UTC) - timedelta(days=2),
            is_published=True,
        ),
    ])
    await db_session.commit()

    # Customer cannot access investor dashboard
    async_client.cookies.clear()
    cust_login = await async_client.post("/api/v1/auth/login", json={"email": cust_email, "password": PASSWORD}, headers=ORIGIN)
    assert cust_login.status_code == 200
    cust_cookies = dict(cust_login.cookies)
    async_client.cookies.clear()
    cust_res = await async_client.get("/api/v1/investor/dashboard", cookies=cust_cookies)
    assert cust_res.status_code == 401

    # Investor A MYR overview
    async_client.cookies.clear()
    cookies_a, _ = await _login_investor(async_client, inv_a_email)
    myr_res = await async_client.get("/api/v1/investor/dashboard?currency=MYR&range=ALL", cookies=cookies_a)
    assert myr_res.status_code == 200
    myr = myr_res.json()["data"]

    fin_myr = myr["financial_summary"]
    assert fin_myr["reporting_currency"] == "MYR"
    assert fin_myr["total_capital_invested"] == "150000.00"
    assert fin_myr["active_investment_principal"] == "150000.00"
    assert fin_myr["current_investment_value"] is None
    assert fin_myr["profit_received"] == "12000.00"
    assert fin_myr["pending_profit"] == "3000.00"
    assert fin_myr["total_recognized_profit"] == "15000.00"
    assert fin_myr["realized_roi_percent"] == "8.00"
    assert fin_myr["total_roi_percent"] == "10.00"

    assert len(myr["allocation_details"]) == 2
    assert myr["allocation_details"][0]["share_percent"] == "66.7"
    assert myr["allocation_details"][1]["share_percent"] == "33.3"
    assert len(myr["performance_series"]) >= 3

    # Date filter 1M excludes the 120-day-old point while preserving cumulative baseline
    res_1m = await async_client.get("/api/v1/investor/dashboard?currency=MYR&range=1M", cookies=cookies_a)
    assert res_1m.status_code == 200
    series_1m = res_1m.json()["data"]["performance_series"]
    assert all(date.fromisoformat(p["date"]) >= today - timedelta(days=30) for p in series_1m)
    assert series_1m[-1]["invested_cumulative"] == "150000.00"
    assert series_1m[-1]["deployed_capital_cumulative"] == "150000.00"

    # Investor A INR conversion (1 MYR = 19.25 INR)
    inr_res = await async_client.get("/api/v1/investor/dashboard?currency=INR&range=ALL", cookies=cookies_a)
    assert inr_res.status_code == 200
    inr = inr_res.json()["data"]
    assert inr["conversion_info"]["base_currency"] == "MYR"
    assert inr["conversion_info"]["quote_currency"] == "INR"
    assert inr["conversion_info"]["rate"] == "19.2500"
    assert inr["conversion_info"]["is_static_reference"] is True
    assert inr["conversion_info"]["applied_rates"] == [{"from_currency": "MYR", "to_currency": "INR", "rate": "19.2500"}]
    fin_inr = inr["financial_summary"]
    assert fin_inr["total_capital_invested"] == "2887500.00"
    assert fin_inr["active_investment_principal"] == "2887500.00"
    assert fin_inr["current_investment_value"] is None
    assert fin_inr["profit_received"] == "231000.00"
    assert fin_inr["pending_profit"] == "57750.00"
    assert fin_inr["total_recognized_profit"] == "288750.00"
    assert fin_inr["realized_roi_percent"] == "8.00"
    assert fin_inr["total_roi_percent"] == "10.00"

    # Investor B isolation check
    async_client.cookies.clear()
    cookies_b, _ = await _login_investor(async_client, inv_b_email)
    b_res = await async_client.get("/api/v1/investor/dashboard?currency=MYR", cookies=cookies_b)
    assert b_res.status_code == 200
    assert b_res.json()["data"]["financial_summary"]["total_capital_invested"] == "999999.00"
    assert b_res.json()["data"]["financial_summary"]["total_recognized_profit"] == "0.00"


@pytest.mark.asyncio
async def test_strict_status_classification_roi_and_bidirectional_fx_rounding(
    db_session: AsyncSession, async_client: AsyncClient
):
    await login_failure_throttle.reset()
    await seed_divisions(db_session)
    div = (await db_session.execute(select(Division).limit(1))).scalar_one()

    inv_email = f"strict-inv-{uuid.uuid4().hex[:6]}@example.com"
    inv = await _create_portal_user(db_session, email=inv_email, role=PORTAL_ROLE_INVESTOR, full_name="Strict Investor")
    today = datetime.now(UTC).date()

    # Investments: ACTIVE (1000) + MATURED (1000) = 2000 deployed;
    # PENDING (500) + EXITED (500) -> included in total_capital_invested (3000) but excluded from deployed_capital (2000);
    # CANCELLED (999) -> excluded from both.
    db_session.add_all([
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv.id,
            division_id=div.id,
            amount=Decimal("1000.00"),
            currency="MYR",
            invested_on=today - timedelta(days=50),
            status="ACTIVE",
        ),
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv.id,
            division_id=div.id,
            amount=Decimal("1000.00"),
            currency="MYR",
            invested_on=today - timedelta(days=40),
            status="MATURED",
        ),
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv.id,
            division_id=div.id,
            amount=Decimal("500.00"),
            currency="MYR",
            invested_on=today - timedelta(days=30),
            status="PENDING",
        ),
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv.id,
            division_id=div.id,
            amount=Decimal("500.00"),
            currency="MYR",
            invested_on=today - timedelta(days=20),
            status="EXITED",
        ),
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv.id,
            division_id=div.id,
            amount=Decimal("999.00"),
            currency="MYR",
            invested_on=today - timedelta(days=10),
            status="CANCELLED",
        ),
        # Dividends:
        # Received: PAID (100) + DISTRIBUTED (50) + SETTLED (50) = 200
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P1", net_amount=Decimal("100.00"), currency="MYR", status="Paid", is_published=True),
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P2", net_amount=Decimal("50.00"), currency="MYR", status="DISTRIBUTED", is_published=True),
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P3", net_amount=Decimal("50.00"), currency="MYR", status="Settled", is_published=True),
        # Pending: DECLARED (40) + PENDING (30) + PROCESSING (30) = 100
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P4", net_amount=Decimal("40.00"), currency="MYR", status="Declared", is_published=True),
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P5", net_amount=Decimal("30.00"), currency="MYR", status="Pending", is_published=True),
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P6", net_amount=Decimal("30.00"), currency="MYR", status="Processing", is_published=True),
        # Excluded: ANNOUNCED, CANCELLED, VOID, REJECTED, and UNKNOWN status
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P7", net_amount=Decimal("999.00"), currency="MYR", status="Announced", is_published=True),
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P8", net_amount=Decimal("999.00"), currency="MYR", status="Cancelled", is_published=True),
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P9", net_amount=Decimal("999.00"), currency="MYR", status="Void", is_published=True),
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P10", net_amount=Decimal("999.00"), currency="MYR", status="Rejected", is_published=True),
        InvestorDividend(investor_id=inv.id, financial_year=2026, period="P11", net_amount=Decimal("999.00"), currency="MYR", status="Estimated_Unapproved", is_published=True),
    ])
    await db_session.commit()

    async_client.cookies.clear()
    cookies, _ = await _login_investor(async_client, inv_email)
    res = await async_client.get("/api/v1/investor/dashboard?currency=MYR&range=ALL", cookies=cookies)
    assert res.status_code == 200
    fin = res.json()["data"]["financial_summary"]
    assert fin["total_capital_invested"] == "3000.00"
    assert fin["active_investment_principal"] == "2000.00"
    assert fin["current_investment_value"] is None
    assert fin["profit_received"] == "200.00"
    assert fin["pending_profit"] == "100.00"
    assert fin["total_recognized_profit"] == "300.00"
    # Realized ROI = 200 / 2000 * 100 = 10.00%; Total ROI = 300 / 2000 * 100 = 15.00%
    assert fin["realized_roi_percent"] == "10.00"
    assert fin["total_roi_percent"] == "15.00"

    # Zero deployed capital (only PENDING/EXITED) -> ROI is None
    inv_zero_email = f"zero-dep-{uuid.uuid4().hex[:6]}@example.com"
    inv_zero = await _create_portal_user(db_session, email=inv_zero_email, role=PORTAL_ROLE_INVESTOR, full_name="Zero Deployed")
    db_session.add_all([
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv_zero.id,
            division_id=div.id,
            amount=Decimal("100.00"),
            currency="INR",
            invested_on=today,
            status="PENDING",
        ),
        Investment(
            reference_number=f"INV-{uuid.uuid4().hex[:8].upper()}",
            investor_id=inv_zero.id,
            division_id=div.id,
            amount=Decimal("100.00"),
            currency="INR",
            invested_on=today,
            status="EXITED",
        ),
    ])
    await db_session.commit()

    async_client.cookies.clear()
    cookies_z, _ = await _login_investor(async_client, inv_zero_email)
    # Test INR -> MYR conversion direction & zero-drift sum: (100+100)*0.0519 = 10.38 MYR
    res_z = await async_client.get("/api/v1/investor/dashboard?currency=MYR", cookies=cookies_z)
    assert res_z.status_code == 200
    data_z = res_z.json()["data"]
    assert data_z["conversion_info"]["applied_rates"] == [{"from_currency": "INR", "to_currency": "MYR", "rate": "0.0519"}]
    assert data_z["financial_summary"]["total_capital_invested"] == "10.38"
    assert data_z["financial_summary"]["active_investment_principal"] == "0.00"
    assert data_z["financial_summary"]["realized_roi_percent"] is None
    assert data_z["financial_summary"]["total_roi_percent"] is None


@pytest.mark.asyncio
async def test_investor_expectations_lifecycle_and_security(db_session: AsyncSession, async_client: AsyncClient):
    await login_failure_throttle.reset()
    inv_a_email = f"exp-a-{uuid.uuid4().hex[:6]}@example.com"
    inv_b_email = f"exp-b-{uuid.uuid4().hex[:6]}@example.com"
    admin_email = f"exp-admin-{uuid.uuid4().hex[:6]}@example.com"

    inv_a = await _create_portal_user(db_session, email=inv_a_email, role=PORTAL_ROLE_INVESTOR, full_name="Exp Investor A")
    await _create_portal_user(db_session, email=inv_b_email, role=PORTAL_ROLE_INVESTOR, full_name="Exp Investor B")
    await _create_super_admin(db_session, admin_email)

    cookies_a, csrf_a = await _login_investor(async_client, inv_a_email)

    # 1. Investor A submits expectations
    create_res = await async_client.post(
        "/api/v1/investor/expectations",
        json={
            "expected_annual_roi": "12.50",
            "preferred_distribution_frequency": "QUARTERLY",
            "expected_investment_duration": "3-5 Years",
            "preferred_divisions": ["Petroleum Products", "Agricultural Drones"],
            "expected_company_growth": "Expand ASEAN trade corridors",
            "risk_tolerance": "MODERATE",
            "investment_horizon": "MEDIUM_TERM",
            "suggestions": "Quarterly division breakdown briefings",
        },
        cookies=cookies_a,
        headers={**ORIGIN, "X-CSRF-Token": csrf_a},
    )
    assert create_res.status_code == 201
    exp = create_res.json()["data"]
    exp_id = exp["id"]
    assert exp["investor_id"] == str(inv_a.id)
    assert exp["review_status"] == "SUBMITTED"
    assert exp["expected_annual_roi"] == "12.50"

    # 2. Investor A edits expectations
    patch_res = await async_client.patch(
        f"/api/v1/investor/expectations/{exp_id}",
        json={"expected_annual_roi": "14.00", "additional_comments": "Updated target"},
        cookies=cookies_a,
        headers={**ORIGIN, "X-CSRF-Token": csrf_a},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["data"]["expected_annual_roi"] == "14.00"

    # 3. Investor B cannot see or edit Investor A's expectations
    cookies_b, csrf_b = await _login_investor(async_client, inv_b_email)
    list_b = await async_client.get("/api/v1/investor/expectations", cookies=cookies_b)
    assert list_b.status_code == 200
    assert list_b.json()["data"] == []

    hijack = await async_client.patch(
        f"/api/v1/investor/expectations/{exp_id}",
        json={"suggestions": "Tampered"},
        cookies=cookies_b,
        headers={**ORIGIN, "X-CSRF-Token": csrf_b},
    )
    assert hijack.status_code == 404

    # 4. Super Admin lists, reviews, and responds to Investor A's expectation
    admin_login = await async_client.post("/api/v1/auth/login", json={"email": admin_email, "password": PASSWORD}, headers=ORIGIN)
    assert admin_login.status_code == 200
    admin_cookies = dict(admin_login.cookies)
    admin_csrf = admin_login.json()["data"]["csrf_token"]

    admin_list = await async_client.get(
        f"/api/v1/admin/investor-expectations?investor_id={inv_a.id}",
        cookies=admin_cookies,
    )
    assert admin_list.status_code == 200
    assert len(admin_list.json()["data"]) == 1

    review_res = await async_client.patch(
        f"/api/v1/admin/investor-expectations/{exp_id}",
        json={
            "review_status": "REVIEWED",
            "management_response": "Thank you for your feedback. Noted for Q1 IR briefing.",
        },
        cookies=admin_cookies,
        headers={**ORIGIN, "X-CSRF-Token": admin_csrf},
    )
    assert review_res.status_code == 200
    reviewed = review_res.json()["data"]
    assert reviewed["review_status"] == "REVIEWED"
    assert "Q1 IR briefing" in reviewed["management_response"]
    assert reviewed["reviewed_at"] is not None

    # 5. Investor A sees management response and updated status
    async_client.cookies.clear()
    list_a = await async_client.get("/api/v1/investor/expectations", cookies=cookies_a)
    assert list_a.status_code == 200
    assert list_a.json()["data"][0]["review_status"] == "REVIEWED"
    assert "Q1 IR briefing" in list_a.json()["data"][0]["management_response"]

    # 6. Mass-assignment & schema validation rejection (422) on investor PATCH
    for forbidden_payload in (
        {"investor_id": str(uuid.uuid4())},
        {"review_status": "REVIEWED"},
        {"management_response": "Self-approved"},
        {"reviewed_by_admin_id": str(uuid.uuid4())},
        {"reviewed_at": datetime.now(UTC).isoformat()},
        {"expected_annual_roi": "12.345"},
        {"preferred_divisions": ["X" * 101]},
    ):
        bad_patch = await async_client.patch(
            f"/api/v1/investor/expectations/{exp_id}",
            json=forbidden_payload,
            cookies=cookies_a,
            headers={**ORIGIN, "X-CSRF-Token": csrf_a},
        )
        assert bad_patch.status_code == 422

    # 7. Empty PATCH rejected (422) and no-op PATCH cannot reset a reviewed expectation
    empty_patch = await async_client.patch(
        f"/api/v1/investor/expectations/{exp_id}",
        json={},
        cookies=cookies_a,
        headers={**ORIGIN, "X-CSRF-Token": csrf_a},
    )
    assert empty_patch.status_code == 422

    noop_patch = await async_client.patch(
        f"/api/v1/investor/expectations/{exp_id}",
        json={"expected_annual_roi": "14.00"},
        cookies=cookies_a,
        headers={**ORIGIN, "X-CSRF-Token": csrf_a},
    )
    assert noop_patch.status_code == 200
    assert noop_patch.json()["data"]["review_status"] == "REVIEWED"
    assert "Q1 IR briefing" in noop_patch.json()["data"]["management_response"]

    # 8. Substantive investor edit resets review_status and clears stale management review fields
    substantive_patch = await async_client.patch(
        f"/api/v1/investor/expectations/{exp_id}",
        json={"suggestions": "Updated suggestion after review"},
        cookies=cookies_a,
        headers={**ORIGIN, "X-CSRF-Token": csrf_a},
    )
    assert substantive_patch.status_code == 200
    reset_data = substantive_patch.json()["data"]
    assert reset_data["review_status"] == "SUBMITTED"
    assert reset_data["management_response"] is None
    assert reset_data["reviewed_at"] is None

    # Verify reviewed_by_admin_id is also cleared in the DB
    from app.models.portal import InvestorExpectation

    db_exp = (
        await db_session.execute(select(InvestorExpectation).where(InvestorExpectation.id == uuid.UUID(exp_id)))
    ).scalar_one()
    await db_session.refresh(db_exp)
    assert db_exp.reviewed_by_admin_id is None

    # 9. Concurrent investor edit and admin review serialize under SELECT ... FOR UPDATE without inconsistent state
    import asyncio
    from sqlalchemy.ext.asyncio import async_sessionmaker
    from starlette.requests import Request as StarletteRequest
    from app.api.v1.endpoints.portal import update_investor_expectation
    from app.api.v1.endpoints.admin_portal import review_investor_expectation_admin
    from app.models.admin import AdminUser
    from app.models.portal import PortalSession
    from app.schemas.portal import InvestorExpectationAdminReviewIn, InvestorExpectationUpdateIn

    session_factory = async_sessionmaker(bind=db_session.bind, class_=AsyncSession, expire_on_commit=False)
    admin_row = (await db_session.execute(select(AdminUser).where(AdminUser.email == admin_email))).scalar_one()
    inv_sess = PortalSession(
        id=f"conc-{uuid.uuid4().hex}",
        portal_user_id=inv_a.id,
        role=PORTAL_ROLE_INVESTOR,
        csrf_token="conc-csrf",
        expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    db_session.add(inv_sess)
    await db_session.commit()

    def _fake_req() -> StarletteRequest:
        return StarletteRequest({"type": "http", "headers": [(b"origin", b"http://localhost:3000")], "client": ("127.0.0.1", 12345)})

    async def _run_investor_edit():
        async with session_factory() as s:
            u = (await s.execute(select(PortalUser).where(PortalUser.id == inv_a.id))).scalar_one()
            sess = (await s.execute(select(PortalSession).where(PortalSession.id == inv_sess.id))).scalar_one()
            return await update_investor_expectation(
                uuid.UUID(exp_id),
                InvestorExpectationUpdateIn(additional_comments="Concurrent investor comment"),
                _fake_req(),
                (sess, u),
                s,
            )

    async def _run_admin_review():
        async with session_factory() as s:
            adm = (await s.execute(select(AdminUser).where(AdminUser.id == admin_row.id))).scalar_one()
            return await review_investor_expectation_admin(
                uuid.UUID(exp_id),
                InvestorExpectationAdminReviewIn(review_status="ACKNOWLEDGED", management_response="Concurrent admin ack"),
                _fake_req(),
                s,
                adm,
            )

    await asyncio.gather(_run_investor_edit(), _run_admin_review())
    await db_session.refresh(db_exp)
    # Depending on lock acquisition order, final DB state must be 100% consistent:
    # either investor won last (SUBMITTED + cleared review) OR admin won last (ACKNOWLEDGED + response).
    if db_exp.review_status == "SUBMITTED":
        assert db_exp.management_response is None
        assert db_exp.reviewed_at is None
        assert db_exp.reviewed_by_admin_id is None
    else:
        assert db_exp.review_status == "ACKNOWLEDGED"
        assert db_exp.management_response == "Concurrent admin ack"
        assert db_exp.reviewed_at is not None
        assert db_exp.reviewed_by_admin_id == admin_row.id
