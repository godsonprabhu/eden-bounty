"""Tests for Stage 1 Security Remediation: Private Dividend & Kit Document Storage.

Verifies:
1. Unauthenticated upload rejection (HTTP 401).
2. Unauthorized role rejection (HTTP 401/403 for Customer and Investor).
3. Missing or invalid CSRF token rejection (HTTP 403).
4. Valid dividend document upload (storage_key, filename, size, URL).
5. Dividend upload does not duplicate records (1 record remains 1 record).
6. Safe dividend document replacement (old file removed only after commit).
7. Dividend document detachment (file removed, financial metadata preserved).
8. Kit document replacement (old file removed, metadata preserved).
9. Cross-investor isolation: Investor A cannot download Investor B's dividend or kit documents (HTTP 404).
10. Invalid PDF rejection (HTML/text -> 415, active JS -> 422, zero files left in storage).
11. Oversized PDF rejection (HTTP 413, zero files left in storage).
12. Scanner failure handling (fails closed with HTTP 503 when ClamAV is offline).
13. Database failure during replacement preserves the old file and deletes the new file.
14. Dividend download bug fix verification (no NameError, returns valid FileResponse).
"""

from decimal import Decimal
from pathlib import Path
import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import hash_password
from app.db.seeds import seed_divisions, seed_roles
from app.models.account_security import PortalAuthToken
from app.models.admin import AdminSession, AdminUser, AdminUserRole
from app.models.audit import AuditLog
from app.models.portal import (
    InvestorDividend,
    InvestorKitDocument,
    InvestorDocument,
    PortalSession,
    PortalUser,
)
from app.models.division import Division
from app.services.storage import resolve_storage_path

PASSWORD = "TestPassword123!"
ORIGIN = {"Origin": "https://edenbounty.org"}
ADMIN_COOKIE = settings.SESSION_COOKIE_NAME
INVESTOR_COOKIE = settings.INVESTOR_SESSION_COOKIE_NAME
CUSTOMER_COOKIE = settings.CUSTOMER_SESSION_COOKIE_NAME

PDF_VALID = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"
PDF_REPLACEMENT = b"%PDF-1.4\n1 0 obj\n<< /Title (Replacement Document) >>\nendobj\ntrailer\n<<>>\n%%EOF\n"
PDF_WITH_JS = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\nendobj\ntrailer\n<<>>\n%%EOF\n"

_WIPE_TABLES = [
    AuditLog,
    InvestorDividend,
    InvestorKitDocument,
    InvestorDocument,
    PortalAuthToken,
    PortalSession,
    PortalUser,
    AdminSession,
    AdminUserRole,
    AdminUser,
]


class Session:
    def __init__(self, cookie_name: str, token: str, csrf: str):
        self.cookies = {cookie_name: token}
        self.headers = {**ORIGIN, "X-CSRF-Token": csrf}
        self.token = token


async def _wipe(db: AsyncSession) -> None:
    for model in _WIPE_TABLES:
        await db.execute(delete(model))
    await db.commit()


async def make_admin(db: AsyncSession, email: str, role: str = "SUPER_ADMIN") -> AdminUser:
    user = AdminUser(email=email, password_hash=hash_password(PASSWORD), first_name="Test", last_name="Admin")
    db.add(user)
    await db.flush()
    db.add(AdminUserRole(admin_user_id=user.id, role_id=role, assigned_by=user.id))
    await db.commit()
    return user


async def login_admin(client: AsyncClient, email: str) -> Session:
    res = await client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}, headers=ORIGIN)
    assert res.status_code == 200, res.text
    return Session(ADMIN_COOKIE, res.cookies[ADMIN_COOKIE], res.json()["data"]["csrf_token"])


async def admin_session(db: AsyncSession, client: AsyncClient, role: str = "SUPER_ADMIN") -> Session:
    email = f"{role.lower()}-{uuid.uuid4().hex[:6]}@edenbounty.org"
    await make_admin(db, email, role)
    return await login_admin(client, email)


async def accept_link(client: AsyncClient, link: str, password: str = PASSWORD):
    token = link.split("#token=", 1)[1]
    return await client.post(
        "/api/v1/auth/password/reset", json={"token": token, "new_password": password}, headers=ORIGIN
    )


async def create_account(client: AsyncClient, admin: Session, role: str, email: str) -> dict:
    if "@" in email:
        prefix, domain = email.split("@", 1)
        email = f"{prefix}-{uuid.uuid4().hex[:8]}@{domain}"
    body = {"role": role, "email": email, "full_name": f"User {email}"}
    res = await client.post("/api/v1/admin/portal-users", json=body, cookies=admin.cookies, headers=admin.headers)
    assert res.status_code == 201, res.text
    data = res.json()["data"]
    done = await accept_link(client, data["invitation"]["link"])
    assert done.status_code == 200, done.text
    data["email"] = email
    return data


async def login_investor(client: AsyncClient, email: str) -> Session:
    res = await client.post("/api/v1/investor/login", json={"email": email, "password": PASSWORD}, headers=ORIGIN)
    assert res.status_code == 200, res.text
    return Session(INVESTOR_COOKIE, res.cookies[INVESTOR_COOKIE], res.json()["data"]["csrf_token"])


async def login_customer(client: AsyncClient, email: str) -> Session:
    res = await client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}, headers=ORIGIN)
    assert res.status_code == 200, res.text
    return Session(CUSTOMER_COOKIE, res.cookies[CUSTOMER_COOKIE], res.json()["data"]["csrf_token"])


@pytest.fixture(autouse=True)
async def setup_test_env(db_session: AsyncSession, async_client: AsyncClient, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "PRIVATE_STORAGE_DIR", str(tmp_path / "private"))

    # Reset client cookies around requests to ensure strict test isolation
    original_request = async_client.request

    async def stateless_request(*args, **kwargs):
        async_client.cookies.clear()
        try:
            return await original_request(*args, **kwargs)
        finally:
            async_client.cookies.clear()

    monkeypatch.setattr(async_client, "request", stateless_request)

    await _wipe(db_session)
    await seed_roles(db_session)
    await seed_divisions(db_session)
    yield
    await _wipe(db_session)


# ==============================================================================
# 1. Unauthenticated & Unauthorized Rejection Tests
# ==============================================================================

async def test_unauthenticated_and_unauthorized_upload_rejected(db_session, async_client):
    admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    inv = await create_account(async_client, admin, "INVESTOR", "inv_unauth@example.com")
    cust = await create_account(async_client, admin, "CUSTOMER", "cust_unauth@example.com")
    s_inv = await login_investor(async_client, inv["email"])
    s_cust = await login_customer(async_client, cust["email"])

    # Create a dividend
    div_res = await async_client.post(
        f"/api/v1/admin/investors/{inv['id']}/dividends",
        json={"financial_year": 2026, "period": "Interim", "dividend_rate": "0.25 MYR"},
        cookies=admin.cookies,
        headers=admin.headers,
    )
    assert div_res.status_code == 201
    div_id = div_res.json()["data"]["id"]

    url_div_upload = f"/api/v1/admin/dividends/{div_id}/upload?filename=statement.pdf"
    url_div_detach = f"/api/v1/admin/dividends/{div_id}/document"

    # 1. Completely unauthenticated (no cookies)
    assert (await async_client.post(url_div_upload, content=PDF_VALID, headers=ORIGIN)).status_code == 401
    assert (await async_client.delete(url_div_detach, headers=ORIGIN)).status_code == 401

    # 2. Authenticated as Investor -> 401/403
    assert (await async_client.post(url_div_upload, content=PDF_VALID, cookies=s_inv.cookies, headers=s_inv.headers)).status_code in (401, 403)
    assert (await async_client.delete(url_div_detach, cookies=s_inv.cookies, headers=s_inv.headers)).status_code in (401, 403)

    # 3. Authenticated as Customer -> 401/403
    assert (await async_client.post(url_div_upload, content=PDF_VALID, cookies=s_cust.cookies, headers=s_cust.headers)).status_code in (401, 403)
    assert (await async_client.delete(url_div_detach, cookies=s_cust.cookies, headers=s_cust.headers)).status_code in (401, 403)

    # 4. Operations Admin (has ADMIN_WRITE) is allowed
    ops_admin = await admin_session(db_session, async_client, "OPERATIONS_ADMIN")
    ops_upload = await async_client.post(
        url_div_upload,
        content=PDF_VALID,
        cookies=ops_admin.cookies,
        headers={**ops_admin.headers, "Content-Type": "application/pdf"},
    )
    assert ops_upload.status_code == 200


async def test_csrf_protection_on_uploads(db_session, async_client):
    admin = await admin_session(db_session, async_client)
    inv = await create_account(async_client, admin, "INVESTOR", "inv_csrf@example.com")
    div_res = await async_client.post(
        f"/api/v1/admin/investors/{inv['id']}/dividends",
        json={"financial_year": 2026, "period": "Interim"},
        cookies=admin.cookies,
        headers=admin.headers,
    )
    div_id = div_res.json()["data"]["id"]
    url = f"/api/v1/admin/dividends/{div_id}/upload?filename=statement.pdf"

    # Missing X-CSRF-Token
    no_csrf = await async_client.post(url, content=PDF_VALID, cookies=admin.cookies, headers=ORIGIN)
    assert no_csrf.status_code == 403

    # Invalid X-CSRF-Token
    bad_csrf = await async_client.post(
        url,
        content=PDF_VALID,
        cookies=admin.cookies,
        headers={**ORIGIN, "X-CSRF-Token": "bogus_token_value_123"},
    )
    assert bad_csrf.status_code == 403


# ==============================================================================
# 2. Dividend Document Upload, Replacement & Detachment
# ==============================================================================

async def test_dividend_upload_replacement_and_detachment(db_session, async_client, tmp_path):
    admin = await admin_session(db_session, async_client)
    inv = await create_account(async_client, admin, "INVESTOR", "inv_div@example.com")
    s_inv = await login_investor(async_client, inv["email"])

    # 1. Create a dividend record without a document (JSON endpoint)
    div_payload = {
        "financial_year": 2026,
        "period": "Interim",
        "dividend_rate": "0.25 MYR per share",
        "gross_amount": "5000.00",
        "net_amount": "5000.00",
        "currency": "MYR",
        "payout_policy": "Payout: Based on actuals",
        "status": "Announced",
        "description": "Interim 2026 dividend distribution",
        "is_published": True,
    }
    create_res = await async_client.post(
        f"/api/v1/admin/investors/{inv['id']}/dividends",
        json=div_payload,
        cookies=admin.cookies,
        headers=admin.headers,
    )
    assert create_res.status_code == 201
    div_data = create_res.json()["data"]
    div_id = div_data["id"]
    assert div_data["document_url"] is None

    # Verify exactly 1 record exists for this investor in DB
    cnt = (await db_session.execute(select(func.count()).select_from(InvestorDividend).where(InvestorDividend.investor_id == inv["id"]))).scalar_one()
    assert cnt == 1

    # 2. Upload and attach a document to the dividend record
    upload_res = await async_client.post(
        f"/api/v1/admin/dividends/{div_id}/upload?filename=Interim-Notice.pdf",
        content=PDF_VALID,
        cookies=admin.cookies,
        headers={**admin.headers, "Content-Type": "application/pdf"},
    )
    assert upload_res.status_code == 200
    uploaded_data = upload_res.json()["data"]
    assert uploaded_data["document_filename"] == "Interim-Notice.pdf"
    assert uploaded_data["document_url"] == f"/api/v1/investor/dividends/{div_id}/download"
    assert uploaded_data["dividend_rate"] == "0.25 MYR per share"  # Financial metadata preserved!

    # Verify no duplicate dividend record was created
    cnt_after = (await db_session.execute(select(func.count()).select_from(InvestorDividend).where(InvestorDividend.investor_id == inv["id"]))).scalar_one()
    assert cnt_after == 1

    # Verify file exists on private disk with mode 0600
    priv_dir = tmp_path / "private"
    files = list(priv_dir.glob("*.bin"))
    assert len(files) == 1
    file_1 = files[0]
    assert file_1.read_bytes() == PDF_VALID
    assert oct(file_1.stat().st_mode & 0o777) == "0o600"

    # Verify Investor can download the uploaded dividend document (test bug fix in portal.py line 664)
    dl_res = await async_client.get(
        f"/api/v1/investor/dividends/{div_id}/download",
        cookies=s_inv.cookies,
        headers=s_inv.headers,
    )
    assert dl_res.status_code == 200
    assert dl_res.content == PDF_VALID
    assert "attachment" in dl_res.headers["content-disposition"]
    assert dl_res.headers["cache-control"] == "private, no-store"

    # 3. Replace the document with a new PDF
    replace_res = await async_client.post(
        f"/api/v1/admin/dividends/{div_id}/upload?filename=Revised-Notice.pdf",
        content=PDF_REPLACEMENT,
        cookies=admin.cookies,
        headers={**admin.headers, "Content-Type": "application/pdf"},
    )
    assert replace_res.status_code == 200
    rep_data = replace_res.json()["data"]
    assert rep_data["document_filename"] == "Revised-Notice.pdf"

    # Verify old file was deleted from disk and new file was stored
    files_after_rep = list(priv_dir.glob("*.bin"))
    assert len(files_after_rep) == 1
    assert files_after_rep[0].name != file_1.name
    assert files_after_rep[0].read_bytes() == PDF_REPLACEMENT

    # 4. Detach document from dividend
    detach_res = await async_client.delete(
        f"/api/v1/admin/dividends/{div_id}/document",
        cookies=admin.cookies,
        headers=admin.headers,
    )
    assert detach_res.status_code == 200
    detached_data = detach_res.json()["data"]
    assert detached_data["document_url"] is None
    assert detached_data["document_filename"] is None
    assert detached_data["financial_year"] == 2026  # Financial metadata still preserved!

    # Verify file was deleted from disk
    assert len(list(priv_dir.glob("*.bin"))) == 0

    # Verify 1 record still in DB for this investor
    assert (await db_session.execute(select(func.count()).select_from(InvestorDividend).where(InvestorDividend.investor_id == inv["id"]))).scalar_one() == 1


# ==============================================================================
# 3. Investor Kit Document Replacement
# ==============================================================================

async def test_kit_document_replacement(db_session, async_client, tmp_path):
    admin = await admin_session(db_session, async_client)
    inv = await create_account(async_client, admin, "INVESTOR", "inv_kit@example.com")
    s_inv = await login_investor(async_client, inv["email"])

    # 1. Create initial kit document via upload endpoint
    init_res = await async_client.post(
        f"/api/v1/admin/investors/{inv['id']}/kit-documents/upload?title=Investor+Pack+2026&filename=pack_v1.pdf&category=Investor+Pack&financial_year=2026",
        content=PDF_VALID,
        cookies=admin.cookies,
        headers={**admin.headers, "Content-Type": "application/pdf"},
    )
    assert init_res.status_code == 201
    doc_id = init_res.json()["data"]["id"]

    priv_dir = tmp_path / "private"
    files_1 = list(priv_dir.glob("*.bin"))
    assert len(files_1) == 1
    file_old = files_1[0]
    assert file_old.read_bytes() == PDF_VALID

    # 2. Replace kit document file
    rep_res = await async_client.post(
        f"/api/v1/admin/kit-documents/{doc_id}/upload?filename=pack_v2_final.pdf",
        content=PDF_REPLACEMENT,
        cookies=admin.cookies,
        headers={**admin.headers, "Content-Type": "application/pdf"},
    )
    assert rep_res.status_code == 200
    rep_data = rep_res.json()["data"]
    assert rep_data["document_filename"] == "pack_v2_final.pdf"
    assert rep_data["title"] == "Investor Pack 2026"  # Title and metadata preserved!
    assert rep_data["financial_year"] == 2026

    # Verify old file deleted, new file on disk
    files_2 = list(priv_dir.glob("*.bin"))
    assert len(files_2) == 1
    assert files_2[0].name != file_old.name
    assert files_2[0].read_bytes() == PDF_REPLACEMENT

    # Verify investor downloads the replaced version
    dl_res = await async_client.get(
        f"/api/v1/investor/kit-documents/{doc_id}/download",
        cookies=s_inv.cookies,
        headers=s_inv.headers,
    )
    assert dl_res.status_code == 200
    assert dl_res.content == PDF_REPLACEMENT

    # Verify audit log captures previous and new filenames accurately
    audit_stmt = (
        select(AuditLog)
        .where(
            AuditLog.entity_table == "investor_kit_documents",
            AuditLog.entity_id == uuid.UUID(doc_id),
            AuditLog.action == "INVESTOR_KIT_DOCUMENT_REPLACED",
        )
    )
    audit = (await db_session.execute(audit_stmt)).scalar_one()
    assert audit.old_state["filename"] == "pack_v1.pdf"
    assert audit.new_state["filename"] == "pack_v2_final.pdf"
    assert audit.old_state["storage_key"] == file_old.name
    assert audit.new_state["storage_key"] == files_2[0].name


# ==============================================================================
# 4. Cross-Investor Isolation (ID Manipulation Prevention)
# ==============================================================================

async def test_cross_investor_download_isolation(db_session, async_client):
    admin = await admin_session(db_session, async_client)
    inv_a = await create_account(async_client, admin, "INVESTOR", "alpha@example.com")
    inv_b = await create_account(async_client, admin, "INVESTOR", "beta@example.com")
    s_a = await login_investor(async_client, inv_a["email"])
    s_b = await login_investor(async_client, inv_b["email"])

    # Create dividend & kit doc for Investor A
    div_a_res = await async_client.post(
        f"/api/v1/admin/investors/{inv_a['id']}/dividends",
        json={"financial_year": 2026, "period": "Interim"},
        cookies=admin.cookies,
        headers=admin.headers,
    )
    div_a_id = div_a_res.json()["data"]["id"]
    await async_client.post(
        f"/api/v1/admin/dividends/{div_a_id}/upload?filename=div_a.pdf",
        content=PDF_VALID,
        cookies=admin.cookies,
        headers={**admin.headers, "Content-Type": "application/pdf"},
    )

    kit_a_res = await async_client.post(
        f"/api/v1/admin/investors/{inv_a['id']}/kit-documents/upload?title=Kit+A&filename=kit_a.pdf",
        content=PDF_VALID,
        cookies=admin.cookies,
        headers={**admin.headers, "Content-Type": "application/pdf"},
    )
    kit_a_id = kit_a_res.json()["data"]["id"]

    # Investor A downloads successfully
    assert (await async_client.get(f"/api/v1/investor/dividends/{div_a_id}/download", cookies=s_a.cookies, headers=s_a.headers)).status_code == 200
    assert (await async_client.get(f"/api/v1/investor/kit-documents/{kit_a_id}/download", cookies=s_a.cookies, headers=s_a.headers)).status_code == 200

    # Investor B attempts to download Investor A's dividend -> 404
    assert (await async_client.get(f"/api/v1/investor/dividends/{div_a_id}/download", cookies=s_b.cookies, headers=s_b.headers)).status_code == 404

    # Investor B attempts to download Investor A's kit document -> 404
    assert (await async_client.get(f"/api/v1/investor/kit-documents/{kit_a_id}/download", cookies=s_b.cookies, headers=s_b.headers)).status_code == 404


# ==============================================================================
# 5. Invalid & Oversized PDF Rejection
# ==============================================================================

async def test_invalid_and_oversized_pdf_rejection(db_session, async_client, tmp_path, monkeypatch):
    admin = await admin_session(db_session, async_client)
    inv = await create_account(async_client, admin, "INVESTOR", "inv_val@example.com")
    div_res = await async_client.post(
        f"/api/v1/admin/investors/{inv['id']}/dividends",
        json={"financial_year": 2026, "period": "Interim"},
        cookies=admin.cookies,
        headers=admin.headers,
    )
    div_id = div_res.json()["data"]["id"]
    url = f"/api/v1/admin/dividends/{div_id}/upload?filename=test.pdf"

    priv_dir = tmp_path / "private"

    # 1. Non-PDF bytes -> 415
    res_non_pdf = await async_client.post(url, content=b"<html>Hello world</html>", cookies=admin.cookies, headers={**admin.headers, "Content-Type": "application/pdf"})
    assert res_non_pdf.status_code == 415
    assert len(list(priv_dir.glob("*.bin"))) == 0

    # 2. PDF with active JS -> 422
    res_js = await async_client.post(url, content=PDF_WITH_JS, cookies=admin.cookies, headers={**admin.headers, "Content-Type": "application/pdf"})
    assert res_js.status_code == 422
    assert len(list(priv_dir.glob("*.bin"))) == 0

    # 3. Oversized PDF -> 413
    monkeypatch.setattr(settings, "MAX_DOCUMENT_BYTES", 64)
    res_over = await async_client.post(url, content=PDF_VALID + b"0" * 200, cookies=admin.cookies, headers={**admin.headers, "Content-Type": "application/pdf"})
    assert res_over.status_code == 413
    assert len(list(priv_dir.glob("*.bin"))) == 0


# ==============================================================================
# 6. Scanner Failure Handling
# ==============================================================================

async def test_scanner_failure_fails_closed(db_session, async_client, tmp_path, monkeypatch):
    admin = await admin_session(db_session, async_client)
    inv = await create_account(async_client, admin, "INVESTOR", "inv_scan@example.com")
    div_res = await async_client.post(
        f"/api/v1/admin/investors/{inv['id']}/dividends",
        json={"financial_year": 2026, "period": "Interim"},
        cookies=admin.cookies,
        headers=admin.headers,
    )
    div_id = div_res.json()["data"]["id"]
    url = f"/api/v1/admin/dividends/{div_id}/upload?filename=test.pdf"

    # Configure scanner mode to clamav, pointing to non-existent port
    monkeypatch.setattr(settings, "DOCUMENT_SCAN_MODE", "clamav")
    monkeypatch.setattr(settings, "CLAMAV_HOST", "127.0.0.1")
    monkeypatch.setattr(settings, "CLAMAV_PORT", 1)  # nothing listening
    monkeypatch.setattr(settings, "CLAMAV_TIMEOUT_SECONDS", 1.0)

    res = await async_client.post(url, content=PDF_VALID, cookies=admin.cookies, headers={**admin.headers, "Content-Type": "application/pdf"})
    assert res.status_code == 503
    assert "Document scanning is unavailable" in res.text

    # Verify no file was left in storage
    priv_dir = tmp_path / "private"
    assert len(list(priv_dir.glob("*.bin"))) == 0


# ==============================================================================
# 7. Safe Replacement: Database Failure Rollback & Cleanup
# ==============================================================================

async def test_db_failure_during_replacement_preserves_old_file(db_session, async_client, tmp_path, monkeypatch):
    admin = await admin_session(db_session, async_client)
    inv = await create_account(async_client, admin, "INVESTOR", "inv_rollback@example.com")

    # Create dividend and upload initial file
    div_res = await async_client.post(
        f"/api/v1/admin/investors/{inv['id']}/dividends",
        json={"financial_year": 2026, "period": "Interim"},
        cookies=admin.cookies,
        headers=admin.headers,
    )
    div_id = div_res.json()["data"]["id"]

    await async_client.post(
        f"/api/v1/admin/dividends/{div_id}/upload?filename=original.pdf",
        content=PDF_VALID,
        cookies=admin.cookies,
        headers={**admin.headers, "Content-Type": "application/pdf"},
    )

    priv_dir = tmp_path / "private"
    files = list(priv_dir.glob("*.bin"))
    assert len(files) == 1
    original_file = files[0]
    assert original_file.read_bytes() == PDF_VALID

    # Monkeypatch db_session.commit to allow session auth commit but fail during endpoint commit
    original_commit = AsyncSession.commit
    commit_calls = 0

    async def selective_commit(self):
        nonlocal commit_calls
        commit_calls += 1
        if commit_calls >= 1:
            raise RuntimeError("Simulated Database Commit Failure")
        return await original_commit(self)

    monkeypatch.setattr(AsyncSession, "commit", selective_commit)

    try:
        # Attempt replacement - commit will fail inside the handler, triggering rollback and cleanup
        with pytest.raises(RuntimeError, match="Simulated Database Commit Failure"):
            await async_client.post(
                f"/api/v1/admin/dividends/{div_id}/upload?filename=replacement_should_fail.pdf",
                content=PDF_REPLACEMENT,
                cookies=admin.cookies,
                headers={**admin.headers, "Content-Type": "application/pdf"},
            )
    finally:
        # Restore commit so subsequent operations and teardown work normally
        monkeypatch.setattr(AsyncSession, "commit", original_commit)

    # CRITICAL VERIFICATION:
    # 1. The original file is PRESERVED on disk!
    # 2. The temporary replacement file was CLEANED UP!
    # 3. Exactly 1 file remains on disk, which is the original file.
    files_after = list(priv_dir.glob("*.bin"))
    assert len(files_after) == 1
    assert files_after[0].name == original_file.name
    assert files_after[0].read_bytes() == PDF_VALID

    # 4. In the database, the record still references original file
    rec = (await db_session.execute(select(InvestorDividend).where(InvestorDividend.id == div_id))).scalar_one()
    assert rec.document_filename == "original.pdf"


# ==============================================================================
# 8. Detachment Safety: Commit Ordering and Rollback Integrity
# ==============================================================================

async def test_dividend_detachment_commits_before_deleting_file(db_session, async_client, tmp_path, monkeypatch):
    admin = await admin_session(db_session, async_client)
    inv = await create_account(async_client, admin, "INVESTOR", "inv_detach_order@example.com")

    div_res = await async_client.post(
        f"/api/v1/admin/investors/{inv['id']}/dividends",
        json={"financial_year": 2026, "period": "Interim"},
        cookies=admin.cookies,
        headers=admin.headers,
    )
    div_id = div_res.json()["data"]["id"]

    await async_client.post(
        f"/api/v1/admin/dividends/{div_id}/upload?filename=statement.pdf",
        content=PDF_VALID,
        cookies=admin.cookies,
        headers={**admin.headers, "Content-Type": "application/pdf"},
    )

    priv_dir = tmp_path / "private"
    files = list(priv_dir.glob("*.bin"))
    assert len(files) == 1
    storage_file = files[0]

    # Track sequence of commit and file deletion
    sequence = []
    original_commit = AsyncSession.commit
    import app.api.v1.endpoints.admin_cms as admin_cms_mod
    original_remove = admin_cms_mod.remove_stored_file

    async def tracking_commit(self):
        sequence.append("commit")
        return await original_commit(self)

    def tracking_remove(key):
        sequence.append(f"remove:{key}")
        return original_remove(key)

    monkeypatch.setattr(AsyncSession, "commit", tracking_commit)
    monkeypatch.setattr(admin_cms_mod, "remove_stored_file", tracking_remove)

    detach_res = await async_client.delete(
        f"/api/v1/admin/dividends/{div_id}/document",
        cookies=admin.cookies,
        headers=admin.headers,
    )
    assert detach_res.status_code == 200

    # Ensure commit occurred strictly before file removal
    assert sequence[-2:] == ["commit", f"remove:{storage_file.name}"]
    assert sequence.index("commit") < sequence.index(f"remove:{storage_file.name}")
    assert len(list(priv_dir.glob("*.bin"))) == 0


async def test_dividend_detachment_db_failure_preserves_old_file(db_session, async_client, tmp_path, monkeypatch):
    admin = await admin_session(db_session, async_client)
    inv = await create_account(async_client, admin, "INVESTOR", "inv_detach_db_fail@example.com")

    div_res = await async_client.post(
        f"/api/v1/admin/investors/{inv['id']}/dividends",
        json={"financial_year": 2026, "period": "Interim"},
        cookies=admin.cookies,
        headers=admin.headers,
    )
    div_id = div_res.json()["data"]["id"]

    await async_client.post(
        f"/api/v1/admin/dividends/{div_id}/upload?filename=statement.pdf",
        content=PDF_VALID,
        cookies=admin.cookies,
        headers={**admin.headers, "Content-Type": "application/pdf"},
    )

    priv_dir = tmp_path / "private"
    files = list(priv_dir.glob("*.bin"))
    assert len(files) == 1
    original_file = files[0]

    # Monkeypatch commit to fail during detachment
    original_commit = AsyncSession.commit
    commit_calls = 0

    async def selective_commit(self):
        nonlocal commit_calls
        commit_calls += 1
        if commit_calls >= 1:
            raise RuntimeError("Simulated Database Commit Failure During Detach")
        return await original_commit(self)

    monkeypatch.setattr(AsyncSession, "commit", selective_commit)

    try:
        with pytest.raises(RuntimeError, match="Simulated Database Commit Failure During Detach"):
            await async_client.delete(
                f"/api/v1/admin/dividends/{div_id}/document",
                cookies=admin.cookies,
                headers=admin.headers,
            )
    finally:
        monkeypatch.setattr(AsyncSession, "commit", original_commit)

    # 1. File must be PRESERVED on disk!
    files_after = list(priv_dir.glob("*.bin"))
    assert len(files_after) == 1
    assert files_after[0].name == original_file.name

    # 2. Database fields must be ROLLED BACK!
    rec = (await db_session.execute(select(InvestorDividend).where(InvestorDividend.id == div_id))).scalar_one()
    assert rec.storage_key == original_file.name
    assert rec.document_filename == "statement.pdf"
    assert rec.document_url is not None


async def test_dividend_detachment_audit_failure_preserves_old_file(db_session, async_client, tmp_path, monkeypatch):
    admin = await admin_session(db_session, async_client)
    inv = await create_account(async_client, admin, "INVESTOR", "inv_detach_audit_fail@example.com")

    div_res = await async_client.post(
        f"/api/v1/admin/investors/{inv['id']}/dividends",
        json={"financial_year": 2026, "period": "Interim"},
        cookies=admin.cookies,
        headers=admin.headers,
    )
    div_id = div_res.json()["data"]["id"]

    await async_client.post(
        f"/api/v1/admin/dividends/{div_id}/upload?filename=statement.pdf",
        content=PDF_VALID,
        cookies=admin.cookies,
        headers={**admin.headers, "Content-Type": "application/pdf"},
    )

    priv_dir = tmp_path / "private"
    files = list(priv_dir.glob("*.bin"))
    assert len(files) == 1
    original_file = files[0]

    # Monkeypatch record_audit_log to fail during detachment
    import app.api.v1.endpoints.admin_cms as admin_cms_mod

    async def broken_audit_log(*args, **kwargs):
        raise RuntimeError("Simulated Audit Logging Failure During Detach")

    monkeypatch.setattr(admin_cms_mod, "record_audit_log", broken_audit_log)

    with pytest.raises(RuntimeError, match="Simulated Audit Logging Failure During Detach"):
        await async_client.delete(
            f"/api/v1/admin/dividends/{div_id}/document",
            cookies=admin.cookies,
            headers=admin.headers,
        )

    # 1. File must be PRESERVED on disk!
    files_after = list(priv_dir.glob("*.bin"))
    assert len(files_after) == 1
    assert files_after[0].name == original_file.name

    # 2. Database fields must be ROLLED BACK!
    rec = (await db_session.execute(select(InvestorDividend).where(InvestorDividend.id == div_id))).scalar_one()
    assert rec.storage_key == original_file.name
    assert rec.document_filename == "statement.pdf"
    assert rec.document_url is not None

