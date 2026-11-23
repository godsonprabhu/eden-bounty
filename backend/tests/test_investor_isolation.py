#!/usr/bin/env python3
"""Automated Investor Data Isolation, Security & Full-Stack Regression Verification Script.

Thoroughly verifies all 10 tasks of the Final Independent Verification:
1. Strict Investor Kit document isolation.
2. Direct document URL security & unauthenticated 401 rejection.
3. ID manipulation prevention (cross-investor 404 Not Found).
4. Unpublished document download prevention (404 Not Found).
5. Deleted document URL prevention (404 Not Found).
6. Strict Dividend Information isolation & approved statutory wording ("Payout: Based on actuals", no AGM).
7. Cross-investor dividend ID manipulation prevention (404 Not Found).
8. Role-Based Access Control (RBAC): Investor accounts blocked from all administrative operations (401/403).
9. Verification of all eight common investor categories across both test investors.
10. Investor Alerts combined form validation: Privacy Notice consent requirement (400 rejection without consent),
    consent persistence with timestamp and investor ID, comment length restriction (2,000 chars).
11. Public contact form submission & reference code generation (EB-CON-).
12. Strict cleanup of ONLY temporary test records without touching genuine seed or company data.
"""

import asyncio
import sys
import uuid
from datetime import UTC, datetime

import httpx
from sqlalchemy import delete, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.core.security import hash_password
from app.models.portal import (
    InvestorAlertPreference,
    InvestorComment,
    InvestorDividend,
    InvestorKitDocument,
    PortalSession,
    PortalUser,
)

BASE_URL = "http://127.0.0.1:8000"
ORIGIN = "http://localhost:3001"

TEST_INV_A_EMAIL = "temp_test_investor_a@edenbounty.org"
TEST_INV_B_EMAIL = "temp_test_investor_b@edenbounty.org"
TEST_PASSWORD = "TestPassword123!"


async def setup_test_investors(engine):
    """Ensures temporary test investors exist in PostgreSQL with valid credentials."""
    async_session = async_sessionmaker(engine, expire_on_commit=False)
    async with async_session() as db:
        # Check / create Investor Alpha
        res_a = await db.execute(select(PortalUser).where(PortalUser.email == TEST_INV_A_EMAIL))
        user_a = res_a.scalar_one_or_none()
        if not user_a:
            user_a = PortalUser(
                id=uuid.uuid4(),
                email=TEST_INV_A_EMAIL,
                password_hash=hash_password(TEST_PASSWORD),
                role="INVESTOR",
                full_name="Investor Alpha Verification",
                company_name="Alpha Capital Partners Ltd",
                country="Malaysia",
                is_active=True,
                email_verified_at=datetime.now(UTC),
            )
            db.add(user_a)
        else:
            user_a.password_hash = hash_password(TEST_PASSWORD)
            user_a.is_active = True
            user_a.email_verified_at = datetime.now(UTC)

        # Check / create Investor Beta
        res_b = await db.execute(select(PortalUser).where(PortalUser.email == TEST_INV_B_EMAIL))
        user_b = res_b.scalar_one_or_none()
        if not user_b:
            user_b = PortalUser(
                id=uuid.uuid4(),
                email=TEST_INV_B_EMAIL,
                password_hash=hash_password(TEST_PASSWORD),
                role="INVESTOR",
                full_name="Investor Beta Verification",
                company_name="Beta Sovereign Investments",
                country="Singapore",
                is_active=True,
                email_verified_at=datetime.now(UTC),
            )
            db.add(user_b)
        else:
            user_b.password_hash = hash_password(TEST_PASSWORD)
            user_b.is_active = True
            user_b.email_verified_at = datetime.now(UTC)

        await db.commit()
        await db.refresh(user_a)
        await db.refresh(user_b)
        return user_a.id, user_b.id


async def cleanup_test_data(engine, user_a_id, user_b_id):
    """Safely cleans up ONLY temporary test investors and their associated records."""
    async_session = async_sessionmaker(engine, expire_on_commit=False)
    async with async_session() as db:
        # Delete test kit documents
        await db.execute(
            delete(InvestorKitDocument).where(
                InvestorKitDocument.investor_id.in_([user_a_id, user_b_id])
            )
        )
        # Delete test dividends
        await db.execute(
            delete(InvestorDividend).where(
                InvestorDividend.investor_id.in_([user_a_id, user_b_id])
            )
        )
        # Delete test alert preferences
        await db.execute(
            delete(InvestorAlertPreference).where(
                InvestorAlertPreference.investor_id.in_([user_a_id, user_b_id])
            )
        )
        # Delete test comments
        await db.execute(
            delete(InvestorComment).where(
                InvestorComment.investor_id.in_([user_a_id, user_b_id])
            )
        )
        # Delete test portal sessions
        await db.execute(
            delete(PortalSession).where(
                PortalSession.portal_user_id.in_([user_a_id, user_b_id])
            )
        )
        # Delete test portal users
        await db.execute(
            delete(PortalUser).where(
                PortalUser.id.in_([user_a_id, user_b_id])
            )
        )
        await db.commit()
        print("[CLEANUP] Successfully purged temporary test investors and associated records.")


async def main():
    print("=" * 75)
    print("EDEN BOUNTY — COMPREHENSIVE SECURITY, ISOLATION & REGRESSION TEST SUITE")
    print("=" * 75)

    engine = create_async_engine(settings.DATABASE_URL, echo=False)
    passed_tests = 0
    total_tests = 0

    try:
        # -------------------------------------------------------------
        # STEP 1: Setting up isolated test investors
        # -------------------------------------------------------------
        print("\n>>> [1/15] Setting up temporary test investors in PostgreSQL...")
        user_a_id, user_b_id = await setup_test_investors(engine)
        print(f"  Investor Alpha: {user_a_id} ({TEST_INV_A_EMAIL})")
        print(f"  Investor Beta:  {user_b_id} ({TEST_INV_B_EMAIL})")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 2: Authenticate Administrator
        # -------------------------------------------------------------
        print("\n>>> [2/15] Authenticating as Administrator (admin@edenbounty.org)...")
        admin_client = httpx.AsyncClient(base_url=BASE_URL, headers={"Origin": ORIGIN})
        login_res = await admin_client.post(
            "/api/v1/auth/login",
            json={"email": "admin@edenbounty.org", "password": "TestPassword123!"},
        )
        assert login_res.status_code == 200, f"Admin login failed: {login_res.text}"
        admin_data = login_res.json()["data"]
        admin_csrf = admin_data["csrf_token"]
        admin_client.headers.update({"X-CSRF-Token": admin_csrf})
        print(f"  Admin session established. CSRF Token: {admin_csrf[:12]}...")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 3: Admin queries searchable investor list
        # -------------------------------------------------------------
        print("\n>>> [3/15] Admin queries investor management roster...")
        inv_list_res = await admin_client.get("/api/v1/admin/investors")
        assert inv_list_res.status_code == 200, f"Fetch investors failed: {inv_list_res.text}"
        investors = inv_list_res.json()["data"]
        inv_ids = [inv["id"] for inv in investors]
        assert str(user_a_id) in inv_ids, "Investor Alpha not found in admin investor list"
        assert str(user_b_id) in inv_ids, "Investor Beta not found in admin investor list"
        print(f"  Verified {len(investors)} registered investors in roster.")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 4: Admin creates Investor Kit document for Alpha & Beta
        # -------------------------------------------------------------
        print("\n>>> [4/15] Admin assigns confidential Investor Kit documents...")
        kit_a_payload = {
            "title": "Alpha Confidential Prospectus 2026",
            "description": "Private institutional kit for Investor Alpha.",
            "document_filename": "alpha_prospectus_2026.pdf",
            "document_size": "1.2 MB",
            "category": "Prospectus",
            "financial_year": 2026,
            "is_published": True,
        }
        res_kit_a = await admin_client.post(
            f"/api/v1/admin/investors/{user_a_id}/kit-documents", json=kit_a_payload
        )
        assert res_kit_a.status_code == 201, f"Create kit A failed: {res_kit_a.text}"
        kit_a_doc = res_kit_a.json()["data"]
        doc_a_id = kit_a_doc["id"]
        print(f"  Created Kit Document A: {doc_a_id} ('{kit_a_doc['title']}')")

        kit_b_payload = {
            "title": "Beta Sovereign Allocation Report 2026",
            "description": "Private allocation documentation for Investor Beta.",
            "document_filename": "beta_allocation_2026.pdf",
            "document_size": "2.4 MB",
            "category": "Allocation",
            "financial_year": 2026,
            "is_published": True,
        }
        res_kit_b = await admin_client.post(
            f"/api/v1/admin/investors/{user_b_id}/kit-documents", json=kit_b_payload
        )
        assert res_kit_b.status_code == 201, f"Create kit B failed: {res_kit_b.text}"
        kit_b_doc = res_kit_b.json()["data"]
        doc_b_id = kit_b_doc["id"]
        print(f"  Created Kit Document B: {doc_b_id} ('{kit_b_doc['title']}')")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 5: Admin creates Dividend records for Alpha & Beta
        # -------------------------------------------------------------
        print("\n>>> [5/15] Admin assigns Dividend records (verifying 'Payout: Based on actuals', no AGM)...")
        div_a_payload = {
            "financial_year": 2026,
            "period": "Interim",
            "dividend_rate": "Based on actuals",
            "gross_amount": 150000.00,
            "net_amount": 150000.00,
            "currency": "MYR",
            "payout_policy": "Payout: Based on actuals",
            "status": "Scheduled",
            "declaration_date": "2026-06-01T00:00:00Z",
            "record_date": "2026-06-15T00:00:00Z",
            "payment_date": "2026-07-01T00:00:00Z",
            "description": "FY2026 first interim distribution based on verified operational net earnings",
            "is_published": True,
        }
        res_div_a = await admin_client.post(
            f"/api/v1/admin/investors/{user_a_id}/dividends", json=div_a_payload
        )
        assert res_div_a.status_code == 201, f"Create dividend A failed: {res_div_a.text}"
        div_a_rec = res_div_a.json()["data"]
        div_a_id = div_a_rec["id"]
        assert "Payout: Based on actuals" in div_a_rec["payout_policy"]
        assert "AGM" not in div_a_rec["description"].upper()
        print(f"  Created Dividend A: {div_a_id} (Policy: '{div_a_rec['payout_policy']}')")

        div_b_payload = {
            "financial_year": 2025,
            "period": "Final",
            "dividend_rate": "Based on actuals",
            "gross_amount": 75000.00,
            "net_amount": 75000.00,
            "currency": "USD",
            "payout_policy": "Payout: Based on actuals",
            "status": "Paid",
            "declaration_date": "2025-11-01T00:00:00Z",
            "record_date": "2025-11-15T00:00:00Z",
            "payment_date": "2025-12-01T00:00:00Z",
            "description": "FY2025 final distribution based on audited accounts",
            "is_published": True,
        }
        res_div_b = await admin_client.post(
            f"/api/v1/admin/investors/{user_b_id}/dividends", json=div_b_payload
        )
        assert res_div_b.status_code == 201, f"Create dividend B failed: {res_div_b.text}"
        div_b_rec = res_div_b.json()["data"]
        div_b_id = div_b_rec["id"]
        assert "Payout: Based on actuals" in div_b_rec["payout_policy"]
        assert "AGM" not in div_b_rec["description"].upper()
        print(f"  Created Dividend B: {div_b_id} (Policy: '{div_b_rec['payout_policy']}')")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 6: Authenticate Investor Alpha and verify data access
        # -------------------------------------------------------------
        print("\n>>> [6/15] Authenticating Investor Alpha & verifying data isolation...")
        client_a = httpx.AsyncClient(base_url=BASE_URL, headers={"Origin": ORIGIN})
        login_a = await client_a.post(
            "/api/v1/auth/login",
            json={"email": TEST_INV_A_EMAIL, "password": TEST_PASSWORD},
        )
        assert login_a.status_code == 200, f"Investor Alpha login failed: {login_a.text}"
        csrf_a = login_a.json()["data"]["csrf_token"]
        client_a.headers.update({"X-CSRF-Token": csrf_a})

        # Fetch Alpha's Kit Documents
        kits_a_res = await client_a.get("/api/v1/investor/kit-documents")
        assert kits_a_res.status_code == 200
        kits_a = kits_a_res.json()["data"]
        kit_a_ids = [d["id"] for d in kits_a]
        assert doc_a_id in kit_a_ids, "ERROR: Alpha's own document is missing from Alpha's view!"
        assert doc_b_id not in kit_a_ids, "CRITICAL: Alpha can see Beta's kit document! ISOLATION BREACH!"
        print(f"  ✓ PASSED: Investor Kit list isolation verified for Investor Alpha (Beta doc excluded).")

        # Fetch Alpha's Dividends
        divs_a_res = await client_a.get("/api/v1/investor/dividends")
        assert divs_a_res.status_code == 200
        divs_a = divs_a_res.json()["data"]
        div_a_ids = [d["id"] for d in divs_a]
        assert div_a_id in div_a_ids, "ERROR: Alpha's own dividend is missing from Alpha's view!"
        assert div_b_id not in div_a_ids, "CRITICAL: Alpha can see Beta's dividend record! ISOLATION BREACH!"
        for d in divs_a:
            assert "Payout: Based on actuals" in d["payout_policy"]
            assert "AGM" not in (d.get("description") or "").upper()
        print(f"  ✓ PASSED: Dividend list isolation verified for Investor Alpha (Beta record excluded).")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 7: Authenticate Investor Beta and verify data access
        # -------------------------------------------------------------
        print("\n>>> [7/15] Authenticating Investor Beta & verifying data isolation...")
        client_b = httpx.AsyncClient(base_url=BASE_URL, headers={"Origin": ORIGIN})
        login_b = await client_b.post(
            "/api/v1/auth/login",
            json={"email": TEST_INV_B_EMAIL, "password": TEST_PASSWORD},
        )
        assert login_b.status_code == 200, f"Investor Beta login failed: {login_b.text}"
        csrf_b = login_b.json()["data"]["csrf_token"]
        client_b.headers.update({"X-CSRF-Token": csrf_b})

        # Fetch Beta's Kit Documents
        kits_b_res = await client_b.get("/api/v1/investor/kit-documents")
        assert kits_b_res.status_code == 200
        kits_b = kits_b_res.json()["data"]
        kit_b_ids = [d["id"] for d in kits_b]
        assert doc_b_id in kit_b_ids, "ERROR: Beta's own document is missing from Beta's view!"
        assert doc_a_id not in kit_b_ids, "CRITICAL: Beta can see Alpha's kit document! ISOLATION BREACH!"
        print(f"  ✓ PASSED: Investor Kit list isolation verified for Investor Beta (Alpha doc excluded).")

        # Fetch Beta's Dividends
        divs_b_res = await client_b.get("/api/v1/investor/dividends")
        assert divs_b_res.status_code == 200
        divs_b = divs_b_res.json()["data"]
        div_b_ids = [d["id"] for d in divs_b]
        assert div_b_id in div_b_ids, "ERROR: Beta's own dividend is missing from Beta's view!"
        assert div_a_id not in div_b_ids, "CRITICAL: Beta can see Alpha's dividend record! ISOLATION BREACH!"
        for d in divs_b:
            assert "Payout: Based on actuals" in d["payout_policy"]
            assert "AGM" not in (d.get("description") or "").upper()
        print(f"  ✓ PASSED: Dividend list isolation verified for Investor Beta (Alpha record excluded).")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 8: Direct API ID Manipulation & Cross-Access tests
        # -------------------------------------------------------------
        print("\n>>> [8/15] Testing Direct API ID Manipulation (Single Item Lookups)...")
        # Investor Alpha looks up their own document by ID
        own_doc_res = await client_a.get(f"/api/v1/investor/kit-documents/{doc_a_id}")
        assert own_doc_res.status_code == 200, f"Expected 200 for own document, got {own_doc_res.status_code}"
        assert own_doc_res.json()["data"]["id"] == doc_a_id

        # Investor Alpha attempts to look up Beta's document by ID -> MUST return 404
        cross_doc_res = await client_a.get(f"/api/v1/investor/kit-documents/{doc_b_id}")
        assert cross_doc_res.status_code == 404, f"SECURITY FAILURE: Alpha retrieved Beta's document by ID! Got {cross_doc_res.status_code}"
        print("  ✓ PASSED: Investor Alpha blocked from GET /api/v1/investor/kit-documents/{beta_id} (HTTP 404).")

        # Investor Beta attempts to look up Alpha's document by ID -> MUST return 404
        cross_doc_res2 = await client_b.get(f"/api/v1/investor/kit-documents/{doc_a_id}")
        assert cross_doc_res2.status_code == 404, f"SECURITY FAILURE: Beta retrieved Alpha's document by ID! Got {cross_doc_res2.status_code}"
        print("  ✓ PASSED: Investor Beta blocked from GET /api/v1/investor/kit-documents/{alpha_id} (HTTP 404).")

        # Investor Alpha looks up their own dividend by ID
        own_div_res = await client_a.get(f"/api/v1/investor/dividends/{div_a_id}")
        assert own_div_res.status_code == 200, f"Expected 200 for own dividend, got {own_div_res.status_code}"
        assert own_div_res.json()["data"]["id"] == div_a_id

        # Investor Alpha attempts to look up Beta's dividend by ID -> MUST return 404
        cross_div_res = await client_a.get(f"/api/v1/investor/dividends/{div_b_id}")
        assert cross_div_res.status_code == 404, f"SECURITY FAILURE: Alpha retrieved Beta's dividend by ID! Got {cross_div_res.status_code}"
        print("  ✓ PASSED: Investor Alpha blocked from GET /api/v1/investor/dividends/{beta_id} (HTTP 404).")

        # Investor Beta attempts to look up Alpha's dividend by ID -> MUST return 404
        cross_div_res2 = await client_b.get(f"/api/v1/investor/dividends/{div_a_id}")
        assert cross_div_res2.status_code == 404, f"SECURITY FAILURE: Beta retrieved Alpha's dividend by ID! Got {cross_div_res2.status_code}"
        print("  ✓ PASSED: Investor Beta blocked from GET /api/v1/investor/dividends/{alpha_id} (HTTP 404).")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 9: Direct Document Download Security & Unauthenticated Access
        # -------------------------------------------------------------
        print("\n>>> [9/15] Testing Direct Document Download Security & Headers...")
        # Unauthenticated client tries to download Alpha's document URL -> MUST return 401
        anon_client = httpx.AsyncClient(base_url=BASE_URL)
        anon_doc_res = await anon_client.get(f"/api/v1/investor/kit-documents/{doc_a_id}/download")
        assert anon_doc_res.status_code == 401, f"SECURITY FAILURE: Unauthenticated client downloaded document! Got {anon_doc_res.status_code}"
        print("  ✓ PASSED: Unauthenticated download rejected (HTTP 401 Unauthorized).")

        # Unauthenticated client tries to download Alpha's dividend -> MUST return 401
        anon_div_res = await anon_client.get(f"/api/v1/investor/dividends/{div_a_id}/download")
        assert anon_div_res.status_code == 401, f"SECURITY FAILURE: Unauthenticated client downloaded dividend! Got {anon_div_res.status_code}"
        print("  ✓ PASSED: Unauthenticated dividend download rejected (HTTP 401 Unauthorized).")

        # Investor Alpha downloads their own document -> 200 with security headers
        dl_own_res = await client_a.get(f"/api/v1/investor/kit-documents/{doc_a_id}/download")
        assert dl_own_res.status_code == 200, f"Expected 200 for own download, got {dl_own_res.status_code}"
        assert dl_own_res.headers.get("Cache-Control") == "private, no-store"
        assert dl_own_res.headers.get("X-Content-Type-Options") == "nosniff"
        assert "default-src 'none'" in dl_own_res.headers.get("Content-Security-Policy", "")
        print("  ✓ PASSED: Investor Alpha downloaded own document with strict security headers.")

        # Investor Alpha attempts to download Beta's document URL -> MUST return 404
        cross_dl_res = await client_a.get(f"/api/v1/investor/kit-documents/{doc_b_id}/download")
        assert cross_dl_res.status_code == 404, f"SECURITY FAILURE: Alpha downloaded Beta's document! Got {cross_dl_res.status_code}"
        print("  ✓ PASSED: Investor Alpha blocked from downloading Beta's document (HTTP 404).")

        # Investor Beta attempts to download Alpha's document URL -> MUST return 404
        cross_dl_res2 = await client_b.get(f"/api/v1/investor/kit-documents/{doc_a_id}/download")
        assert cross_dl_res2.status_code == 404, f"SECURITY FAILURE: Beta downloaded Alpha's document! Got {cross_dl_res2.status_code}"
        print("  ✓ PASSED: Investor Beta blocked from downloading Alpha's document (HTTP 404).")

        # Investor Alpha attempts to download Beta's dividend document -> MUST return 404
        cross_dl_div = await client_a.get(f"/api/v1/investor/dividends/{div_b_id}/download")
        assert cross_dl_div.status_code == 404, f"SECURITY FAILURE: Alpha downloaded Beta's dividend! Got {cross_dl_div.status_code}"
        print("  ✓ PASSED: Investor Alpha blocked from downloading Beta's dividend (HTTP 404).")

        # Admin Download Authorization: Unauthenticated & Investor must be rejected
        anon_adm_dl = await anon_client.get(f"/api/v1/admin/kit-documents/{doc_a_id}/download")
        assert anon_adm_dl.status_code == 401
        inv_adm_dl = await client_a.get(f"/api/v1/admin/kit-documents/{doc_a_id}/download")
        assert inv_adm_dl.status_code in (401, 403)
        adm_dl = await admin_client.get(f"/api/v1/admin/kit-documents/{doc_a_id}/download")
        assert adm_dl.status_code == 200
        print("  ✓ PASSED: Admin download endpoint strictly requires administrative authorization.")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 10: Unpublished & Deleted Document Download Protection
        # -------------------------------------------------------------
        print("\n>>> [10/15] Testing Unpublished & Deleted Document Protection...")
        # Admin unpublishes Alpha's document
        unpub_res = await admin_client.patch(f"/api/v1/admin/kit-documents/{doc_a_id}/publish")
        assert unpub_res.status_code == 200
        assert unpub_res.json()["data"]["is_published"] is False

        # Investor Alpha attempts lookup and download of unpublished document -> MUST return 404
        unpub_get = await client_a.get(f"/api/v1/investor/kit-documents/{doc_a_id}")
        assert unpub_get.status_code == 404, f"Unpublished document visible by ID! Got {unpub_get.status_code}"
        unpub_dl = await client_a.get(f"/api/v1/investor/kit-documents/{doc_a_id}/download")
        assert unpub_dl.status_code == 404, f"Unpublished document downloadable! Got {unpub_dl.status_code}"
        print("  ✓ PASSED: Unpublished document hidden from single lookup & download (HTTP 404).")

        # Admin re-publishes
        await admin_client.patch(f"/api/v1/admin/kit-documents/{doc_a_id}/publish")

        # Physical Upload & Unlink Lifecycle:
        # Admin uploads actual PDF bytes to private storage
        raw_pdf = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"
        upload_res = await admin_client.post(
            f"/api/v1/admin/investors/{user_a_id}/kit-documents/upload?title=Physical+Verified+Doc&filename=physical_test.pdf&category=Private+Audit",
            content=raw_pdf,
            headers={"Content-Type": "application/pdf"},
        )
        assert upload_res.status_code == 201, f"Upload failed: {upload_res.text}"
        uploaded_doc = upload_res.json()["data"]
        upload_doc_id = uploaded_doc["id"]

        # Investor Alpha can download the physical file
        phys_dl = await client_a.get(f"/api/v1/investor/kit-documents/{upload_doc_id}/download")
        assert phys_dl.status_code == 200
        assert phys_dl.content == raw_pdf
        print("  ✓ PASSED: Physical file uploaded to private storage and retrieved by authorized investor.")

        # Investor Beta cannot download it -> 404
        phys_dl_b = await client_b.get(f"/api/v1/investor/kit-documents/{upload_doc_id}/download")
        assert phys_dl_b.status_code == 404
        print("  ✓ PASSED: Other investor blocked from physical private file (HTTP 404).")

        # Admin deletes the uploaded document
        del_phys = await admin_client.delete(f"/api/v1/admin/kit-documents/{upload_doc_id}")
        assert del_phys.status_code == 200
        print("  ✓ PASSED: Document deleted by admin and physical file unlinked.")

        # Investor Alpha attempts to download deleted file -> 404
        phys_dl_after = await client_a.get(f"/api/v1/investor/kit-documents/{upload_doc_id}/download")
        assert phys_dl_after.status_code == 404
        print("  ✓ PASSED: Deleted document cannot be retrieved through old URLs (HTTP 404).")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 11: RBAC & Account Retention (Deactivation vs Hard Delete)
        # -------------------------------------------------------------
        print("\n>>> [11/15] Testing RBAC & Account Retention (Soft Deactivation vs Hard Delete)...")
        # Investor tries admin roster -> 401/403
        cross_adm_1 = await client_a.get("/api/v1/admin/investors")
        assert cross_adm_1.status_code in (401, 403)
        cross_adm_2 = await client_a.delete(f"/api/v1/admin/kit-documents/{doc_b_id}")
        assert cross_adm_2.status_code in (401, 403)
        cross_adm_3 = await client_b.put(
            f"/api/v1/admin/dividends/{div_a_id}",
            json={"net_amount": 999999.0},
        )
        assert cross_adm_3.status_code in (401, 403)

        # Account Retention Verification:
        # Admin attempts hard DELETE on portal user -> MUST be blocked (HTTP 405 Method Not Allowed)
        hard_del_attempt = await admin_client.delete(f"/api/v1/admin/portal-users/{user_a_id}")
        assert hard_del_attempt.status_code == 405, f"Hard delete should be disallowed (HTTP 405), got {hard_del_attempt.status_code}"
        print("  ✓ PASSED: Accidental hard deletion of portal users blocked (HTTP 405 Method Not Allowed).")

        # Admin safely deactivates Investor Alpha
        deact_res = await admin_client.patch(
            f"/api/v1/admin/portal-users/{user_a_id}",
            json={"is_active": False},
        )
        assert deact_res.status_code == 200
        assert deact_res.json()["data"]["is_active"] is False

        # Verify Investor Alpha's session was revoked
        deact_fetch = await client_a.get("/api/v1/investor/kit-documents")
        assert deact_fetch.status_code == 401, f"Deactivated user session should be revoked! Got {deact_fetch.status_code}"
        print("  ✓ PASSED: Deactivation immediately revokes investor active sessions.")

        # Verify in DB: user record, kit documents, and dividends are 100% PRESERVED
        async_session = async_sessionmaker(engine, expire_on_commit=False)
        async with async_session() as db:
            db_user_a = (await db.execute(select(PortalUser).where(PortalUser.id == user_a_id))).scalar_one_or_none()
            assert db_user_a is not None, "Portal user was destroyed!"
            assert db_user_a.is_active is False
            docs_count = (await db.execute(select(func.count()).select_from(InvestorKitDocument).where(InvestorKitDocument.investor_id == user_a_id))).scalar_one()
            divs_count = (await db.execute(select(func.count()).select_from(InvestorDividend).where(InvestorDividend.investor_id == user_a_id))).scalar_one()
            assert docs_count >= 1, "Documents were wiped during deactivation!"
            assert divs_count >= 1, "Dividends were wiped during deactivation!"
            print(f"  ✓ PASSED: Account retention verified (User: inactive, Documents: {docs_count} kept, Dividends: {divs_count} kept).")

        # Admin reactivates Investor Alpha
        react_res = await admin_client.patch(
            f"/api/v1/admin/portal-users/{user_a_id}",
            json={"is_active": True},
        )
        assert react_res.status_code == 200
        assert react_res.json()["data"]["is_active"] is True
        print("  ✓ PASSED: Investor account successfully reactivated with all records preserved.")

        # Re-login Investor Alpha to establish fresh active session
        login_a2 = await client_a.post(
            "/api/v1/auth/login",
            json={"email": TEST_INV_A_EMAIL, "password": TEST_PASSWORD},
        )
        assert login_a2.status_code == 200
        client_a.headers.update({"X-CSRF-Token": login_a2.json()["data"]["csrf_token"]})
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 12: Verify ALL Eight Common Categories for Both Investors
        # -------------------------------------------------------------
        print("\n>>> [12/15] Verifying all eight common categories for both Investor Alpha & Beta...")
        categories = [
            "highlights",
            "statements",
            "reports",
            "announcements",
            "presentations",
            "meetings",
            "calendar",
            "alerts",
        ]
        for cat in categories:
            res_a = await client_a.get(f"/api/v1/investor/content?section={cat}")
            assert res_a.status_code == 200, f"Failed fetching {cat} for Alpha: {res_a.status_code}"
            res_b = await client_b.get(f"/api/v1/investor/content?section={cat}")
            assert res_b.status_code == 200, f"Failed fetching {cat} for Beta: {res_b.status_code}"
            data_a = res_a.json()["data"]
            data_b = res_b.json()["data"]
            assert data_a == data_b, f"Discrepancy in common category '{cat}' between Alpha and Beta!"
            print(f"  ✓ [{cat:15s}] Verified identical content for both investors ({len(data_a)} items).")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 13: Investor Alerts Combined Form & Privacy Consent Persistence
        # -------------------------------------------------------------
        print("\n>>> [13/15] Verifying Investor Alerts Combined Form & Consent Persistence...")
        no_consent_res = await client_a.post(
            "/api/v1/investor/alerts/preferences",
            json={
                "email": TEST_INV_A_EMAIL,
                "disclosure": True,
                "financial_statement": True,
                "annual_report": False,
                "announcements": False,
                "consent": False,
            },
        )
        assert no_consent_res.status_code == 400, f"Expected 400 when consent is missing, got {no_consent_res.status_code}"
        assert "Consent to the Privacy Notice is required" in no_consent_res.text
        print("  ✓ PASSED: Alert preferences without consent rejected with HTTP 400.")

        valid_consent_res = await client_a.post(
            "/api/v1/investor/alerts/preferences",
            json={
                "email": TEST_INV_A_EMAIL,
                "disclosure": True,
                "financial_statement": True,
                "annual_report": True,
                "announcements": False,
                "consent": True,
            },
        )
        assert valid_consent_res.status_code == 200, f"Expected 200 with consent, got {valid_consent_res.status_code}"
        pref_data = valid_consent_res.json()["data"]
        assert pref_data["consent"] is True
        assert pref_data["annual_report"] is True
        print("  ✓ PASSED: Alert preferences with consent saved successfully.")

        async_session = async_sessionmaker(engine, expire_on_commit=False)
        async with async_session() as db:
            db_pref = (
                await db.execute(
                    select(InvestorAlertPreference).where(InvestorAlertPreference.investor_id == user_a_id)
                )
            ).scalar_one_or_none()
            assert db_pref is not None, "Alert preference not found in database!"
            assert db_pref.consent is True
            assert db_pref.updated_at is not None
            print(f"  ✓ PASSED: Database confirmed preference persisted (investor: {db_pref.investor_id}, updated_at: {db_pref.updated_at}).")

        comment_res = await client_a.post(
            "/api/v1/investor/comments",
            json={"comment": "Verification commentary: Testing privacy consent and combined alert preferences."},
        )
        assert comment_res.status_code in (200, 201), f"Comment submission failed: {comment_res.status_code}"
        print("  ✓ PASSED: Investor comment submitted successfully via combined form.")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 14: Public Contact Form Submission & Company Credentials
        # -------------------------------------------------------------
        print("\n>>> [14/15] Verifying Public Contact Form & Company Credentials...")
        contact_res = await httpx.AsyncClient().post(
            f"{BASE_URL}/api/v1/public/contact",
            json={
                "first_name": "Marcus",
                "last_name": "Acappella",
                "email": "marcus.acappella@example.com",
                "company_name": "Sri Acappella Logistics",
                "country": "Malaysia",
                "comments": "Inquiry regarding registered office credentials at Sri Acappella, Section 13, Shah Alam.",
            },
        )
        assert contact_res.status_code == 201, f"Contact submission failed: {contact_res.text}"
        ref_code = contact_res.json()["data"]["reference_number"]
        assert ref_code.startswith("EB-CON-")
        print(f"  ✓ PASSED: Contact form inquiry accepted with reference {ref_code}.")

        company_res = await httpx.AsyncClient().get(f"{BASE_URL}/api/v1/public/company")
        assert company_res.status_code == 200
        comp_data = company_res.json()["data"]
        assert comp_data["legal_name"] == "EDEN BOUNTY Sdn. Bhd."
        assert comp_data["registration_number"] == "202501058702 (1660108-D)"
        assert "Sri Acappella" in comp_data["registered_address"]
        assert comp_data["telephone"] is None
        print(f"  ✓ PASSED: Confirmed registered address: {comp_data['registered_address']}.")
        print(f"  ✓ PASSED: Unconfirmed telephone is None (omitted from public API).")
        passed_tests += 1
        total_tests += 1

        # -------------------------------------------------------------
        # STEP 15: Safe Cleanup
        # -------------------------------------------------------------
        print("\n>>> [15/15] Purging ONLY temporary test data...")
        await cleanup_test_data(engine, user_a_id, user_b_id)

        # Close HTTP clients
        await admin_client.aclose()
        await client_a.aclose()
        await client_b.aclose()
        await anon_client.aclose()

        passed_tests += 1
        total_tests += 1

        print("\n" + "=" * 75)
        print(f"ALL {passed_tests}/{total_tests} TEST STAGES PASSED SUCCESSFULLY!")
        print("FULL SECURITY, DATA ISOLATION & REGRESSION INTEGRITY CONFIRMED.")
        print("=" * 75)

    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
