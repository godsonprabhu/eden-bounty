"""Tests for Sub-stage 2B: Backend Services & Secure Storage Separation.

Verifies:
1. Public media upload success, sanitization, metadata removal, and unique filenames.
2. SVG rejection (HTTP 415).
3. Decompression bomb rejection (HTTP 400).
4. Dimension limit enforcement (width/height > 4096 -> HTTP 400).
5. Corrupt / truncated image rejection (HTTP 400).
6. Media upload RBAC (Operations Admin -> HTTP 403, missing CSRF -> HTTP 403).
7. Director photo initial upload, two-phase replacement, and commit-before-unlink.
8. Director photo rollback on flush, audit, and commit failures.
9. Director photo post-commit cleanup failure tolerance (logs error, HTTP 200).
10. Director photo detachment (deletion) with commit-before-unlink.
11. Director photo detachment rollback on flush, audit, and commit failures.
12. Director photo detachment post-commit cleanup failure tolerance.
13. Director photo download security (nosniff, private, no-store, accurate MIME, sanitized disposition).
14. Director photo download 404 on missing record or missing file.
15. Operations Admin access to private director photo and company PDF downloads.
16. Company profile PDF upload and JSONB persistence (preserves unrelated media entries).
17. Company profile PDF replacement (commits before unlinking old file).
18. Company profile PDF rollback on flush, audit, and commit failures.
19. Company profile PDF detachment (clears keys, commits before unlinking old file, preserves other keys).
20. Company profile PDF detachment rollback on flush, audit, and commit failures.
21. Company profile PDF post-commit cleanup failure tolerance.
22. Company profile PDF download security (nosniff, private, no-store, application/pdf).
23. Ambiguous database commit outcome handling (reconciliation).
24. Public serializer data minimization (no internal keys, photo_url=None for public).
"""

import io
import logging
import uuid
from pathlib import Path
from unittest.mock import patch

import pytest
from app.core.config import settings
from app.core.security import hash_password
from app.models.admin import AdminSession, AdminUser, AdminUserRole
from app.models.audit import AuditLog
from app.models.cms import CompanySetting, Director, InvestorContent
from app.models.portal import PortalSession, PortalUser
from app.services.storage import (
    ScannerUnavailable,
    get_public_media_dir,
    reconcile_new_file_on_commit_failure,
    remove_public_media,
    remove_stored_file,
    resolve_storage_path,
    storage_root,
    store_private_pdf,
    store_public_pdf,
)
from httpx import AsyncClient
from PIL import Image
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

PASSWORD = "TestPassword123!"
ORIGIN = {"Origin": "https://edenbounty.org"}
ADMIN_COOKIE = settings.SESSION_COOKIE_NAME
INVESTOR_COOKIE = settings.INVESTOR_SESSION_COOKIE_NAME

PDF_VALID = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"
PDF_REPLACEMENT = b"%PDF-1.4\n1 0 obj\n<< /Title (Company Profile 2026) >>\nendobj\ntrailer\n<<>>\n%%EOF\n"
PDF_WITH_JS = b"%PDF-1.4\n1 0 obj\n<< /JavaScript (app.alert(1)) >>\nendobj\ntrailer\n<<>>\n%%EOF\n"
SVG_PAYLOAD = b'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><script>alert(1)</script></svg>'
CORRUPT_IMAGE = b"\x89PNG\r\n\x1a\n" + b"CORRUPTED_RAW_BYTES_NOT_VALID_PNG"


def _make_test_image(fmt: str, size: tuple[int, int] = (100, 100), color: str = "blue") -> bytes:
    buf = io.BytesIO()
    fmt_u = fmt.upper()
    if fmt_u in ("PNG", "WEBP"):
        mode = "RGBA"
        img = Image.new(mode, size, color=color)
    elif fmt_u == "GIF":
        img = Image.new("RGB", size, color=color).convert("P")
    else:
        mode = "RGB"
        img = Image.new(mode, size, color=color)
    img.save(buf, format=fmt)
    return buf.getvalue()


PNG_VALID = _make_test_image("PNG", (120, 120), "blue")
JPEG_VALID = _make_test_image("JPEG", (120, 120), "red")
WEBP_VALID = _make_test_image("WEBP", (120, 120), "green")
PNG_TOO_WIDE = _make_test_image("PNG", (4097, 10), "white")
PNG_TOO_TALL = _make_test_image("PNG", (10, 4097), "white")

# Highly compressed 1-color decompression bomb (> 16_777_216 pixels)
buf_bomb = io.BytesIO()
Image.new("L", (4096, 4097), color=0).save(buf_bomb, format="PNG")
PNG_DECOMPRESSION_BOMB = buf_bomb.getvalue()

REAL_ASYNC_COMMIT = AsyncSession.commit


def _make_failing_commit():
    """Allows auth session update commit to pass, then fails the route handler commit."""
    count = 0

    async def _failing(self, *args, **kwargs):
        nonlocal count
        count += 1
        if count >= 1:
            raise RuntimeError("Commit connection failure")
        return await REAL_ASYNC_COMMIT(self, *args, **kwargs)

    return _failing


class Session:
    def __init__(self, cookie_name: str, token: str, csrf: str):
        self.cookies = {cookie_name: token}
        self.headers = {**ORIGIN, "X-CSRF-Token": csrf}
        self.token = token


@pytest.fixture(scope="session", autouse=True)
async def ensure_test_db_schema(test_engine):
    """Ensures test database directors and investor_content tables have required columns."""
    async with test_engine.begin() as conn:
        await conn.execute(text("ALTER TABLE directors ADD COLUMN IF NOT EXISTS photo_storage_key VARCHAR(255)"))
        await conn.execute(text("ALTER TABLE investor_content ADD COLUMN IF NOT EXISTS storage_key VARCHAR(255)"))
        await conn.execute(text("ALTER TABLE investor_content ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT true"))
        await conn.execute(text("ALTER TABLE investor_content ADD COLUMN IF NOT EXISTS migration_status VARCHAR(50) NOT NULL DEFAULT 'NO_ATTACHMENT'"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS ix_investor_content_is_private ON investor_content (is_private)"))


@pytest.fixture(autouse=True)
async def setup_test_env(db_session: AsyncSession, async_client: AsyncClient, tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "PRIVATE_STORAGE_DIR", str(tmp_path / "private"))
    monkeypatch.setenv("MEDIA_UPLOAD_DIR", str(tmp_path / "media"))
    monkeypatch.setattr(settings, "DOCUMENT_SCAN_MODE", "off")

    original_request = async_client.request

    async def stateless_request(*args, **kwargs):
        async_client.cookies.clear()
        try:
            return await original_request(*args, **kwargs)
        finally:
            async_client.cookies.clear()

    monkeypatch.setattr(async_client, "request", stateless_request)


async def _wipe(db: AsyncSession) -> None:
    for model in [AuditLog, Director, CompanySetting, InvestorContent, PortalSession, PortalUser, AdminSession, AdminUserRole, AdminUser]:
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


async def investor_session(db: AsyncSession, client: AsyncClient, admin: Session) -> Session:
    email = f"investor-{uuid.uuid4().hex[:8]}@example.com"
    account = await create_account(client, admin, "INVESTOR", email)
    return await login_investor(client, account["email"])


async def create_test_director(db: AsyncSession, name: str = "Tan Sri Razali") -> Director:
    director = Director(
        full_name=name,
        designation="Managing Director",
        category="Board of Directors",
        bio="Experienced commercial director.",
        display_order=1,
        is_active=True,
    )
    db.add(director)
    await db.commit()
    await db.refresh(director)
    return director


# ==============================================================================
# Category 1: Public Media & Image Security
# ==============================================================================

@pytest.mark.asyncio
async def test_public_media_upload_success_and_sanitization(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    res = await async_client.post(
        "/api/v1/admin/media/upload?filename=logo.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["url"].startswith("/uploads/")
    assert data["url"].endswith(".png")
    assert data["content_type"] == "image/png"

    # Verify physical file existence in public media directory
    filename = data["url"].replace("/uploads/", "")
    public_file = get_public_media_dir() / filename
    assert public_file.is_file()
    assert public_file.stat().st_size == data["size_bytes"]
    public_file.unlink(missing_ok=True)


@pytest.mark.asyncio
async def test_public_media_upload_svg_rejection(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    res = await async_client.post(
        "/api/v1/admin/media/upload?filename=exploit.svg",
        content=SVG_PAYLOAD,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 415, res.text
    assert "SVG format is not permitted" in res.json()["detail"]


@pytest.mark.asyncio
async def test_public_media_upload_decompression_bomb_rejection(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    res = await async_client.post(
        "/api/v1/admin/media/upload?filename=bomb.png",
        content=PNG_DECOMPRESSION_BOMB,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 400, res.text
    assert "decompression bomb detected" in res.json()["detail"] or "exceed limits" in res.json()["detail"]


@pytest.mark.asyncio
async def test_public_media_upload_dimension_limits(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    res_wide = await async_client.post(
        "/api/v1/admin/media/upload?filename=wide.png",
        content=PNG_TOO_WIDE,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res_wide.status_code == 400, res_wide.text
    assert "exceed limits" in res_wide.json()["detail"]

    res_tall = await async_client.post(
        "/api/v1/admin/media/upload?filename=tall.png",
        content=PNG_TOO_TALL,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res_tall.status_code == 400, res_tall.text
    assert "exceed limits" in res_tall.json()["detail"]


@pytest.mark.asyncio
async def test_public_media_upload_corrupt_image(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    res = await async_client.post(
        "/api/v1/admin/media/upload?filename=corrupt.png",
        content=CORRUPT_IMAGE,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 400, res.text
    assert "Malformed or invalid image data" in res.json()["detail"]


@pytest.mark.asyncio
async def test_public_media_upload_rbac_and_csrf(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    ops_admin = await admin_session(db_session, async_client, "OPERATIONS_ADMIN")
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    # Operations Admin forbidden (SUPER_WRITE requires SUPER_ADMIN)
    res_ops = await async_client.post(
        "/api/v1/admin/media/upload?filename=test.png",
        content=PNG_VALID,
        cookies=ops_admin.cookies,
        headers=ops_admin.headers,
    )
    assert res_ops.status_code == 403, res_ops.text

    # Super Admin with missing CSRF
    res_no_csrf = await async_client.post(
        "/api/v1/admin/media/upload?filename=test.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=ORIGIN,
    )
    assert res_no_csrf.status_code == 403, res_no_csrf.text


# ==============================================================================
# Category 2: Director Photograph Security & Transactions
# ==============================================================================

@pytest.mark.asyncio
async def test_director_photo_upload_and_replacement(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    director = await create_test_director(db_session, "Director A")

    # Initial Upload
    res = await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=headshot.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200, res.text
    await db_session.refresh(director)
    first_key = director.photo_storage_key
    assert first_key is not None
    assert resolve_storage_path(first_key).is_file()

    # Replacement
    res_replace = await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=new_headshot.jpg",
        content=JPEG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res_replace.status_code == 200, res_replace.text
    await db_session.refresh(director)
    second_key = director.photo_storage_key
    assert second_key != first_key
    assert resolve_storage_path(second_key).is_file()

    # Old file removed post-commit
    assert not resolve_storage_path(first_key).exists()
    remove_stored_file(second_key)


@pytest.mark.asyncio
async def test_director_photo_upload_flush_failure_rollback(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    director = await create_test_director(db_session, "Director Flush Test")

    # Upload initial photo
    res = await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=headshot.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200
    await db_session.refresh(director)
    old_key = director.photo_storage_key

    # Simulate flush failure during replacement
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.flush", side_effect=RuntimeError("Simulated DB flush error")),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            f"/api/v1/admin/directors/{director.id}/photo?filename=headshot2.png",
            content=PNG_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    await db_session.refresh(director)
    assert director.photo_storage_key == old_key
    assert resolve_storage_path(old_key).is_file()
    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_director_photo_upload_audit_failure_rollback(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    director = await create_test_director(db_session, "Director Audit Test")

    # Upload initial photo
    res = await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=headshot.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200
    await db_session.refresh(director)
    old_key = director.photo_storage_key

    # Simulate audit log failure
    with (
        patch("app.api.v1.endpoints.admin_cms.record_audit_log", side_effect=RuntimeError("Simulated audit log error")),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            f"/api/v1/admin/directors/{director.id}/photo?filename=headshot2.png",
            content=PNG_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    await db_session.refresh(director)
    assert director.photo_storage_key == old_key
    assert resolve_storage_path(old_key).is_file()
    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_director_photo_post_commit_cleanup_failure_tolerance(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    director = await create_test_director(db_session, "Director Cleanup Test")

    # Initial upload
    res = await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=initial.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200
    await db_session.refresh(director)
    first_key = director.photo_storage_key

    # Replacement with mocked OSError on old file deletion
    with patch("app.api.v1.endpoints.admin_cms.remove_stored_file", side_effect=OSError("Disk permission error")):
        res_replace = await async_client.post(
            f"/api/v1/admin/directors/{director.id}/photo?filename=second.png",
            content=PNG_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )
        assert res_replace.status_code == 200, res_replace.text

    await db_session.refresh(director)
    assert director.photo_storage_key != first_key
    remove_stored_file(director.photo_storage_key)
    remove_stored_file(first_key)


@pytest.mark.asyncio
async def test_director_photo_detachment_and_audit_failure(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    director = await create_test_director(db_session, "Director Detach Test")

    # Upload photo
    res = await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=photo.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200
    await db_session.refresh(director)
    old_key = director.photo_storage_key
    assert resolve_storage_path(old_key).is_file()

    # Simulate audit failure during detachment
    with (
        patch("app.api.v1.endpoints.admin_cms.record_audit_log", side_effect=RuntimeError("Audit error")),
        pytest.raises(RuntimeError),
    ):
        await async_client.delete(
            f"/api/v1/admin/directors/{director.id}/photo",
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    # Key and file preserved on audit failure
    await db_session.refresh(director)
    assert director.photo_storage_key == old_key
    assert resolve_storage_path(old_key).is_file()

    # Successful detachment
    res_del = await async_client.delete(
        f"/api/v1/admin/directors/{director.id}/photo",
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res_del.status_code == 200
    await db_session.refresh(director)
    assert director.photo_storage_key is None
    assert director.photo_url is None
    assert not resolve_storage_path(old_key).exists()


@pytest.mark.asyncio
async def test_director_photo_download_security_and_ops_admin(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    ops_admin = await admin_session(db_session, async_client, "OPERATIONS_ADMIN")
    director = await create_test_director(db_session, "Director Download Test")

    # Upload photo
    await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=portrait.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(director)

    # Operations Admin can access private photo
    res = await async_client.get(
        f"/api/v1/admin/directors/{director.id}/photo",
        cookies=ops_admin.cookies,
    )
    assert res.status_code == 200, res.text
    assert res.headers["x-content-type-options"] == "nosniff"
    assert "no-store" in res.headers["cache-control"]
    assert res.headers["content-type"] == "image/png"
    assert 'inline; filename="director_' in res.headers["content-disposition"]

    # Anonymous access rejected
    res_anon = await async_client.get(f"/api/v1/admin/directors/{director.id}/photo")
    assert res_anon.status_code == 401

    remove_stored_file(director.photo_storage_key)


# ==============================================================================
# Category 3: Company Profile PDF Security & Transactions
# ==============================================================================

@pytest.mark.asyncio
async def test_company_profile_pdf_upload_jsonb_persistence(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    # Set initial company settings with a custom media logo_url
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={"logo_url": "/uploads/logo.png"})
    db_session.add(setting)
    await db_session.commit()

    # Upload PDF
    res = await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=Profile_FY2026.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]

    # Verify JSONB persistence: logo_url preserved, profile_pdf metadata added
    await db_session.refresh(setting)
    assert setting.media["logo_url"] == "/uploads/logo.png"
    pdf_key = setting.media["profile_pdf_key"]
    assert pdf_key is not None
    assert resolve_storage_path(pdf_key).is_file()

    # Admin schema response never exposes raw storage key
    assert "profile_pdf_key" not in data["media"]
    assert data["media"]["profile_pdf_filename"] == "Profile_FY2026.pdf"
    assert data["media"]["profile_pdf_url"] == "/api/v1/admin/company/profile-pdf/download"

    remove_stored_file(pdf_key)


@pytest.mark.asyncio
async def test_company_profile_pdf_flush_and_audit_failure(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={})
    db_session.add(setting)
    await db_session.commit()

    # Initial upload
    res = await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=initial.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200
    await db_session.refresh(setting)
    old_key = setting.media["profile_pdf_key"]

    # Simulate flush failure during replacement
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.flush", side_effect=RuntimeError("Flush error")),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            "/api/v1/admin/company/profile-pdf?filename=second.pdf",
            content=PDF_REPLACEMENT,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    await db_session.refresh(setting)
    assert setting.media["profile_pdf_key"] == old_key
    assert resolve_storage_path(old_key).is_file()

    # Simulate audit failure during replacement
    with (
        patch("app.api.v1.endpoints.admin_cms.record_audit_log", side_effect=RuntimeError("Audit error")),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            "/api/v1/admin/company/profile-pdf?filename=third.pdf",
            content=PDF_REPLACEMENT,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    await db_session.refresh(setting)
    assert setting.media["profile_pdf_key"] == old_key
    assert resolve_storage_path(old_key).is_file()

    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_company_profile_pdf_detachment_and_cleanup(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={"logo_url": "/uploads/logo.png"})
    db_session.add(setting)
    await db_session.commit()

    # Upload PDF
    await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=doc.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(setting)
    pdf_key = setting.media["profile_pdf_key"]
    assert resolve_storage_path(pdf_key).is_file()

    # Delete PDF
    res_del = await async_client.delete(
        "/api/v1/admin/company/profile-pdf",
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res_del.status_code == 200, res_del.text
    await db_session.refresh(setting)

    # PDF fields removed, logo_url preserved
    assert "profile_pdf_key" not in setting.media
    assert "profile_pdf_url" not in setting.media
    assert setting.media["logo_url"] == "/uploads/logo.png"
    assert not resolve_storage_path(pdf_key).exists()


@pytest.mark.asyncio
async def test_company_profile_pdf_download_security_and_ops_admin(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    ops_admin = await admin_session(db_session, async_client, "OPERATIONS_ADMIN")
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={})
    db_session.add(setting)
    await db_session.commit()

    # Upload PDF
    await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=corporate_profile_2026.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(setting)

    # Operations Admin can download
    res = await async_client.get(
        "/api/v1/admin/company/profile-pdf/download",
        cookies=ops_admin.cookies,
    )
    assert res.status_code == 200
    assert res.headers["x-content-type-options"] == "nosniff"
    assert "no-store" in res.headers["cache-control"]
    assert res.headers["content-type"] == "application/pdf"
    assert 'attachment; filename="corporate_profile_2026.pdf"' in res.headers["content-disposition"]

    # Anonymous access rejected
    res_anon = await async_client.get("/api/v1/admin/company/profile-pdf/download")
    assert res_anon.status_code == 401

    remove_stored_file(setting.media.get("profile_pdf_key"))


# ==============================================================================
# Category 4: Ambiguous Commit & Serializer Privacy Leakage
# ==============================================================================

@pytest.mark.asyncio
async def test_ambiguous_commit_outcome_reconciliation():
    """Verifies that reconcile_new_file_on_commit_failure deletes the file only when confirmed unreferenced."""
    root = storage_root()
    test_key = f"test_recon_{uuid.uuid4().hex}.bin"
    file_path = root / test_key
    file_path.write_bytes(b"temp test content")
    assert file_path.is_file()

    # Case 1: Callback returns False (confirmed NOT referenced in DB) -> file deleted
    async def _is_not_referenced(_):
        return False

    await reconcile_new_file_on_commit_failure(test_key, _is_not_referenced)
    assert not file_path.exists()

    # Case 2: Callback returns True or None (referenced or uncertain) -> file retained
    file_path.write_bytes(b"retained test content")
    assert file_path.is_file()

    async def _is_referenced(_):
        return True

    await reconcile_new_file_on_commit_failure(test_key, _is_referenced)
    assert file_path.is_file()

    # Uncertain (exception)
    async def _is_uncertain(_):
        raise RuntimeError("DB connection dropped")

    await reconcile_new_file_on_commit_failure(test_key, _is_uncertain)
    assert file_path.is_file()
    file_path.unlink(missing_ok=True)


@pytest.mark.asyncio
async def test_public_serializer_data_minimization(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    # Set up director and company profile with private fields
    director = await create_test_director(db_session, "Director Secret")
    await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=secret.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=secret_profile.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )

    # 1. Public Company Endpoint
    res_comp = await async_client.get("/api/v1/public/company")
    assert res_comp.status_code == 200
    comp_data = res_comp.json()["data"]
    comp_media = comp_data.get("media", {})

    # Strictly assert NO private keys or PDF metadata exposed
    assert "profile_pdf_key" not in comp_media
    assert "profile_pdf_filename" not in comp_media
    assert "profile_pdf_url" not in comp_media
    assert "profile_pdf_size" not in comp_media

    # 2. Public Directors Endpoint
    res_dirs = await async_client.get("/api/v1/public/directors")
    assert res_dirs.status_code == 200
    dirs_data = res_dirs.json()["data"]
    assert len(dirs_data) >= 1
    for d in dirs_data:
        assert "photo_storage_key" not in d
        # Enforce that photo_url is serialized as None for public viewers
        assert d["photo_url"] is None

    # Clean up files
    await db_session.refresh(director)
    remove_stored_file(director.photo_storage_key)
    setting = (await db_session.execute(select(CompanySetting).where(CompanySetting.id == 1))).scalar_one_or_none()
    if setting and setting.media:
        remove_stored_file(setting.media.get("profile_pdf_key"))


@pytest.mark.asyncio
async def test_director_photo_detachment_post_commit_cleanup_failure_tolerance(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    director = await create_test_director(db_session, "Director Cleanup Del Test")

    # Upload photo
    await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=initial.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(director)
    old_key = director.photo_storage_key

    # Detach with mocked OSError on remove_stored_file
    with patch("app.api.v1.endpoints.admin_cms.remove_stored_file", side_effect=OSError("Disk cleanup error")):
        res_del = await async_client.delete(
            f"/api/v1/admin/directors/{director.id}/photo",
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )
        assert res_del.status_code == 200, res_del.text

    await db_session.refresh(director)
    assert director.photo_storage_key is None
    assert director.photo_url is None
    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_company_profile_pdf_detachment_audit_failure_rollback(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={})
    db_session.add(setting)
    await db_session.commit()

    # Upload PDF
    await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=initial.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(setting)
    old_key = setting.media["profile_pdf_key"]
    assert resolve_storage_path(old_key).is_file()

    # Detach with audit failure
    with (
        patch("app.api.v1.endpoints.admin_cms.record_audit_log", side_effect=RuntimeError("Audit failure")),
        pytest.raises(RuntimeError),
    ):
        await async_client.delete(
            "/api/v1/admin/company/profile-pdf",
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    await db_session.refresh(setting)
    assert setting.media["profile_pdf_key"] == old_key
    assert resolve_storage_path(old_key).is_file()
    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_company_profile_pdf_post_commit_cleanup_failure_tolerance(db_session: AsyncSession, async_client: AsyncClient):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={})
    db_session.add(setting)
    await db_session.commit()

    # Upload PDF
    await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=initial.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(setting)
    old_key = setting.media["profile_pdf_key"]

    # Detach with mocked OSError on remove_stored_file
    with patch("app.api.v1.endpoints.admin_cms.remove_stored_file", side_effect=OSError("Disk cleanup error")):
        res_del = await async_client.delete(
            "/api/v1/admin/company/profile-pdf",
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )
        assert res_del.status_code == 200, res_del.text

    await db_session.refresh(setting)
    assert "profile_pdf_key" not in setting.media
    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_clamav_fail_closed_and_malware_detection_on_company_pdf(
    db_session: AsyncSession, async_client: AsyncClient, monkeypatch
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    monkeypatch.setattr(settings, "DOCUMENT_SCAN_MODE", "clamav")

    # Scanner offline -> fail closed with 503
    with patch("app.services.storage.clamav_scan", side_effect=ScannerUnavailable("Connection refused")):
        res_offline = await async_client.post(
            "/api/v1/admin/company/profile-pdf?filename=test.pdf",
            content=PDF_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )
        assert res_offline.status_code == 503
        assert "scanning is unavailable" in res_offline.json()["detail"]

    # Scanner finds virus -> reject with 422
    with patch("app.services.storage.clamav_scan", return_value="Win.Test.EICAR_HDB-1"):
        res_virus = await async_client.post(
            "/api/v1/admin/company/profile-pdf?filename=virus.pdf",
            content=PDF_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )
        assert res_virus.status_code == 422
        assert "rejected by the malware scan" in res_virus.json()["detail"]


# ==============================================================================
# Category 5: Gap Remediation Tests (Audited Verification Gaps)
# ==============================================================================

# Requirement A: Company Profile PDF Replacement
@pytest.mark.asyncio
async def test_company_profile_pdf_successful_replacement_and_old_file_cleanup(
    db_session: AsyncSession, async_client: AsyncClient
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={})
    db_session.add(setting)
    await db_session.commit()

    # Initial upload
    res1 = await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=Profile_V1.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res1.status_code == 200
    await db_session.refresh(setting)
    old_key = setting.media["profile_pdf_key"]
    assert resolve_storage_path(old_key).is_file()

    # Successful replacement
    res2 = await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=Profile_V2.pdf",
        content=PDF_REPLACEMENT,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res2.status_code == 200
    await db_session.refresh(setting)
    new_key = setting.media["profile_pdf_key"]

    # Database reference updated
    assert new_key != old_key
    assert setting.media["profile_pdf_filename"] == "Profile_V2.pdf"

    # Old PDF deleted post-commit; new PDF exists on disk
    assert not resolve_storage_path(old_key).exists()
    assert resolve_storage_path(new_key).is_file()

    # New PDF remains available for download
    res_down = await async_client.get(
        "/api/v1/admin/company/profile-pdf/download",
        cookies=super_admin.cookies,
    )
    assert res_down.status_code == 200
    assert res_down.content == PDF_REPLACEMENT

    remove_stored_file(new_key)


@pytest.mark.asyncio
async def test_company_profile_pdf_replacement_post_commit_cleanup_failure_tolerance(
    db_session: AsyncSession, async_client: AsyncClient, caplog
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={})
    db_session.add(setting)
    await db_session.commit()

    # Initial upload
    res1 = await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=initial.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res1.status_code == 200
    await db_session.refresh(setting)
    old_key = setting.media["profile_pdf_key"]

    # Replacement with mocked OSError on old file deletion
    with caplog.at_level(logging.ERROR):
        with patch("app.api.v1.endpoints.admin_cms.remove_stored_file", side_effect=OSError("Disk cleanup failure")):
            res2 = await async_client.post(
                "/api/v1/admin/company/profile-pdf?filename=replacement.pdf",
                content=PDF_REPLACEMENT,
                cookies=super_admin.cookies,
                headers=super_admin.headers,
            )
            assert res2.status_code == 200

        # Assert cleanup failure was logged
        assert any("cleanup failed" in record.message or "Failed to delete" in record.message for record in caplog.records)

    await db_session.refresh(setting)
    new_key = setting.media["profile_pdf_key"]
    assert new_key != old_key
    assert resolve_storage_path(new_key).is_file()

    remove_stored_file(new_key)
    remove_stored_file(old_key)


# Requirement B: Ambiguous Commit Behavior Through Actual Routes
@pytest.mark.asyncio
async def test_route_director_photo_ambiguous_commit_unreferenced_cleans_new_file(
    db_session: AsyncSession, async_client: AsyncClient
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    director = await create_test_director(db_session, "Director Recon Route Test")

    # Initial upload
    res = await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=initial.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200
    await db_session.refresh(director)
    old_key = director.photo_storage_key
    assert resolve_storage_path(old_key).is_file()

    root = storage_root()
    files_before = set(root.iterdir())

    # Simulate commit failure where DB rolls back and does not reference new key
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            f"/api/v1/admin/directors/{director.id}/photo?filename=second.png",
            content=PNG_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    # Database still references old key
    await db_session.refresh(director)
    assert director.photo_storage_key == old_key
    assert resolve_storage_path(old_key).is_file()

    # New file was cleaned up by reconciliation because DB does not reference it
    files_after = set(root.iterdir())
    assert files_after == files_before

    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_route_director_photo_ambiguous_commit_referenced_or_uncertain_retains_new_file(
    db_session: AsyncSession, async_client: AsyncClient, caplog
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    director = await create_test_director(db_session, "Director Retain Test")

    # Initial upload
    res = await async_client.post(
        f"/api/v1/admin/directors/{director.id}/photo?filename=initial.png",
        content=PNG_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200
    await db_session.refresh(director)
    old_key = director.photo_storage_key
    assert resolve_storage_path(old_key).is_file()

    root = storage_root()
    files_before = set(root.iterdir())

    # Case 1: Fresh session confirms new key IS referenced -> new file retained, old file kept
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        patch("app.api.v1.endpoints.admin_cms._check_director_photo_ref", return_value=True),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            f"/api/v1/admin/directors/{director.id}/photo?filename=ref.png",
            content=PNG_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    files_after_ref = set(root.iterdir())
    new_files_ref = files_after_ref - files_before
    assert len(new_files_ref) == 1
    retained_file_ref = next(iter(new_files_ref))
    assert retained_file_ref.is_file()
    retained_file_ref.unlink()

    # Previous file old_key is still intact
    assert resolve_storage_path(old_key).is_file()

    # Case 2: Fresh session / reconciliation fails or uncertain -> new file retained and uncertainty logged
    with caplog.at_level(logging.WARNING):
        with (
            patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
            patch("app.api.v1.endpoints.admin_cms._check_director_photo_ref", side_effect=RuntimeError("DB query failed")),
            pytest.raises(RuntimeError),
        ):
            await async_client.post(
                f"/api/v1/admin/directors/{director.id}/photo?filename=uncertain.png",
                content=PNG_VALID,
                cookies=super_admin.cookies,
                headers=super_admin.headers,
            )

        assert any("Reconciliation check failed" in record.message or "reconciliation" in record.message.lower() for record in caplog.records)

    files_after_unc = set(root.iterdir())
    new_files_unc = files_after_unc - files_before
    assert len(new_files_unc) == 1
    retained_file_unc = next(iter(new_files_unc))
    assert retained_file_unc.is_file()
    retained_file_unc.unlink()

    assert resolve_storage_path(old_key).is_file()
    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_route_company_pdf_ambiguous_commit_unreferenced_cleans_new_file(
    db_session: AsyncSession, async_client: AsyncClient
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={})
    db_session.add(setting)
    await db_session.commit()

    # Initial upload
    res = await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=initial.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200
    await db_session.refresh(setting)
    old_key = setting.media["profile_pdf_key"]
    assert resolve_storage_path(old_key).is_file()

    root = storage_root()
    files_before = set(root.iterdir())

    # Simulate commit failure where DB rolls back and does not reference new key
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            "/api/v1/admin/company/profile-pdf?filename=second.pdf",
            content=PDF_REPLACEMENT,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    # Database still references old key
    await db_session.refresh(setting)
    assert setting.media["profile_pdf_key"] == old_key
    assert resolve_storage_path(old_key).is_file()

    # New file was cleaned up by reconciliation
    files_after = set(root.iterdir())
    assert files_after == files_before

    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_route_company_pdf_ambiguous_commit_referenced_or_uncertain_retains_new_file(
    db_session: AsyncSession, async_client: AsyncClient, caplog
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={})
    db_session.add(setting)
    await db_session.commit()

    # Initial upload
    res = await async_client.post(
        "/api/v1/admin/company/profile-pdf?filename=initial.pdf",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200
    await db_session.refresh(setting)
    old_key = setting.media["profile_pdf_key"]
    assert resolve_storage_path(old_key).is_file()

    root = storage_root()
    files_before = set(root.iterdir())

    # Case 1: Fresh session confirms new key IS referenced -> new file retained, old file kept
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        patch("app.api.v1.endpoints.admin_cms._check_company_pdf_ref", return_value=True),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            "/api/v1/admin/company/profile-pdf?filename=ref.pdf",
            content=PDF_REPLACEMENT,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    files_after_ref = set(root.iterdir())
    new_files_ref = files_after_ref - files_before
    assert len(new_files_ref) == 1
    retained_file_ref = next(iter(new_files_ref))
    assert retained_file_ref.is_file()
    retained_file_ref.unlink()

    # Previous file old_key is still intact
    assert resolve_storage_path(old_key).is_file()

    # Case 2: Fresh session / reconciliation fails or uncertain -> new file retained and uncertainty logged
    with caplog.at_level(logging.WARNING):
        with (
            patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
            patch("app.api.v1.endpoints.admin_cms._check_company_pdf_ref", side_effect=RuntimeError("DB query failed")),
            pytest.raises(RuntimeError),
        ):
            await async_client.post(
                "/api/v1/admin/company/profile-pdf?filename=uncertain.pdf",
                content=PDF_REPLACEMENT,
                cookies=super_admin.cookies,
                headers=super_admin.headers,
            )

        assert any("Reconciliation check failed" in record.message or "reconciliation" in record.message.lower() for record in caplog.records)

    files_after_unc = set(root.iterdir())
    new_files_unc = files_after_unc - files_before
    assert len(new_files_unc) == 1
    retained_file_unc = next(iter(new_files_unc))
    assert retained_file_unc.is_file()
    retained_file_unc.unlink()

    assert resolve_storage_path(old_key).is_file()
    remove_stored_file(old_key)


# Requirement C: Private Download 404 Behavior
@pytest.mark.asyncio
async def test_private_director_photo_download_404_and_400_behavior(
    db_session: AsyncSession, async_client: AsyncClient
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    # 1. Missing database record
    random_id = uuid.uuid4()
    res1 = await async_client.get(f"/api/v1/admin/directors/{random_id}/photo", cookies=super_admin.cookies)
    assert res1.status_code == 404
    assert res1.json()["detail"] == "Director photo not found."
    assert "private" not in res1.text
    assert "storage" not in res1.text

    # 2. Existing record with no associated storage key
    director = await create_test_director(db_session, "Director No Photo")
    res2 = await async_client.get(f"/api/v1/admin/directors/{director.id}/photo", cookies=super_admin.cookies)
    assert res2.status_code == 404
    assert res2.json()["detail"] == "Director photo not found."

    # 3. Associated storage key whose file is missing from disk
    director.photo_storage_key = "non_existent_photo_12345.png"
    await db_session.commit()
    res3 = await async_client.get(f"/api/v1/admin/directors/{director.id}/photo", cookies=super_admin.cookies)
    assert res3.status_code == 404
    assert res3.json()["detail"] == "Photo file not found on disk."
    assert "non_existent_photo" not in res3.text

    # 4. Invalid or unsafe storage key (path traversal refuses and returns 404 Document not found)
    director.photo_storage_key = "../../etc/passwd"
    await db_session.commit()
    res4 = await async_client.get(f"/api/v1/admin/directors/{director.id}/photo", cookies=super_admin.cookies)
    assert res4.status_code == 404
    assert res4.json()["detail"] == "Document not found"
    assert "/etc/passwd" not in res4.text
    assert "private" not in res4.text


@pytest.mark.asyncio
async def test_private_company_profile_pdf_download_404_and_400_behavior(
    db_session: AsyncSession, async_client: AsyncClient
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    # 1. Missing company setting record (id=1 not in DB)
    res1 = await async_client.get("/api/v1/admin/company/profile-pdf/download", cookies=super_admin.cookies)
    assert res1.status_code == 404
    assert res1.json()["detail"] == "Company profile PDF not found."

    # 2. Existing record with no associated storage key
    setting = CompanySetting(id=1, legal_name="EDEN BOUNTY Sdn. Bhd.", media={})
    db_session.add(setting)
    await db_session.commit()

    res2 = await async_client.get("/api/v1/admin/company/profile-pdf/download", cookies=super_admin.cookies)
    assert res2.status_code == 404
    assert res2.json()["detail"] == "Company profile PDF not found."

    # 3. Associated storage key whose file is missing from disk
    setting.media = {"profile_pdf_key": "missing_profile_doc.pdf"}
    await db_session.commit()

    res3 = await async_client.get("/api/v1/admin/company/profile-pdf/download", cookies=super_admin.cookies)
    assert res3.status_code == 404
    assert res3.json()["detail"] == "PDF file not found on disk."
    assert "missing_profile_doc" not in res3.text

    # 4. Invalid or unsafe storage key (path traversal refuses and returns 404 Document not found)
    setting.media = {"profile_pdf_key": "../../etc/shadow"}
    await db_session.commit()

    res4 = await async_client.get("/api/v1/admin/company/profile-pdf/download", cookies=super_admin.cookies)
    assert res4.status_code == 404
    assert res4.json()["detail"] == "Document not found"
    assert "/etc/shadow" not in res4.text


# Requirement D: Public Media Validation
@pytest.mark.asyncio
async def test_public_media_upload_oversized_payload_413(
    db_session: AsyncSession, async_client: AsyncClient
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    oversized_data = b"0" * (5 * 1024 * 1024 + 1)
    res = await async_client.post(
        "/api/v1/admin/media/upload?filename=huge.png",
        content=oversized_data,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 413
    assert "exceeds maximum allowed size" in res.json()["detail"]


@pytest.mark.asyncio
async def test_public_media_upload_unsupported_bmp_and_gif_415(
    db_session: AsyncSession, async_client: AsyncClient
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    bmp_data = _make_test_image("BMP", (50, 50), "red")
    res_bmp = await async_client.post(
        "/api/v1/admin/media/upload?filename=graphic.bmp",
        content=bmp_data,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res_bmp.status_code == 415
    assert "Unsupported image format 'BMP'" in res_bmp.json()["detail"]

    gif_data = _make_test_image("GIF", (50, 50), "green")
    res_gif = await async_client.post(
        "/api/v1/admin/media/upload?filename=animation.gif",
        content=gif_data,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res_gif.status_code == 415
    assert "Unsupported image format 'GIF'" in res_gif.json()["detail"]


@pytest.mark.asyncio
async def test_public_media_upload_collision_retry_and_exhaustion(
    db_session: AsyncSession, async_client: AsyncClient
):
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    media_dir = get_public_media_dir()

    # Setup an existing file with known content
    collision_name = "collision_test_target.png"
    existing_path = media_dir / collision_name
    original_bytes = b"ORIGINAL_EXISTING_MEDIA_CONTENT"
    existing_path.write_bytes(original_bytes)

    # 1. Retry test: First token matches existing file, second token is unique
    token_sequence = ["collision_test_target", "unique_retry_target"]

    with patch("secrets.token_hex", side_effect=token_sequence):
        res = await async_client.post(
            "/api/v1/admin/media/upload?filename=logo.png",
            content=PNG_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )
        assert res.status_code == 200, res.text
        assert res.json()["data"]["url"] == "/uploads/unique_retry_target.png"

    # Verify existing file was NOT overwritten
    assert existing_path.read_bytes() == original_bytes

    # Clean up retry target
    (media_dir / "unique_retry_target.png").unlink(missing_ok=True)

    # 2. Exhaustion test: All 10 attempts collide with existing file
    with patch("secrets.token_hex", return_value="collision_test_target"):
        res_exhaust = await async_client.post(
            "/api/v1/admin/media/upload?filename=logo.png",
            content=PNG_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )
        assert res_exhaust.status_code == 500
        assert "Failed to generate a unique filename" in res_exhaust.json()["detail"]

    # Verify existing file is still untouched
    assert existing_path.read_bytes() == original_bytes
    existing_path.unlink(missing_ok=True)


# ==============================================================================
# Sub-stage 2D-A: Investor Content Visibility & Document Storage Remediation
# ==============================================================================

@pytest.mark.asyncio
async def test_migration_0022_investor_content_columns_and_backfill(
    db_session: AsyncSession,
):
    """Verifies Alembic migration 0022 columns, defaults, and index on investor_content."""
    res = await db_session.execute(
        text(
            """
            SELECT column_name, data_type, column_default, is_nullable
            FROM information_schema.columns
            WHERE table_name = 'investor_content'
              AND column_name IN ('storage_key', 'is_private', 'migration_status')
            ORDER BY column_name;
            """
        )
    )
    cols = {row[0]: {"type": row[1], "default": row[2], "nullable": row[3]} for row in res.fetchall()}
    assert "storage_key" in cols
    assert cols["storage_key"]["nullable"] == "YES"
    assert "is_private" in cols
    assert cols["is_private"]["nullable"] == "NO"
    assert "migration_status" in cols
    assert cols["migration_status"]["nullable"] == "NO"

    idx_res = await db_session.execute(
        text(
            """
            SELECT indexname FROM pg_indexes
            WHERE tablename = 'investor_content' AND indexname = 'ix_investor_content_is_private';
            """
        )
    )
    assert idx_res.scalar_one_or_none() == "ix_investor_content_is_private"


@pytest.mark.asyncio
async def test_store_public_pdf_storage_permissions_and_validation(
    tmp_path: Path, monkeypatch
):
    """Verifies store_public_pdf validation, permissions, screening, and fail-closed behavior."""
    media_dir = get_public_media_dir()

    # 1. Valid PDF stored with 0644 permissions
    filename, url, size, digest = await store_public_pdf(PDF_VALID)
    target = media_dir / filename
    assert target.is_file()
    assert url == f"/uploads/{filename}"
    assert size == len(PDF_VALID)
    assert oct(target.stat().st_mode & 0o777) == "0o644"

    # 2. Empty payload rejected with 400
    with pytest.raises(Exception) as exc_empty:
        await store_public_pdf(b"")
    assert "empty" in str(exc_empty.value.detail).lower()

    # 3. Non-PDF payload rejected with 415
    with pytest.raises(Exception) as exc_non_pdf:
        await store_public_pdf(b"NOT_A_PDF_DOCUMENT_CONTENT")
    assert "Only PDF documents are accepted" in str(exc_non_pdf.value.detail)

    # 4. Active content PDF rejected with 422 and unlinked
    with pytest.raises(Exception) as exc_js:
        await store_public_pdf(PDF_WITH_JS)
    assert exc_js.value.status_code == 422
    # Verify no file remained in media_dir for this failed upload
    assert not any(p.read_bytes() == PDF_WITH_JS for p in media_dir.glob("*.pdf"))

    # 5. ClamAV fail-closed: ScannerUnavailable -> 503 and unlinked
    monkeypatch.setattr(settings, "DOCUMENT_SCAN_MODE", "clamav")
    with patch("app.services.storage.clamav_scan", side_effect=ScannerUnavailable("Connection refused")):
        with pytest.raises(Exception) as exc_clam:
            await store_public_pdf(PDF_VALID)
        assert exc_clam.value.status_code == 503

    # 6. Safe removal and path traversal protection
    assert remove_public_media(filename) is True
    assert not target.exists()
    assert remove_public_media("../../../etc/passwd") is False
    assert remove_public_media(None) is True


@pytest.mark.asyncio
async def test_admin_investor_content_upload_private_pdf(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Verifies Super Admin upload of a private PDF attached to an investor content item."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="reports",
        title="Q3 2026 Financial Report",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    res = await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=q3_report_2026.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert "storage_key" not in data  # storage_key is omitted from schema
    assert data["is_private"] is True
    assert data["has_document"] is True
    assert data["document_filename"] == "q3_report_2026.pdf"
    assert data["migration_status"] == "ATTACHED"

    # Check database record directly
    await db_session.refresh(item)
    assert item.storage_key is not None
    assert item.document_url is None
    assert item.is_private is True
    path = resolve_storage_path(item.storage_key)
    assert path.is_file()
    assert oct(path.stat().st_mode & 0o777) == "0o600"

    # Check audit log
    audit = (
        await db_session.execute(
            select(AuditLog).where(AuditLog.action == "INVESTOR_CONTENT_DOCUMENT_UPLOADED")
        )
    ).scalar_one_or_none()
    assert audit is not None
    assert audit.entity_id == item.id


@pytest.mark.asyncio
async def test_admin_investor_content_upload_public_pdf(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Verifies Super Admin upload of a public PDF attached to an investor content item."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="announcements",
        title="Public Press Release",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    res = await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=press_release.pdf&is_private=false",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["is_private"] is False
    assert data["has_document"] is True
    assert data["document_url"].startswith("/uploads/")
    assert data["migration_status"] == "ATTACHED"

    await db_session.refresh(item)
    assert item.storage_key is None
    assert item.is_private is False
    assert item.document_url.startswith("/uploads/")
    media_dir = get_public_media_dir()
    name = Path(item.document_url).name
    assert (media_dir / name).is_file()
    assert oct((media_dir / name).stat().st_mode & 0o777) == "0o644"


@pytest.mark.asyncio
async def test_admin_investor_content_replacement_commit_before_unlink(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Verifies two-phase commit-before-unlink during document replacement."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="statements",
        title="Audited Financial Statements",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # 1. Initial upload
    res1 = await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=file_v1.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res1.status_code == 200
    await db_session.refresh(item)
    file1_key = item.storage_key
    assert resolve_storage_path(file1_key).is_file()

    # 2. Replace with second document
    res2 = await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=file_v2.pdf&is_private=true",
        content=PDF_REPLACEMENT,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res2.status_code == 200
    await db_session.refresh(item)
    file2_key = item.storage_key
    assert file2_key != file1_key
    assert resolve_storage_path(file2_key).is_file()
    assert not resolve_storage_path(file1_key).exists()  # Old file deleted post-commit

    # 3. Commit failure on replacement: old file preserved, new staged file cleaned up
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            f"/api/v1/admin/investor-content/{item.id}/document?filename=file_v3.pdf&is_private=true",
            content=PDF_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    # Verify file2 still exists and DB still points to file2
    await db_session.refresh(item)
    assert item.storage_key == file2_key
    assert resolve_storage_path(file2_key).is_file()


@pytest.mark.asyncio
async def test_admin_investor_content_detach_commit_before_unlink(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Verifies detachment cleans up files only after commit, and preserves file on rollback."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="kit",
        title="Investor Presentation Deck",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # Initial upload
    await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=deck.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(item)
    key = item.storage_key
    assert resolve_storage_path(key).is_file()

    # Commit failure on detach
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        pytest.raises(RuntimeError),
    ):
        await async_client.delete(
            f"/api/v1/admin/investor-content/{item.id}/document",
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    # Old file must NOT be deleted
    assert resolve_storage_path(key).is_file()

    # Successful detach
    res_ok = await async_client.delete(
        f"/api/v1/admin/investor-content/{item.id}/document",
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res_ok.status_code == 200
    await db_session.refresh(item)
    assert item.storage_key is None
    assert item.document_url is None
    assert item.migration_status == "NO_ATTACHMENT"
    assert not resolve_storage_path(key).exists()


@pytest.mark.asyncio
async def test_admin_investor_content_visibility_transition_private_to_public(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Verifies physical file relocation from private storage to public media when transitioning private -> public."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="announcements",
        title="Board Resolution Announcement",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # Upload private document
    await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=board_resolution.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(item)
    old_key = item.storage_key
    assert resolve_storage_path(old_key).is_file()

    # Transition to PUBLIC
    res = await async_client.patch(
        f"/api/v1/admin/investor-content/{item.id}/visibility",
        json={"is_private": False},
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["is_private"] is False
    assert data["has_document"] is True
    assert data["document_url"].startswith("/uploads/")

    await db_session.refresh(item)
    assert item.is_private is False
    assert item.storage_key is None
    assert item.document_url.startswith("/uploads/")

    # Old private file removed
    assert not resolve_storage_path(old_key).exists()

    # New public file created with 0644
    name = Path(item.document_url).name
    public_path = get_public_media_dir() / name
    assert public_path.is_file()
    assert oct(public_path.stat().st_mode & 0o777) == "0o644"


@pytest.mark.asyncio
async def test_admin_investor_content_visibility_transition_public_to_private(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Verifies physical file relocation from public media to private storage when transitioning public -> private."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="reports",
        title="Draft Strategy Document",
        is_published=True,
        status="PUBLISHED",
        is_private=False,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # Upload public document
    await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=strategy.pdf&is_private=false",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(item)
    old_url = item.document_url
    old_public_path = get_public_media_dir() / Path(old_url).name
    assert old_public_path.is_file()

    # Transition to PRIVATE
    res = await async_client.patch(
        f"/api/v1/admin/investor-content/{item.id}/visibility",
        json={"is_private": True},
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["is_private"] is True
    assert data["has_document"] is True

    await db_session.refresh(item)
    assert item.is_private is True
    assert item.storage_key is not None
    assert item.document_url is None

    # Old public file removed
    assert not old_public_path.exists()

    # New private file created with 0600
    private_path = resolve_storage_path(item.storage_key)
    assert private_path.is_file()
    assert oct(private_path.stat().st_mode & 0o777) == "0o600"


@pytest.mark.asyncio
async def test_admin_investor_content_download_security(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Verifies admin download route returns correct security headers and restricts unauthenticated access."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="reports",
        title="Annual Report 2026",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # Upload document
    await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=annual_report_2026.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )

    # 1. Unauthenticated request -> HTTP 401
    res_anon = await async_client.get(f"/api/v1/admin/investor-content/{item.id}/download")
    assert res_anon.status_code == 401

    # 2. Super Admin download -> HTTP 200 with security headers
    res_admin = await async_client.get(
        f"/api/v1/admin/investor-content/{item.id}/download",
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res_admin.status_code == 200
    assert res_admin.headers["Content-Type"] == "application/pdf"
    assert res_admin.headers["X-Content-Type-Options"] == "nosniff"
    assert "private" in res_admin.headers["Cache-Control"]
    assert "no-store" in res_admin.headers["Cache-Control"]
    assert "attachment" in res_admin.headers["Content-Disposition"]
    assert res_admin.content == PDF_VALID


@pytest.mark.asyncio
async def test_public_endpoint_data_minimization(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Verifies that public endpoint /api/v1/investor-content/public redacts private document metadata."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    # 1. Create published private item with document
    item_private = InvestorContent(
        section="reports",
        title="Confidential Internal Report",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    # 2. Create published public item with document
    item_public = InvestorContent(
        section="announcements",
        title="Public Press Statement",
        is_published=True,
        status="PUBLISHED",
        is_private=False,
    )
    db_session.add_all([item_private, item_public])
    await db_session.commit()
    await db_session.refresh(item_private)
    await db_session.refresh(item_public)

    # Upload private document
    await async_client.post(
        f"/api/v1/admin/investor-content/{item_private.id}/document?filename=confidential.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    # Upload public document
    await async_client.post(
        f"/api/v1/admin/investor-content/{item_public.id}/document?filename=public_press.pdf&is_private=false",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )

    # Fetch public endpoint anonymously
    res = await async_client.get("/api/v1/investor-content/public")
    assert res.status_code == 200
    items = {i["id"]: i for i in res.json()["data"]}

    # Verify private item data minimization
    priv = items[str(item_private.id)]
    assert priv["is_private"] is True
    assert priv["document_url"] is None
    assert priv["document_filename"] is None
    assert priv["document_size"] is None
    assert priv["has_document"] is False
    assert "storage_key" not in priv

    # Verify public item exposes public document metadata
    pub = items[str(item_public.id)]
    assert pub["is_private"] is False
    assert pub["document_url"].startswith("/uploads/")
    assert pub["document_filename"] == "public_press.pdf"
    assert pub["has_document"] is True


@pytest.mark.asyncio
async def test_investor_portal_content_listing_and_download_isolation(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Verifies that authenticated investors can list and download published private documents, while unpublished documents remain inaccessible."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")
    investor = await investor_session(db_session, async_client, super_admin)

    # 1. Published private item with document
    item_published = InvestorContent(
        section="reports",
        title="Investor Only Annual Report",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    # 2. Unpublished draft item with document
    item_draft = InvestorContent(
        section="reports",
        title="Draft Future Projection",
        is_published=False,
        status="DRAFT",
        is_private=True,
    )
    db_session.add_all([item_published, item_draft])
    await db_session.commit()
    await db_session.refresh(item_published)
    await db_session.refresh(item_draft)

    await async_client.post(
        f"/api/v1/admin/investor-content/{item_published.id}/document?filename=investor_report.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await async_client.post(
        f"/api/v1/admin/investor-content/{item_draft.id}/document?filename=draft.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )

    # 3. Investor portal listing: only published items returned
    res_list = await async_client.get(
        "/api/v1/investor/content",
        cookies=investor.cookies,
        headers=investor.headers,
    )
    assert res_list.status_code == 200
    listed_ids = [i["id"] for i in res_list.json()["data"]]
    assert str(item_published.id) in listed_ids
    assert str(item_draft.id) not in listed_ids  # Draft strictly omitted

    published_data = next(i for i in res_list.json()["data"] if i["id"] == str(item_published.id))
    assert published_data["has_document"] is True
    assert published_data["document_url"] == f"/api/v1/investor/content/{item_published.id}/download"

    # 4. Investor portal download: published document succeeds
    res_dl = await async_client.get(
        f"/api/v1/investor/content/{item_published.id}/download",
        cookies=investor.cookies,
        headers=investor.headers,
    )
    assert res_dl.status_code == 200
    assert res_dl.headers["Content-Type"] == "application/pdf"
    assert res_dl.headers["X-Content-Type-Options"] == "nosniff"
    assert res_dl.content == PDF_VALID

    # 5. Investor portal download: unpublished draft document -> HTTP 404
    res_draft_dl = await async_client.get(
        f"/api/v1/investor/content/{item_draft.id}/download",
        cookies=investor.cookies,
        headers=investor.headers,
    )
    assert res_draft_dl.status_code == 404

    # 6. Anonymous download -> HTTP 401
    res_anon_dl = await async_client.get(f"/api/v1/investor/content/{item_published.id}/download")
    assert res_anon_dl.status_code == 401


# ==============================================================================
# Sub-stage 2D-A: Ambiguous-Commit Scenario Coverage for Investor Content
# ==============================================================================

@pytest.mark.asyncio
async def test_investor_content_initial_upload_ambiguous_commit_confirmed_new_state(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Initial upload ambiguous commit where fresh session confirms DB references the new key: staged file is preserved."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="reports",
        title="Initial Upload Ambiguous New State",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    root = storage_root()
    files_before = set(root.iterdir())

    # Commit failure occurs, but fresh-session reconciliation confirms DB references the key
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        patch("app.api.v1.endpoints.admin_cms._check_investor_content_storage_key_ref", return_value=True),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            f"/api/v1/admin/investor-content/{item.id}/document?filename=initial_recon.pdf&is_private=true",
            content=PDF_VALID,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    # The new file must be retained because DB confirmed reference
    files_after = set(root.iterdir())
    new_files = files_after - files_before
    assert len(new_files) == 1
    retained_file = next(iter(new_files))
    assert retained_file.is_file()
    retained_file.unlink()


@pytest.mark.asyncio
async def test_investor_content_initial_upload_ambiguous_commit_indeterminate_state(
    db_session: AsyncSession, async_client: AsyncClient, caplog
):
    """Initial upload ambiguous commit where reconciliation query fails: staged file is preserved and warning emitted."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="reports",
        title="Initial Upload Ambiguous Indeterminate State",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    root = storage_root()
    files_before = set(root.iterdir())

    with caplog.at_level(logging.WARNING):
        with (
            patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
            patch(
                "app.api.v1.endpoints.admin_cms._check_investor_content_storage_key_ref",
                side_effect=RuntimeError("DB query timeout during reconciliation"),
            ),
            pytest.raises(RuntimeError),
        ):
            await async_client.post(
                f"/api/v1/admin/investor-content/{item.id}/document?filename=initial_indeterminate.pdf&is_private=true",
                content=PDF_VALID,
                cookies=super_admin.cookies,
                headers=super_admin.headers,
            )

        # Verify reconciliation error / warning was emitted
        assert any(
            "reconciliation" in r.message.lower() or "orphan" in r.message.lower()
            for r in caplog.records
        )

    # Indeterminate outcome: never delete potentially referenced file
    files_after = set(root.iterdir())
    new_files = files_after - files_before
    assert len(new_files) == 1
    retained_file = next(iter(new_files))
    assert retained_file.is_file()
    retained_file.unlink()


@pytest.mark.asyncio
async def test_investor_content_replacement_ambiguous_commit_confirmed_new_state(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Replacement ambiguous commit where fresh session confirms DB references new key: new file and old file are preserved."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="statements",
        title="Replacement Confirmed New State",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # 1. Successful initial upload
    res1 = await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=first.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    assert res1.status_code == 200
    await db_session.refresh(item)
    old_key = item.storage_key
    assert resolve_storage_path(old_key).is_file()

    root = storage_root()
    files_before = set(root.iterdir())

    # 2. Replacement commit fails, but fresh-session confirms new key referenced
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        patch("app.api.v1.endpoints.admin_cms._check_investor_content_storage_key_ref", return_value=True),
        pytest.raises(RuntimeError),
    ):
        await async_client.post(
            f"/api/v1/admin/investor-content/{item.id}/document?filename=second_ref.pdf&is_private=true",
            content=PDF_REPLACEMENT,
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    # Both old file and new file must be retained
    assert resolve_storage_path(old_key).is_file()
    files_after = set(root.iterdir())
    new_files = files_after - files_before
    assert len(new_files) == 1
    retained_file = next(iter(new_files))
    assert retained_file.is_file()
    retained_file.unlink()
    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_investor_content_replacement_ambiguous_commit_indeterminate_state(
    db_session: AsyncSession, async_client: AsyncClient, caplog
):
    """Replacement ambiguous commit where reconciliation query fails: neither file is deleted and warning is emitted."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="statements",
        title="Replacement Indeterminate State",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # Initial upload
    await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=first.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(item)
    old_key = item.storage_key
    assert resolve_storage_path(old_key).is_file()

    root = storage_root()
    files_before = set(root.iterdir())

    with caplog.at_level(logging.WARNING):
        with (
            patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
            patch(
                "app.api.v1.endpoints.admin_cms._check_investor_content_storage_key_ref",
                side_effect=RuntimeError("Reconciliation query failed"),
            ),
            pytest.raises(RuntimeError),
        ):
            await async_client.post(
                f"/api/v1/admin/investor-content/{item.id}/document?filename=second_indeterminate.pdf&is_private=true",
                content=PDF_REPLACEMENT,
                cookies=super_admin.cookies,
                headers=super_admin.headers,
            )

        assert any(
            "reconciliation" in r.message.lower() or "orphan" in r.message.lower()
            for r in caplog.records
        )

    # Neither file may be deleted
    assert resolve_storage_path(old_key).is_file()
    files_after = set(root.iterdir())
    new_files = files_after - files_before
    assert len(new_files) == 1
    retained_new_file = next(iter(new_files))
    assert retained_new_file.is_file()
    retained_new_file.unlink()
    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_investor_content_detachment_indeterminate_database_state(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Detachment when database commit encounters failure/indeterminate state: existing file is never unlinked."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="kit",
        title="Detachment Indeterminate State",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # Upload document
    await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=detach_test.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(item)
    key = item.storage_key
    assert resolve_storage_path(key).is_file()

    # Indeterminate commit failure
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        pytest.raises(RuntimeError),
    ):
        await async_client.delete(
            f"/api/v1/admin/investor-content/{item.id}/document",
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    # File must remain untouched
    assert resolve_storage_path(key).is_file()
    remove_stored_file(key)


@pytest.mark.asyncio
async def test_investor_content_visibility_transition_private_to_public_confirmed_old_state(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Private-to-Public visibility transition commit failure where DB rolls back to old state: old private file is preserved, staged public file unlinked."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="announcements",
        title="Visibility Transition Confirmed Old State (Priv->Pub)",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # Initial private upload
    await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=priv_doc.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(item)
    old_key = item.storage_key
    assert resolve_storage_path(old_key).is_file()

    media_dir = get_public_media_dir()
    public_files_before = set(media_dir.iterdir())

    # Commit failure during visibility transition (confirmed unreferenced via rollback)
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        pytest.raises(RuntimeError),
    ):
        await async_client.patch(
            f"/api/v1/admin/investor-content/{item.id}/visibility",
            json={"is_private": False},
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    # Old private file must be preserved
    assert resolve_storage_path(old_key).is_file()

    # Staged public file was unlinked by reconciliation
    public_files_after = set(media_dir.iterdir())
    assert public_files_after == public_files_before
    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_investor_content_visibility_transition_private_to_public_indeterminate_state(
    db_session: AsyncSession, async_client: AsyncClient, caplog
):
    """Private-to-Public visibility transition commit failure with indeterminate reconciliation: neither file is deleted, warning emitted."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="announcements",
        title="Visibility Transition Indeterminate (Priv->Pub)",
        is_published=True,
        status="PUBLISHED",
        is_private=True,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # Initial private upload
    await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=priv_doc.pdf&is_private=true",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(item)
    old_key = item.storage_key
    assert resolve_storage_path(old_key).is_file()

    media_dir = get_public_media_dir()
    public_files_before = set(media_dir.iterdir())

    with caplog.at_level(logging.WARNING):
        with (
            patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
            patch(
                "app.api.v1.endpoints.admin_cms._check_investor_content_document_url_ref",
                side_effect=RuntimeError("Reconciliation query failed"),
            ),
            pytest.raises(RuntimeError),
        ):
            await async_client.patch(
                f"/api/v1/admin/investor-content/{item.id}/visibility",
                json={"is_private": False},
                cookies=super_admin.cookies,
                headers=super_admin.headers,
            )

        assert any(
            "reconciliation" in r.message.lower() or "orphan" in r.message.lower()
            for r in caplog.records
        )

    # Old private file must be preserved
    assert resolve_storage_path(old_key).is_file()

    # Staged public file is ALSO preserved (indeterminate outcome)
    public_files_after = set(media_dir.iterdir())
    new_pub_files = public_files_after - public_files_before
    assert len(new_pub_files) == 1
    retained_pub_file = next(iter(new_pub_files))
    assert retained_pub_file.is_file()
    retained_pub_file.unlink()
    remove_stored_file(old_key)


@pytest.mark.asyncio
async def test_investor_content_visibility_transition_public_to_private_confirmed_old_state(
    db_session: AsyncSession, async_client: AsyncClient
):
    """Public-to-Private visibility transition commit failure where DB rolls back to old state: old public file is preserved, staged private file unlinked."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="reports",
        title="Visibility Transition Confirmed Old State (Pub->Priv)",
        is_published=True,
        status="PUBLISHED",
        is_private=False,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # Initial public upload
    await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=pub_doc.pdf&is_private=false",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(item)
    old_url = item.document_url
    media_dir = get_public_media_dir()
    old_pub_path = media_dir / Path(old_url).name
    assert old_pub_path.is_file()

    root = storage_root()
    private_files_before = set(root.iterdir())

    # Commit failure during visibility transition (confirmed unreferenced via rollback)
    with (
        patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
        pytest.raises(RuntimeError),
    ):
        await async_client.patch(
            f"/api/v1/admin/investor-content/{item.id}/visibility",
            json={"is_private": True},
            cookies=super_admin.cookies,
            headers=super_admin.headers,
        )

    # Old public file must be preserved
    assert old_pub_path.is_file()

    # Staged private file was unlinked by reconciliation
    private_files_after = set(root.iterdir())
    assert private_files_after == private_files_before
    old_pub_path.unlink(missing_ok=True)


@pytest.mark.asyncio
async def test_investor_content_visibility_transition_public_to_private_indeterminate_state(
    db_session: AsyncSession, async_client: AsyncClient, caplog
):
    """Public-to-Private visibility transition commit failure with indeterminate reconciliation: neither file is deleted, warning emitted."""
    await _wipe(db_session)
    super_admin = await admin_session(db_session, async_client, "SUPER_ADMIN")

    item = InvestorContent(
        section="reports",
        title="Visibility Transition Indeterminate (Pub->Priv)",
        is_published=True,
        status="PUBLISHED",
        is_private=False,
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    # Initial public upload
    await async_client.post(
        f"/api/v1/admin/investor-content/{item.id}/document?filename=pub_doc.pdf&is_private=false",
        content=PDF_VALID,
        cookies=super_admin.cookies,
        headers=super_admin.headers,
    )
    await db_session.refresh(item)
    old_url = item.document_url
    media_dir = get_public_media_dir()
    old_pub_path = media_dir / Path(old_url).name
    assert old_pub_path.is_file()

    root = storage_root()
    private_files_before = set(root.iterdir())

    with caplog.at_level(logging.WARNING):
        with (
            patch("sqlalchemy.ext.asyncio.AsyncSession.commit", _make_failing_commit()),
            patch(
                "app.api.v1.endpoints.admin_cms._check_investor_content_storage_key_ref",
                side_effect=RuntimeError("Reconciliation query failed"),
            ),
            pytest.raises(RuntimeError),
        ):
            await async_client.patch(
                f"/api/v1/admin/investor-content/{item.id}/visibility",
                json={"is_private": True},
                cookies=super_admin.cookies,
                headers=super_admin.headers,
            )

        assert any(
            "reconciliation" in r.message.lower() or "orphan" in r.message.lower()
            for r in caplog.records
        )

    # Old public file must be preserved
    assert old_pub_path.is_file()

    # Staged private file is ALSO preserved (indeterminate outcome)
    private_files_after = set(root.iterdir())
    new_priv_files = private_files_after - private_files_before
    assert len(new_priv_files) == 1
    retained_priv_file = next(iter(new_priv_files))
    assert retained_priv_file.is_file()
    retained_priv_file.unlink()
    old_pub_path.unlink(missing_ok=True)


