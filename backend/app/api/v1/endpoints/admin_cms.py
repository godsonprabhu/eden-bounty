"""Super Admin endpoints for Investor Content, Services, and Company Management."""

import base64
import logging
import os
import re
import secrets
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated, Any
from uuid import UUID

from app.api.deps import (
    get_current_user,
    get_db,
    require_admin_user,
    require_super_admin,
    validate_request_origin,
    verify_csrf_token,
)
from app.db.session import AsyncSessionLocal
from app.models.admin import AdminUser
from app.models.cms import CompanySetting, Director, InvestorContent, ServiceItem
from app.models.portal import (
    InvestorComment,
    InvestorDividend,
    InvestorKitDocument,
    PortalUser,
)
from app.schemas.cms import (
    AdminCompanySettingOut,
    AdminDirectorOut,
    CompanySettingUpdateIn,
    DirectorCreateIn,
    DirectorUpdateIn,
    Envelope,
    InvestorContentCreateIn,
    InvestorContentOut,
    InvestorContentUpdateIn,
    MediaUploadOut,
    ServiceCreateIn,
    ServiceOut,
    ServiceUpdateIn,
)
from app.schemas.portal import (
    AdminInvestorCommentOut,
    AdminInvestorCommentUpdate,
    InvestorDividendCreateIn,
    InvestorDividendOut,
    InvestorDividendUpdateIn,
    InvestorKitDocumentCreateIn,
    InvestorKitDocumentOut,
    InvestorKitDocumentUpdateIn,
)
from app.services.audit import record_audit_log
from app.services.storage import (
    get_public_media_dir,
    reconcile_new_file_on_commit_failure,
    reconcile_new_public_media_on_commit_failure,
    remove_public_media,
    remove_stored_file,
    resolve_storage_path,
    sanitize_filename,
    store_private_image,
    store_private_pdf,
    store_public_media,
    store_public_pdf,
    store_upload,
    validate_and_transcode_image,
)
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    status,
)
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/admin", tags=["Admin: CMS & Governance"])

logger = logging.getLogger(__name__)

Db = Annotated[AsyncSession, Depends(get_db)]
Admin = Annotated[AdminUser, Depends(get_current_user)]
SUPER_READ = [Depends(require_super_admin)]
SUPER_WRITE = [Depends(require_super_admin), Depends(verify_csrf_token)]
ADMIN_READ = [Depends(require_admin_user)]
ADMIN_WRITE = [Depends(require_admin_user), Depends(verify_csrf_token)]


async def _check_director_photo_ref(key: str) -> bool | None:
    try:
        async with AsyncSessionLocal() as s:
            res = await s.execute(select(Director.id).where(Director.photo_storage_key == key))
            return res.scalar_one_or_none() is not None
    except Exception:
        return None


async def _check_company_pdf_ref(key: str) -> bool | None:
    try:
        async with AsyncSessionLocal() as s:
            res = await s.execute(select(CompanySetting.media).where(CompanySetting.id == 1))
            media = res.scalar_one_or_none()
            if media and isinstance(media, dict) and media.get("profile_pdf_key") == key:
                return True
            return False
    except Exception:
        return None


async def _check_investor_content_storage_key_ref(key: str) -> bool | None:
    try:
        async with AsyncSessionLocal() as s:
            res = await s.execute(select(InvestorContent.id).where(InvestorContent.storage_key == key))
            return res.scalar_one_or_none() is not None
    except Exception:
        return None


async def _check_investor_content_document_url_ref(url: str) -> bool | None:
    try:
        async with AsyncSessionLocal() as s:
            res = await s.execute(select(InvestorContent.id).where(InvestorContent.document_url == url))
            return res.scalar_one_or_none() is not None
    except Exception:
        return None


class InvestorContentVisibilityIn(BaseModel):
    is_private: bool


async def _extract_upload_content_and_filename(request: Request, fallback_filename: str) -> tuple[bytes, str]:
    content_type = request.headers.get("content-type", "")
    if "multipart/form-data" in content_type:
        form = await request.form()
        for field in ("file", "photo", "document", "upload"):
            val = form.get(field)
            if hasattr(val, "read") and hasattr(val, "filename"):
                content = await val.read()
                return content, val.filename or fallback_filename
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No file found in multipart upload")
    elif "application/json" in content_type:
        try:
            body = await request.json()
            raw_b64 = body.get("content_base64", "")
            if "," in raw_b64:
                raw_b64 = raw_b64.split(",", 1)[1]
            content = base64.b64decode(raw_b64)
            filename = body.get("filename") or fallback_filename
            return content, filename
        except Exception:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid JSON or base64 payload")
    else:
        content = await request.body()
        return content, fallback_filename

UPLOAD_DIR = Path(os.getenv("MEDIA_UPLOAD_DIR", "/tmp/eden_bounty_uploads"))
try:
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
except Exception:
    pass

ALLOWED_EXTENSIONS = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
}

SIGNATURES = {
    "application/pdf": b"%PDF-",
    "image/png": b"\x89PNG\r\n\x1a\n",
    "image/jpeg": b"\xff\xd8\xff",
    "image/webp": b"RIFF",
}

PROTECTED_SERVICE_IDS = {
    "mineral-water",
    "scrap-trading",
    "construction",
    "petroleum-products",
    "furnace-oil",
    "agricultural-drones",
}


SLUG_ALIASES: dict[str, list[str]] = {
    "highlights": ["highlights", "financial-highlights"],
    "financial-highlights": ["highlights", "financial-highlights"],
    "statements": ["statements", "financial-statements"],
    "financial-statements": ["statements", "financial-statements"],
    "reports": ["reports", "annual-reports"],
    "annual-reports": ["reports", "annual-reports"],
    "kit": ["kit", "investor-kit"],
    "investor-kit": ["kit", "investor-kit"],
    "announcements": ["announcements"],
    "presentations": ["presentations"],
    "meetings": ["meetings", "shareholder-meetings"],
    "shareholder-meetings": ["meetings", "shareholder-meetings"],
    "dividends": ["dividends", "dividend-information"],
    "dividend-information": ["dividends", "dividend-information"],
    "calendar": ["calendar", "investor-calendar"],
    "investor-calendar": ["calendar", "investor-calendar"],
    "alerts": ["alerts", "investor-alerts"],
    "investor-alerts": ["alerts", "investor-alerts"],
}


# ==============================================================================
# 1. Investor Content Management
# ==============================================================================

@router.get(
    "/investor-content",
    response_model=Envelope[list[InvestorContentOut]],
    dependencies=SUPER_READ,
    summary="List all investor content items with optional section filter",
)
async def list_investor_content(
    db: Db,
    section: str | None = Query(None, description="Section filter: highlights, statements, reports, kit, announcements, presentations, meetings, dividends, calendar, alerts"),
    status: str | None = Query(None, description="Status filter: DRAFT, PUBLISHED, ARCHIVED"),
    search: str | None = Query(None, description="Search term in title or description"),
) -> Envelope[list[InvestorContentOut]]:
    stmt = select(InvestorContent)
    if section:
        slugs = SLUG_ALIASES.get(section.lower().strip(), [section.lower().strip()])
        stmt = stmt.where(InvestorContent.section.in_(slugs))
    if status:
        stmt = stmt.where(InvestorContent.status == status.upper().strip())
    if search:
        term = f"%{search.strip()}%"
        stmt = stmt.where(or_(InvestorContent.title.ilike(term), InvestorContent.description.ilike(term)))
    stmt = stmt.order_by(InvestorContent.display_order.asc(), desc(InvestorContent.created_at))
    rows = (await db.execute(stmt)).scalars().all()
    return Envelope(data=[InvestorContentOut.model_validate(r) for r in rows])


@router.post(
    "/investor-content",
    response_model=Envelope[InvestorContentOut],
    status_code=status.HTTP_201_CREATED,
    dependencies=SUPER_WRITE,
    summary="Create a new investor content item",
)
async def create_investor_content(
    payload: InvestorContentCreateIn,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[InvestorContentOut]:
    now = datetime.now(UTC)
    is_pub = payload.is_published or payload.status == "PUBLISHED"
    item = InvestorContent(
        section=payload.section.lower().strip(),
        title=payload.title.strip(),
        financial_year=payload.financial_year,
        category=payload.category.strip() if payload.category else None,
        description=payload.description.strip() if payload.description else None,
        metrics=payload.metrics,
        agenda=payload.agenda.strip() if payload.agenda else None,
        event_date=payload.event_date,
        priority=payload.priority.upper().strip() if payload.priority else "NORMAL",
        status="PUBLISHED" if is_pub else (payload.status.upper().strip() or "DRAFT"),
        is_published=is_pub,
        published_at=now if is_pub else None,
        document_url=payload.document_url,
        document_filename=payload.document_filename,
        document_size=payload.document_size,
        cover_image_url=payload.cover_image_url,
        display_order=payload.display_order,
        is_private=payload.is_private if hasattr(payload, "is_private") and payload.is_private is not None else True,
        created_by_admin_id=admin.id,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_CONTENT_CREATED",
        entity_table="investor_content",
        entity_id=item.id,
        old_state=None,
        new_state={"section": item.section, "title": item.title, "is_published": item.is_published},
        request=request,
    )
    await db.commit()
    return Envelope(data=InvestorContentOut.model_validate(item), message="Content created successfully.")


@router.get(
    "/investor-content/{id}",
    response_model=Envelope[InvestorContentOut],
    dependencies=SUPER_READ,
    summary="Get single investor content item",
)
async def get_investor_content(id: UUID, db: Db) -> Envelope[InvestorContentOut]:
    item = (await db.execute(select(InvestorContent).where(InvestorContent.id == id))).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor content not found.")
    return Envelope(data=InvestorContentOut.model_validate(item))


@router.put(
    "/investor-content/{id}",
    response_model=Envelope[InvestorContentOut],
    dependencies=SUPER_WRITE,
    summary="Update an investor content item",
)
async def update_investor_content(
    id: UUID,
    payload: InvestorContentUpdateIn,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[InvestorContentOut]:
    item = (await db.execute(select(InvestorContent).where(InvestorContent.id == id))).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor content not found.")

    old_state = {"section": item.section, "title": item.title, "status": item.status, "is_published": item.is_published}

    if payload.title is not None:
        item.title = payload.title.strip()
    if payload.financial_year is not None:
        item.financial_year = payload.financial_year
    if payload.category is not None:
        item.category = payload.category.strip()
    if payload.description is not None:
        item.description = payload.description.strip()
    if payload.metrics is not None:
        item.metrics = payload.metrics
    if payload.agenda is not None:
        item.agenda = payload.agenda.strip()
    if payload.event_date is not None:
        item.event_date = payload.event_date
    if payload.priority is not None:
        item.priority = payload.priority.upper().strip()
    if payload.status is not None:
        item.status = payload.status.upper().strip()
        if item.status == "PUBLISHED":
            item.is_published = True
            if not item.published_at:
                item.published_at = datetime.now(UTC)
        elif item.status in ("DRAFT", "ARCHIVED"):
            item.is_published = False
    if payload.is_published is not None:
        item.is_published = payload.is_published
        if payload.is_published:
            item.status = "PUBLISHED"
            item.published_at = item.published_at or datetime.now(UTC)
        else:
            item.status = "DRAFT"
    if payload.is_private is not None:
        item.is_private = payload.is_private
    if payload.document_url is not None:
        item.document_url = payload.document_url
    if payload.document_filename is not None:
        item.document_filename = payload.document_filename
    if payload.document_size is not None:
        item.document_size = payload.document_size
    if payload.cover_image_url is not None:
        item.cover_image_url = payload.cover_image_url
    if payload.display_order is not None:
        item.display_order = payload.display_order

    item.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(item)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_CONTENT_UPDATED",
        entity_table="investor_content",
        entity_id=item.id,
        old_state=old_state,
        new_state={"section": item.section, "title": item.title, "status": item.status, "is_published": item.is_published},
        request=request,
    )
    await db.commit()
    return Envelope(data=InvestorContentOut.model_validate(item), message="Content updated successfully.")


@router.delete(
    "/investor-content/{id}",
    response_model=Envelope[dict[str, Any]],
    dependencies=SUPER_WRITE,
    summary="Delete an investor content item",
)
async def delete_investor_content(
    id: UUID,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[dict[str, Any]]:
    item = (await db.execute(select(InvestorContent).where(InvestorContent.id == id))).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor content not found.")

    del_info = {"id": str(item.id), "section": item.section, "title": item.title}
    await db.delete(item)
    await db.commit()

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_CONTENT_DELETED",
        entity_table="investor_content",
        entity_id=id,
        old_state=del_info,
        new_state=None,
        request=request,
    )
    await db.commit()
    return Envelope(data={"deleted": True, "id": str(id)}, message="Content deleted successfully.")


@router.post(
    "/investor-content/{id}/publish",
    response_model=Envelope[InvestorContentOut],
    dependencies=SUPER_WRITE,
    summary="Toggle publish status for an investor content item",
)
@router.patch(
    "/investor-content/{id}/publish",
    response_model=Envelope[InvestorContentOut],
    dependencies=SUPER_WRITE,
    summary="Toggle publish status for an investor content item",
)
async def toggle_publish_investor_content(
    id: UUID,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[InvestorContentOut]:
    item = (await db.execute(select(InvestorContent).where(InvestorContent.id == id))).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor content not found.")

    new_published = not item.is_published
    item.is_published = new_published
    item.status = "PUBLISHED" if new_published else "DRAFT"
    if new_published:
        item.published_at = datetime.now(UTC)
    item.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(item)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_CONTENT_PUBLISH_TOGGLED",
        entity_table="investor_content",
        entity_id=item.id,
        old_state=None,
        new_state={"is_published": item.is_published, "status": item.status},
        request=request,
    )
    await db.commit()
    return Envelope(
        data=InvestorContentOut.model_validate(item),
        message=f"Content {'published' if new_published else 'unpublished'} successfully.",
    )


@router.post(
    "/investor-content/{id}/document",
    response_model=Envelope[InvestorContentOut],
    dependencies=SUPER_WRITE,
    summary="Upload or replace a PDF document attached to an investor content item",
)
async def upload_investor_content_document(
    id: UUID,
    request: Request,
    db: Db,
    admin: Admin,
    filename: str | None = Query(default=None),
    is_private: bool = Query(default=True),
) -> Envelope[InvestorContentOut]:
    item = (await db.execute(select(InvestorContent).where(InvestorContent.id == id))).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor content not found.")

    content, extracted_filename = await _extract_upload_content_and_filename(request, "document.pdf")
    actual_filename = filename.strip() if filename else extracted_filename
    safe_filename = sanitize_filename(actual_filename)

    old_storage_key = item.storage_key
    old_document_url = item.document_url
    old_is_private = item.is_private

    if is_private:
        new_storage_key, content_type, size, sha256 = await store_private_pdf(content)
        new_url = None
    else:
        staged_filename, new_url, size, sha256 = await store_public_pdf(content)
        new_storage_key = None

    doc_size_str = f"{size // 1024} KB" if size >= 1024 else f"{size} B"
    commit_succeeded = False
    try:
        item.storage_key = new_storage_key
        item.document_url = new_url
        item.is_private = is_private
        item.document_filename = safe_filename
        item.document_size = doc_size_str
        item.migration_status = "ATTACHED"
        item.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="INVESTOR_CONTENT_DOCUMENT_REPLACED" if (old_storage_key or old_document_url) else "INVESTOR_CONTENT_DOCUMENT_UPLOADED",
            entity_table="investor_content",
            entity_id=item.id,
            old_state={"storage_key": old_storage_key, "document_url": old_document_url, "is_private": old_is_private},
            new_state={"storage_key": new_storage_key, "document_url": new_url, "is_private": is_private, "filename": safe_filename, "size_bytes": size},
            request=request,
        )
        await db.commit()
        commit_succeeded = True
    except Exception:
        await db.rollback()
        if not commit_succeeded:
            if is_private:
                await reconcile_new_file_on_commit_failure(new_storage_key, _check_investor_content_storage_key_ref)
            else:
                await reconcile_new_public_media_on_commit_failure(new_url, _check_investor_content_document_url_ref)
        raise

    if old_is_private and old_storage_key and old_storage_key != new_storage_key:
        try:
            remove_stored_file(old_storage_key)
        except Exception as exc:
            logger.error("Post-commit old private investor content file cleanup failed (%s)", exc)
    if not old_is_private and old_document_url and old_document_url != new_url:
        try:
            remove_public_media(old_document_url)
        except Exception as exc:
            logger.error("Post-commit old public investor content media cleanup failed (%s)", exc)

    await db.refresh(item)
    return Envelope(data=InvestorContentOut.model_validate(item), message="Document uploaded successfully.")


@router.delete(
    "/investor-content/{id}/document",
    response_model=Envelope[InvestorContentOut],
    dependencies=SUPER_WRITE,
    summary="Detach and delete the document attached to an investor content item",
)
async def detach_investor_content_document(
    id: UUID,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[InvestorContentOut]:
    item = (await db.execute(select(InvestorContent).where(InvestorContent.id == id))).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor content not found.")

    if not item.storage_key and not item.document_url:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No document attached to this content item.")

    old_storage_key = item.storage_key
    old_document_url = item.document_url
    old_is_private = item.is_private

    try:
        item.storage_key = None
        item.document_url = None
        item.document_filename = None
        item.document_size = None
        item.migration_status = "NO_ATTACHMENT"
        item.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="INVESTOR_CONTENT_DOCUMENT_DETACHED",
            entity_table="investor_content",
            entity_id=item.id,
            old_state={"storage_key": old_storage_key, "document_url": old_document_url, "is_private": old_is_private},
            new_state=None,
            request=request,
        )
        await db.commit()
    except Exception:
        await db.rollback()
        raise

    if old_is_private and old_storage_key:
        try:
            remove_stored_file(old_storage_key)
        except Exception as exc:
            logger.error("Post-commit private file deletion failed (%s)", exc)
    if not old_is_private and old_document_url:
        try:
            remove_public_media(old_document_url)
        except Exception as exc:
            logger.error("Post-commit public media deletion failed (%s)", exc)

    await db.refresh(item)
    return Envelope(data=InvestorContentOut.model_validate(item), message="Document detached successfully.")


@router.patch(
    "/investor-content/{id}/visibility",
    response_model=Envelope[InvestorContentOut],
    dependencies=SUPER_WRITE,
    summary="Change visibility of an investor content item between public and private",
)
async def change_investor_content_visibility(
    id: UUID,
    payload: InvestorContentVisibilityIn,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[InvestorContentOut]:
    item = (await db.execute(select(InvestorContent).where(InvestorContent.id == id))).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor content not found.")

    target_is_private = payload.is_private
    if target_is_private == item.is_private:
        return Envelope(data=InvestorContentOut.model_validate(item), message="Visibility unchanged.")

    old_storage_key = item.storage_key
    old_document_url = item.document_url
    old_is_private = item.is_private

    has_physical_file = bool(old_storage_key or (old_document_url and old_document_url.startswith("/uploads/")))

    if not has_physical_file:
        item.is_private = target_is_private
        item.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="INVESTOR_CONTENT_VISIBILITY_CHANGED",
            entity_table="investor_content",
            entity_id=item.id,
            old_state={"is_private": old_is_private},
            new_state={"is_private": target_is_private},
            request=request,
        )
        await db.commit()
        await db.refresh(item)
        return Envelope(
            data=InvestorContentOut.model_validate(item),
            message=f"Visibility changed to {'private' if target_is_private else 'public'}.",
        )

    if not target_is_private:
        # Private -> Public relocation
        if not old_storage_key:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Private document key missing.")
        path = resolve_storage_path(old_storage_key)
        if not path.is_file():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Private document file not found on disk.")
        content = path.read_bytes()
        staged_filename, new_url, size, sha256 = await store_public_pdf(content)
        new_storage_key = None
    else:
        # Public -> Private relocation
        if not old_document_url:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Public media URL missing.")
        name = Path(old_document_url).name
        media_dir = get_public_media_dir()
        path = (media_dir / name).resolve()
        if not path.is_file() or path.parent != media_dir:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Public media file not found on disk.")
        content = path.read_bytes()
        new_storage_key, content_type, size, sha256 = await store_private_pdf(content)
        new_url = None

    commit_succeeded = False
    try:
        item.is_private = target_is_private
        item.storage_key = new_storage_key
        item.document_url = new_url
        item.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="INVESTOR_CONTENT_VISIBILITY_CHANGED",
            entity_table="investor_content",
            entity_id=item.id,
            old_state={"is_private": old_is_private, "storage_key": old_storage_key, "document_url": old_document_url},
            new_state={"is_private": target_is_private, "storage_key": new_storage_key, "document_url": new_url},
            request=request,
        )
        await db.commit()
        commit_succeeded = True
    except Exception:
        await db.rollback()
        if not commit_succeeded:
            if target_is_private:
                await reconcile_new_file_on_commit_failure(new_storage_key, _check_investor_content_storage_key_ref)
            else:
                await reconcile_new_public_media_on_commit_failure(new_url, _check_investor_content_document_url_ref)
        raise

    if commit_succeeded:
        if old_is_private and old_storage_key:
            try:
                remove_stored_file(old_storage_key)
            except Exception as exc:
                logger.error("Post-commit old private file cleanup failed (%s)", exc)
        if not old_is_private and old_document_url:
            try:
                remove_public_media(old_document_url)
            except Exception as exc:
                logger.error("Post-commit old public media cleanup failed (%s)", exc)

    await db.refresh(item)
    return Envelope(
        data=InvestorContentOut.model_validate(item),
        message=f"Visibility changed to {'private' if target_is_private else 'public'}.",
    )


@router.get(
    "/investor-content/{id}/download",
    dependencies=ADMIN_READ,
    summary="Admin authenticated download of an investor content document (public or private)",
)
async def download_investor_content_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
) -> FileResponse:
    item = (await db.execute(select(InvestorContent).where(InvestorContent.id == id))).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor content not found.")

    if item.is_private:
        if not item.storage_key:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No document file associated with this record.")
        path = resolve_storage_path(item.storage_key)
    else:
        if not item.document_url:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No document file associated with this record.")
        name = Path(item.document_url).name
        media_dir = get_public_media_dir()
        path = (media_dir / name).resolve()
        if path.parent != media_dir:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invalid document path.")

    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document file not found on disk.")

    filename = item.document_filename or f"investor_content_{item.id}.pdf"
    if not filename.lower().endswith(".pdf"):
        filename += ".pdf"
    headers = {
        "Cache-Control": "private, no-store, must-revalidate",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
    }
    return FileResponse(
        path,
        media_type="application/pdf",
        filename=filename,
        content_disposition_type="attachment",
        headers=headers,
    )


# ==============================================================================
# 2. Services Management
# ==============================================================================

@router.get(
    "/services",
    response_model=Envelope[list[ServiceOut]],
    dependencies=SUPER_READ,
    summary="List all services (active and inactive)",
)
async def list_services_admin(db: Db) -> Envelope[list[ServiceOut]]:
    stmt = select(ServiceItem).order_by(ServiceItem.display_order.asc(), ServiceItem.created_at.asc())
    rows = (await db.execute(stmt)).scalars().all()
    return Envelope(data=[ServiceOut.model_validate(r) for r in rows])


@router.post(
    "/services",
    response_model=Envelope[ServiceOut],
    status_code=status.HTTP_201_CREATED,
    dependencies=SUPER_WRITE,
    summary="Create a new commercial service",
)
async def create_service_admin(
    payload: ServiceCreateIn,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[ServiceOut]:
    slug = re.sub(r"[^a-z0-9\-]", "", payload.id.lower().strip().replace(" ", "-"))
    existing = (await db.execute(select(ServiceItem).where(or_(ServiceItem.id == slug, ServiceItem.code == payload.code.strip())))).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A service with this ID or Code already exists.")

    service = ServiceItem(
        id=slug,
        code=payload.code.strip().upper(),
        name=payload.name.strip(),
        sector=payload.sector.strip(),
        accent_color=payload.accent_color.strip(),
        image=payload.image,
        images=payload.images,
        description=payload.description.strip(),
        scope_focus=payload.scope_focus.strip() if payload.scope_focus else None,
        highlights=payload.highlights,
        capabilities=payload.capabilities,
        product_offerings=payload.product_offerings,
        packaging_options=payload.packaging_options,
        specifications=payload.specifications,
        target_customers=payload.target_customers,
        applications=payload.applications,
        documents=payload.documents,
        display_order=payload.display_order,
        is_active=payload.is_active,
    )
    db.add(service)
    await db.commit()
    await db.refresh(service)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="SERVICE_CREATED",
        entity_table="services",
        entity_id=admin.id,
        old_state=None,
        new_state={"id": service.id, "name": service.name, "code": service.code},
        request=request,
    )
    await db.commit()
    return Envelope(data=ServiceOut.model_validate(service), message="Service created successfully.")


@router.get(
    "/services/{id}",
    response_model=Envelope[ServiceOut],
    dependencies=SUPER_READ,
    summary="Get single service detail",
)
async def get_service_admin(id: str, db: Db) -> Envelope[ServiceOut]:
    service = (await db.execute(select(ServiceItem).where(ServiceItem.id == id.strip()))).scalar_one_or_none()
    if not service:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service not found.")
    return Envelope(data=ServiceOut.model_validate(service))


@router.put(
    "/services/{id}",
    response_model=Envelope[ServiceOut],
    dependencies=SUPER_WRITE,
    summary="Update an existing service",
)
async def update_service_admin(
    id: str,
    payload: ServiceUpdateIn,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[ServiceOut]:
    service = (await db.execute(select(ServiceItem).where(ServiceItem.id == id.strip()))).scalar_one_or_none()
    if not service:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service not found.")

    old_state = {"id": service.id, "name": service.name, "is_active": service.is_active}

    if payload.name is not None:
        service.name = payload.name.strip()
    if payload.sector is not None:
        service.sector = payload.sector.strip()
    if payload.accent_color is not None:
        service.accent_color = payload.accent_color.strip()
    if payload.image is not None:
        service.image = payload.image
    if payload.images is not None:
        service.images = payload.images
    if payload.description is not None:
        service.description = payload.description.strip()
    if payload.scope_focus is not None:
        service.scope_focus = payload.scope_focus.strip()
    if payload.highlights is not None:
        service.highlights = payload.highlights
    if payload.capabilities is not None:
        service.capabilities = payload.capabilities
    if payload.product_offerings is not None:
        service.product_offerings = payload.product_offerings
    if payload.packaging_options is not None:
        service.packaging_options = payload.packaging_options
    if payload.specifications is not None:
        service.specifications = payload.specifications
    if payload.target_customers is not None:
        service.target_customers = payload.target_customers
    if payload.applications is not None:
        service.applications = payload.applications
    if payload.documents is not None:
        service.documents = payload.documents
    if payload.display_order is not None:
        service.display_order = payload.display_order
    if payload.is_active is not None:
        service.is_active = payload.is_active

    service.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(service)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="SERVICE_UPDATED",
        entity_table="services",
        entity_id=admin.id,
        old_state=old_state,
        new_state={"id": service.id, "name": service.name, "is_active": service.is_active},
        request=request,
    )
    await db.commit()
    return Envelope(data=ServiceOut.model_validate(service), message="Service updated successfully.")


@router.delete(
    "/services/{id}",
    response_model=Envelope[dict[str, Any]],
    dependencies=SUPER_WRITE,
    summary="Delete or deactivate service with confirmation",
)
async def delete_service_admin(
    id: str,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[dict[str, Any]]:
    service = (await db.execute(select(ServiceItem).where(ServiceItem.id == id.strip()))).scalar_one_or_none()
    if not service:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service not found.")

    # Guard core approved divisions from deletion
    if service.id in PROTECTED_SERVICE_IDS:
        service.is_active = False
        service.updated_at = datetime.now(UTC)
        await db.commit()
        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="SERVICE_DEACTIVATED_CORE_PROTECTED",
            entity_table="services",
            entity_id=admin.id,
            old_state=None,
            new_state={"id": service.id, "action": "deactivated_protected"},
            request=request,
        )
        await db.commit()
        return Envelope(
            data={"id": service.id, "is_active": False},
            message="Core approved service division deactivated rather than permanently purged to safeguard historical audit trails.",
        )

    del_info = {"id": service.id, "name": service.name}
    await db.delete(service)
    await db.commit()

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="SERVICE_DELETED",
        entity_table="services",
        entity_id=admin.id,
        old_state=del_info,
        new_state=None,
        request=request,
    )
    await db.commit()
    return Envelope(data={"deleted": True, "id": id}, message="Service deleted successfully.")


# ==============================================================================
# 3. Company Management
# ==============================================================================

@router.get(
    "/company/profile",
    response_model=Envelope[AdminCompanySettingOut],
    dependencies=SUPER_READ,
    summary="Get complete company configuration",
)
async def get_company_profile(db: Db) -> Envelope[AdminCompanySettingOut]:
    setting = (await db.execute(select(CompanySetting).where(CompanySetting.id == 1))).scalar_one_or_none()
    if not setting:
        setting = CompanySetting(id=1)
        db.add(setting)
        await db.commit()
        await db.refresh(setting)
    return Envelope(data=AdminCompanySettingOut.model_validate(setting))


@router.put(
    "/company/profile",
    response_model=Envelope[AdminCompanySettingOut],
    dependencies=SUPER_WRITE,
    summary="Update company profile, contact details, registration, or media",
)
async def update_company_profile(
    payload: CompanySettingUpdateIn,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[AdminCompanySettingOut]:
    setting = (await db.execute(select(CompanySetting).where(CompanySetting.id == 1))).scalar_one_or_none()
    if not setting:
        setting = CompanySetting(id=1)
        db.add(setting)

    old_state = {"legal_name": setting.legal_name, "registration_number": setting.registration_number}

    if payload.legal_name is not None:
        setting.legal_name = payload.legal_name.strip()
    if payload.registration_number is not None:
        setting.registration_number = payload.registration_number.strip()
    if payload.description is not None:
        setting.description = payload.description.strip()
    if payload.about is not None:
        setting.about = payload.about.strip()
    if payload.mission is not None:
        setting.mission = payload.mission.strip()
    if payload.vision is not None:
        setting.vision = payload.vision.strip()
    if payload.core_values is not None:
        setting.core_values = payload.core_values
    if payload.registered_address is not None:
        setting.registered_address = payload.registered_address.strip()
    if payload.office_address is not None:
        setting.office_address = payload.office_address.strip()
    if payload.corporate_email is not None:
        setting.corporate_email = payload.corporate_email.strip()
    if payload.telephone is not None:
        setting.telephone = payload.telephone.strip()
    if payload.other_contacts is not None:
        setting.other_contacts = payload.other_contacts
    if payload.website is not None:
        setting.website = payload.website.strip()
    if payload.enquiry_contact is not None:
        setting.enquiry_contact = payload.enquiry_contact
    if payload.incorporation_details is not None:
        setting.incorporation_details = payload.incorporation_details.strip()
    if payload.media is not None:
        # Preserve existing keys (e.g. profile_pdf_*) while updating new media settings
        merged_media = dict(setting.media or {})
        merged_media.update(payload.media)
        setting.media = merged_media

    setting.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(setting)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="COMPANY_PROFILE_UPDATED",
        entity_table="company_settings",
        entity_id=admin.id,
        old_state=old_state,
        new_state={"legal_name": setting.legal_name, "corporate_email": setting.corporate_email},
        request=request,
    )
    await db.commit()
    return Envelope(data=AdminCompanySettingOut.model_validate(setting), message="Company information updated successfully.")


@router.post(
    "/company/profile-pdf",
    response_model=Envelope[AdminCompanySettingOut],
    dependencies=SUPER_WRITE,
    summary="Upload or replace corporate profile PDF in private storage",
)
async def upload_company_profile_pdf_admin(
    request: Request,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    filename: str = Query(default="company_profile.pdf", min_length=1, max_length=255),
) -> Envelope[AdminCompanySettingOut]:
    setting = (await db.execute(select(CompanySetting).where(CompanySetting.id == 1))).scalar_one_or_none()
    if not setting:
        setting = CompanySetting(id=1)
        db.add(setting)

    content, actual_filename = await _extract_upload_content_and_filename(request, filename)
    safe_doc_name = sanitize_filename(actual_filename)

    storage_key, _content_type, size, _sha256 = await store_private_pdf(content)
    old_storage_key = (setting.media or {}).get("profile_pdf_key")

    commit_succeeded = False
    try:
        media = dict(setting.media or {})
        media["profile_pdf_key"] = storage_key
        media["profile_pdf_filename"] = safe_doc_name
        media["profile_pdf_size"] = size
        media["profile_pdf_updated_at"] = datetime.now(UTC).isoformat()
        media["profile_pdf_url"] = "/api/v1/admin/company/profile-pdf/download"
        setting.media = media
        setting.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="COMPANY_PROFILE_PDF_REPLACED" if old_storage_key else "COMPANY_PROFILE_PDF_UPLOADED",
            entity_table="company_settings",
            entity_id=admin.id,
            old_state={"profile_pdf_key": old_storage_key},
            new_state={"profile_pdf_key": storage_key, "filename": safe_doc_name, "size_bytes": size},
            request=request,
        )
        await db.commit()
        commit_succeeded = True
    except Exception:
        await db.rollback()
        if not commit_succeeded:
            await reconcile_new_file_on_commit_failure(
                storage_key,
                _check_company_pdf_ref,
            )
        raise

    if old_storage_key and old_storage_key != storage_key:
        try:
            remove_stored_file(old_storage_key)
        except Exception as exc:
            logger.error("Post-commit old company PDF cleanup failed (%s)", exc)

    await db.refresh(setting)
    return Envelope(data=AdminCompanySettingOut.model_validate(setting), message="Company profile PDF uploaded successfully.")


@router.get(
    "/company/profile-pdf/download",
    dependencies=ADMIN_READ,
    summary="Download corporate profile PDF from private document storage",
)
async def download_company_profile_pdf_admin(db: Db) -> FileResponse:
    setting = (await db.execute(select(CompanySetting).where(CompanySetting.id == 1))).scalar_one_or_none()
    if not setting or not setting.media or not setting.media.get("profile_pdf_key"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company profile PDF not found.")

    storage_key = setting.media["profile_pdf_key"]
    path = resolve_storage_path(storage_key)
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="PDF file not found on disk.")

    raw_filename = setting.media.get("profile_pdf_filename") or "company_profile.pdf"
    safe_filename = sanitize_filename(raw_filename)

    return FileResponse(
        path=path,
        media_type="application/pdf",
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
            "Content-Disposition": f'attachment; filename="{safe_filename}"',
        },
    )


@router.delete(
    "/company/profile-pdf",
    response_model=Envelope[AdminCompanySettingOut],
    dependencies=SUPER_WRITE,
    summary="Detach and remove company profile PDF from private storage",
)
async def detach_company_profile_pdf_admin(
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[AdminCompanySettingOut]:
    setting = (await db.execute(select(CompanySetting).where(CompanySetting.id == 1))).scalar_one_or_none()
    if not setting or not setting.media or not setting.media.get("profile_pdf_key"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No company profile PDF attached.")

    old_storage_key = setting.media.get("profile_pdf_key")
    try:
        media = dict(setting.media or {})
        media.pop("profile_pdf_key", None)
        media.pop("profile_pdf_filename", None)
        media.pop("profile_pdf_size", None)
        media.pop("profile_pdf_updated_at", None)
        media.pop("profile_pdf_url", None)
        setting.media = media
        setting.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="COMPANY_PROFILE_PDF_DETACHED",
            entity_table="company_settings",
            entity_id=admin.id,
            old_state={"profile_pdf_key": old_storage_key},
            new_state={"profile_pdf_key": None},
            request=request,
        )
        await db.commit()
    except Exception:
        await db.rollback()
        raise

    if old_storage_key:
        try:
            remove_stored_file(old_storage_key)
        except Exception as exc:
            logger.error("Post-commit detach company PDF cleanup failed (%s)", exc)

    await db.refresh(setting)
    return Envelope(data=AdminCompanySettingOut.model_validate(setting), message="Company profile PDF detached successfully.")


# ==============================================================================
# 4. Directors & Leadership Management
# ==============================================================================

@router.get(
    "/company/directors",
    response_model=Envelope[list[AdminDirectorOut]],
    dependencies=SUPER_READ,
    summary="List all company directors and leadership members",
)
async def list_directors_admin(db: Db) -> Envelope[list[AdminDirectorOut]]:
    stmt = select(Director).order_by(Director.display_order.asc(), Director.created_at.asc())
    rows = (await db.execute(stmt)).scalars().all()
    return Envelope(data=[AdminDirectorOut.model_validate(r) for r in rows])


@router.post(
    "/company/directors",
    response_model=Envelope[AdminDirectorOut],
    status_code=status.HTTP_201_CREATED,
    dependencies=SUPER_WRITE,
    summary="Add a new director or leadership member",
)
async def create_director_admin(
    payload: DirectorCreateIn,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[AdminDirectorOut]:
    director = Director(
        full_name=payload.full_name.strip(),
        designation=payload.designation.strip(),
        category=payload.category.strip(),
        photo_url=payload.photo_url,
        bio=payload.bio.strip(),
        experience=payload.experience.strip() if payload.experience else None,
        linkedin_url=payload.linkedin_url.strip() if payload.linkedin_url else None,
        display_order=payload.display_order,
        is_active=payload.is_active,
    )
    db.add(director)
    await db.commit()
    await db.refresh(director)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="DIRECTOR_CREATED",
        entity_table="directors",
        entity_id=director.id,
        old_state=None,
        new_state={"full_name": director.full_name, "designation": director.designation},
        request=request,
    )
    await db.commit()
    return Envelope(data=AdminDirectorOut.model_validate(director), message="Director added successfully.")


@router.get(
    "/company/directors/{id}",
    response_model=Envelope[AdminDirectorOut],
    dependencies=SUPER_READ,
    summary="Get single director details",
)
async def get_director_admin(id: UUID, db: Db) -> Envelope[AdminDirectorOut]:
    director = (await db.execute(select(Director).where(Director.id == id))).scalar_one_or_none()
    if not director:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Director not found.")
    return Envelope(data=AdminDirectorOut.model_validate(director))


@router.put(
    "/company/directors/{id}",
    response_model=Envelope[AdminDirectorOut],
    dependencies=SUPER_WRITE,
    summary="Update director details",
)
async def update_director_admin(
    id: UUID,
    payload: DirectorUpdateIn,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[AdminDirectorOut]:
    director = (await db.execute(select(Director).where(Director.id == id))).scalar_one_or_none()
    if not director:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Director not found.")

    old_state = {"full_name": director.full_name, "designation": director.designation}

    if payload.full_name is not None:
        director.full_name = payload.full_name.strip()
    if payload.designation is not None:
        director.designation = payload.designation.strip()
    if payload.category is not None:
        director.category = payload.category.strip()
    if payload.photo_url is not None:
        director.photo_url = payload.photo_url
    if payload.bio is not None:
        director.bio = payload.bio.strip()
    if payload.experience is not None:
        director.experience = payload.experience.strip()
    if payload.linkedin_url is not None:
        director.linkedin_url = payload.linkedin_url.strip()
    if payload.display_order is not None:
        director.display_order = payload.display_order
    if payload.is_active is not None:
        director.is_active = payload.is_active

    director.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(director)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="DIRECTOR_UPDATED",
        entity_table="directors",
        entity_id=director.id,
        old_state=old_state,
        new_state={"full_name": director.full_name, "designation": director.designation},
        request=request,
    )
    await db.commit()
    return Envelope(data=AdminDirectorOut.model_validate(director), message="Director updated successfully.")


@router.delete(
    "/company/directors/{id}",
    response_model=Envelope[dict[str, Any]],
    dependencies=SUPER_WRITE,
    summary="Delete director record with confirmation",
)
async def delete_director_admin(
    id: UUID,
    db: Db,
    admin: Admin,
    request: Request,
) -> Envelope[dict[str, Any]]:
    director = (await db.execute(select(Director).where(Director.id == id))).scalar_one_or_none()
    if not director:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Director not found.")

    old_storage_key = director.photo_storage_key
    del_info = {"id": str(director.id), "full_name": director.full_name}
    await db.delete(director)
    await db.commit()

    if old_storage_key:
        remove_stored_file(old_storage_key)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="DIRECTOR_DELETED",
        entity_table="directors",
        entity_id=id,
        old_state=del_info,
        new_state=None,
        request=request,
    )
    await db.commit()
    return Envelope(data={"deleted": True, "id": str(id)}, message="Director deleted successfully.")


@router.post(
    "/directors/{id}/photo",
    response_model=Envelope[AdminDirectorOut],
    dependencies=SUPER_WRITE,
    summary="Upload or replace director photograph in private document storage",
)
@router.post(
    "/company/directors/{id}/photo",
    response_model=Envelope[AdminDirectorOut],
    dependencies=SUPER_WRITE,
    include_in_schema=False,
)
async def upload_director_photo_admin(
    id: UUID,
    request: Request,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    filename: str = Query(default="photo.png", min_length=1, max_length=255),
) -> Envelope[AdminDirectorOut]:
    director = (await db.execute(select(Director).where(Director.id == id))).scalar_one_or_none()
    if not director:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Director not found.")

    content, actual_filename = await _extract_upload_content_and_filename(request, filename)
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    clean_bytes, ext, _mime_type = validate_and_transcode_image(content)
    storage_key, _, size = store_private_image(clean_bytes, ext)
    old_storage_key = director.photo_storage_key

    commit_succeeded = False
    try:
        director.photo_storage_key = storage_key
        director.photo_url = f"/api/v1/admin/directors/{director.id}/photo"
        director.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="DIRECTOR_PHOTO_REPLACED" if old_storage_key else "DIRECTOR_PHOTO_UPLOADED",
            entity_table="directors",
            entity_id=director.id,
            old_state={"photo_storage_key": old_storage_key},
            new_state={"photo_storage_key": storage_key, "filename": actual_filename, "size_bytes": size},
            request=request,
        )
        await db.commit()
        commit_succeeded = True
    except Exception:
        await db.rollback()
        if not commit_succeeded:
            await reconcile_new_file_on_commit_failure(
                storage_key,
                _check_director_photo_ref,
            )
        raise

    if old_storage_key and old_storage_key != storage_key:
        try:
            remove_stored_file(old_storage_key)
        except Exception as exc:
            logger.error("Post-commit old director photo cleanup failed (%s)", exc)

    await db.refresh(director)
    return Envelope(data=AdminDirectorOut.model_validate(director), message="Director photo uploaded successfully.")


@router.get(
    "/directors/{id}/photo",
    dependencies=ADMIN_READ,
    summary="Download or view director photograph from private storage",
)
@router.get(
    "/company/directors/{id}/photo",
    dependencies=ADMIN_READ,
    include_in_schema=False,
)
async def get_director_photo_admin(id: UUID, db: Db) -> FileResponse:
    director = (await db.execute(select(Director).where(Director.id == id))).scalar_one_or_none()
    if not director or not director.photo_storage_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Director photo not found.")

    path = resolve_storage_path(director.photo_storage_key)
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Photo file not found on disk.")

    ext = path.suffix.lower()
    media_type = "image/png" if ext == ".png" else ("image/jpeg" if ext in (".jpg", ".jpeg") else "image/webp")
    safe_name = sanitize_filename(f"director_{director.id}_photo{ext}")

    return FileResponse(
        path=path,
        media_type=media_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
            "Content-Disposition": f'inline; filename="{safe_name}"',
        },
    )


@router.delete(
    "/directors/{id}/photo",
    response_model=Envelope[AdminDirectorOut],
    dependencies=SUPER_WRITE,
    summary="Detach and remove director photograph from private storage",
)
@router.delete(
    "/company/directors/{id}/photo",
    response_model=Envelope[AdminDirectorOut],
    dependencies=SUPER_WRITE,
    include_in_schema=False,
)
async def detach_director_photo_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[AdminDirectorOut]:
    director = (await db.execute(select(Director).where(Director.id == id))).scalar_one_or_none()
    if not director or not director.photo_storage_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Director has no photo attached.")

    old_storage_key = director.photo_storage_key
    try:
        director.photo_storage_key = None
        director.photo_url = None
        director.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="DIRECTOR_PHOTO_DETACHED",
            entity_table="directors",
            entity_id=director.id,
            old_state={"photo_storage_key": old_storage_key},
            new_state={"photo_storage_key": None},
            request=request,
        )
        await db.commit()
    except Exception:
        await db.rollback()
        raise

    if old_storage_key:
        try:
            remove_stored_file(old_storage_key)
        except Exception as exc:
            logger.error("Post-commit detach director photo cleanup failed (%s)", exc)

    await db.refresh(director)
    return Envelope(data=AdminDirectorOut.model_validate(director), message="Director photo detached successfully.")


# ==============================================================================
# 5. Secure Media Upload (Images & Documents)
# ==============================================================================

@router.post(
    "/media/upload",
    response_model=Envelope[MediaUploadOut],
    dependencies=SUPER_WRITE,
    summary="Upload public image (PNG, JPEG, WebP) with strict validation and sanitization",
)
async def upload_media_admin(
    request: Request,
    admin: AdminUser = Depends(get_current_user),
    filename: str = Query(default="upload.bin", min_length=1, max_length=255),
) -> Envelope[MediaUploadOut]:
    validate_request_origin(request)

    content, original_name = await _extract_upload_content_and_filename(request, filename)
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    # Image validation, decompression check, dimension check, and re-encoding
    clean_bytes, ext, expected_mime = validate_and_transcode_image(content)

    stored_filename, url, size = store_public_media(clean_bytes, ext)

    size_formatted = f"{size / 1024:.1f} KB" if size < 1024 * 1024 else f"{size / (1024 * 1024):.2f} MB"

    return Envelope(
        data=MediaUploadOut(
            url=url,
            filename=sanitize_filename(original_name),
            content_type=expected_mime,
            size_bytes=size,
            size_formatted=size_formatted,
        ),
        message="File uploaded successfully.",
    )


# ==============================================================================
# 6. Investor Comments Administration
# ==============================================================================


@router.get(
    "/investor-comments",
    response_model=Envelope[list[AdminInvestorCommentOut]],
    dependencies=ADMIN_READ,
    summary="List all investor inquiries and feedback",
)
async def list_investor_comments_admin(
    db: Db,
    status: str | None = Query(None, description="Filter by status: NEW, REVIEWED, REPLIED"),
    search: str | None = Query(None, description="Search subject, comment, or investor email/name"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
) -> Envelope[list[AdminInvestorCommentOut]]:
    stmt = (
        select(
            InvestorComment,
            PortalUser.email.label("investor_email"),
            PortalUser.full_name.label("investor_name"),
            PortalUser.company_name.label("investor_company"),
        )
        .join(PortalUser, InvestorComment.investor_id == PortalUser.id)
    )

    if status:
        stmt = stmt.where(InvestorComment.status == status.strip().upper())

    if search and search.strip():
        term = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                InvestorComment.subject.ilike(term),
                InvestorComment.comment.ilike(term),
                PortalUser.email.ilike(term),
                PortalUser.full_name.ilike(term),
                PortalUser.company_name.ilike(term),
            )
        )

    stmt = stmt.order_by(desc(InvestorComment.created_at)).offset(offset).limit(limit)
    res = await db.execute(stmt)
    rows = res.all()

    items = []
    for comment_obj, email, full_name, company in rows:
        name = full_name or company or email
        items.append(
            AdminInvestorCommentOut(
                id=comment_obj.id,
                investor_id=comment_obj.investor_id,
                investor_email=email,
                investor_name=name,
                subject=comment_obj.subject,
                comment=comment_obj.comment,
                status=comment_obj.status,
                admin_notes=comment_obj.admin_notes,
                created_at=comment_obj.created_at,
                updated_at=comment_obj.updated_at,
            )
        )

    return Envelope(data=items)


@router.patch(
    "/investor-comments/{comment_id}/status",
    response_model=Envelope[AdminInvestorCommentOut],
    dependencies=ADMIN_WRITE,
    summary="Update investor comment review status and admin internal notes",
)
async def update_investor_comment_status_admin(
    comment_id: UUID,
    payload: AdminInvestorCommentUpdate,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[AdminInvestorCommentOut]:
    stmt = (
        select(
            InvestorComment,
            PortalUser.email.label("investor_email"),
            PortalUser.full_name.label("investor_name"),
            PortalUser.company_name.label("investor_company"),
        )
        .join(PortalUser, InvestorComment.investor_id == PortalUser.id)
        .where(InvestorComment.id == comment_id)
    )
    res = await db.execute(stmt)
    row = res.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor comment not found.")

    comment_obj, email, full_name, company = row
    old_state = {"status": comment_obj.status, "admin_notes": comment_obj.admin_notes}

    if payload.status is not None:
        comment_obj.status = payload.status
    if payload.admin_notes is not None:
        comment_obj.admin_notes = payload.admin_notes

    comment_obj.updated_at = datetime.now(UTC)
    await db.flush()

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_COMMENT_STATUS_UPDATED",
        entity_table="investor_comments",
        entity_id=comment_obj.id,
        old_state=old_state,
        new_state={"status": comment_obj.status, "admin_notes": comment_obj.admin_notes},
        request=request,
    )
    await db.commit()
    await db.refresh(comment_obj)

    name = full_name or company or email
    out = AdminInvestorCommentOut(
        id=comment_obj.id,
        investor_id=comment_obj.investor_id,
        investor_email=email,
        investor_name=name,
        subject=comment_obj.subject,
        comment=comment_obj.comment,
        status=comment_obj.status,
        admin_notes=comment_obj.admin_notes,
        created_at=comment_obj.created_at,
        updated_at=comment_obj.updated_at,
    )
    return Envelope(data=out, message="Investor comment updated successfully.")


# ==============================================================================
# 7. Investor Selection & Investor-Specific Kit / Dividend Management
# ==============================================================================

class InvestorOptionOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    company_name: str | None = None
    is_active: bool


@router.get(
    "/investors",
    response_model=Envelope[list[InvestorOptionOut]],
    dependencies=ADMIN_READ,
    summary="List registered investors for admin management selector",
)
async def list_investors_admin(
    db: Db,
    search: str | None = Query(None, description="Search by name, email, or company"),
) -> Envelope[list[InvestorOptionOut]]:
    stmt = select(PortalUser).where(PortalUser.role == "INVESTOR").order_by(PortalUser.full_name.asc(), PortalUser.email.asc())
    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(PortalUser.full_name).like(term),
                func.lower(PortalUser.email).like(term),
                func.lower(PortalUser.company_name).like(term),
            )
        )
    rows = (await db.execute(stmt)).scalars().all()
    items = [
        InvestorOptionOut(
            id=u.id,
            email=u.email,
            full_name=u.full_name,
            company_name=u.company_name,
            is_active=u.is_active,
        )
        for u in rows
    ]
    return Envelope(data=items)


# --- Investor Kit Documents ---

@router.get(
    "/investors/{investor_id}/kit-documents",
    response_model=Envelope[list[InvestorKitDocumentOut]],
    dependencies=ADMIN_READ,
    summary="List all Investor Kit documents assigned to a specific investor",
)
async def list_investor_kit_documents_admin(
    investor_id: UUID,
    db: Db,
) -> Envelope[list[InvestorKitDocumentOut]]:
    investor = (await db.execute(select(PortalUser).where(PortalUser.id == investor_id, PortalUser.role == "INVESTOR"))).scalar_one_or_none()
    if not investor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor not found.")

    stmt = (
        select(InvestorKitDocument)
        .where(InvestorKitDocument.investor_id == investor_id)
        .order_by(InvestorKitDocument.financial_year.desc().nullslast(), InvestorKitDocument.display_order.asc(), InvestorKitDocument.created_at.desc())
    )
    rows = (await db.execute(stmt)).scalars().all()
    return Envelope(data=[InvestorKitDocumentOut.model_validate(r) for r in rows])


@router.post(
    "/investors/{investor_id}/kit-documents",
    response_model=Envelope[InvestorKitDocumentOut],
    status_code=status.HTTP_201_CREATED,
    dependencies=ADMIN_WRITE,
    summary="Assign a new Investor Kit document to a specific investor",
)
async def create_investor_kit_document_admin(
    investor_id: UUID,
    payload: InvestorKitDocumentCreateIn,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[InvestorKitDocumentOut]:
    investor = (await db.execute(select(PortalUser).where(PortalUser.id == investor_id, PortalUser.role == "INVESTOR"))).scalar_one_or_none()
    if not investor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor not found.")

    now = datetime.now(UTC)
    doc = InvestorKitDocument(
        investor_id=investor.id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        category=payload.category.strip() if payload.category else "Investor Pack",
        financial_year=payload.financial_year,
        document_url=payload.document_url.strip() if payload.document_url else None,
        document_filename=payload.document_filename.strip() if payload.document_filename else None,
        document_size=payload.document_size.strip() if payload.document_size else None,
        is_published=payload.is_published,
        published_at=now if payload.is_published else None,
        display_order=payload.display_order,
        created_by_admin_id=admin.id,
    )
    db.add(doc)
    await db.flush()

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_KIT_DOCUMENT_CREATED",
        entity_table="investor_kit_documents",
        entity_id=doc.id,
        old_state=None,
        new_state={"investor_id": str(investor.id), "title": doc.title, "financial_year": doc.financial_year},
        request=request,
    )
    await db.commit()
    await db.refresh(doc)
    return Envelope(data=InvestorKitDocumentOut.model_validate(doc), message="Investor Kit document created successfully.")


@router.post(
    "/investors/{investor_id}/kit-documents/upload",
    response_model=Envelope[InvestorKitDocumentOut],
    status_code=status.HTTP_201_CREATED,
    dependencies=ADMIN_WRITE,
    summary="Upload a file and create an Investor Kit document in private storage",
)
async def upload_investor_kit_document_file_admin(
    investor_id: UUID,
    request: Request,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    title: str = Query(min_length=1, max_length=200),
    filename: str = Query(min_length=1, max_length=255),
    category: str = Query(default="Investor Pack"),
    financial_year: int | None = Query(default=None),
) -> Envelope[InvestorKitDocumentOut]:
    investor = (await db.execute(select(PortalUser).where(PortalUser.id == investor_id, PortalUser.role == "INVESTOR"))).scalar_one_or_none()
    if not investor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor not found.")

    storage_key, content_type, size, sha256 = await store_upload(request)
    now = datetime.now(UTC)
    doc_id = secrets.token_hex(16)
    import uuid as _uuid
    actual_uuid = _uuid.UUID(doc_id)
    doc = InvestorKitDocument(
        id=actual_uuid,
        investor_id=investor.id,
        title=title.strip(),
        category=category.strip() if category else "Investor Pack",
        financial_year=financial_year,
        document_url=f"/api/v1/investor/kit-documents/{actual_uuid}/download",
        document_filename=filename.strip(),
        document_size=f"{size // 1024} KB" if size >= 1024 else f"{size} B",
        storage_key=storage_key,
        is_published=True,
        published_at=now,
        created_by_admin_id=admin.id,
    )
    db.add(doc)
    try:
        await db.flush()
        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="INVESTOR_KIT_DOCUMENT_UPLOADED",
            entity_table="investor_kit_documents",
            entity_id=doc.id,
            old_state=None,
            new_state={"investor_id": str(investor.id), "title": doc.title, "storage_key": storage_key, "size_bytes": size},
            request=request,
        )
        await db.commit()
    except Exception:
        await db.rollback()
        remove_stored_file(storage_key)
        raise

    await db.refresh(doc)
    return Envelope(data=InvestorKitDocumentOut.model_validate(doc), message="Investor Kit document uploaded securely.")


@router.get(
    "/kit-documents/{id}",
    response_model=Envelope[InvestorKitDocumentOut],
    dependencies=ADMIN_READ,
    summary="Get a specific Investor Kit document by ID",
)
async def get_investor_kit_document_by_id_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
) -> Envelope[InvestorKitDocumentOut]:
    doc = (await db.execute(select(InvestorKitDocument).where(InvestorKitDocument.id == id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor Kit document not found.")
    return Envelope(data=InvestorKitDocumentOut.model_validate(doc))


@router.put(
    "/kit-documents/{id}",
    response_model=Envelope[InvestorKitDocumentOut],
    dependencies=ADMIN_WRITE,
    summary="Update an existing Investor Kit document",
)
@router.patch(
    "/kit-documents/{id}",
    response_model=Envelope[InvestorKitDocumentOut],
    dependencies=ADMIN_WRITE,
    summary="Update an existing Investor Kit document",
)
async def update_investor_kit_document_admin(
    id: UUID,
    payload: InvestorKitDocumentUpdateIn,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[InvestorKitDocumentOut]:
    doc = (await db.execute(select(InvestorKitDocument).where(InvestorKitDocument.id == id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor Kit document not found.")

    old_state = {
        "title": doc.title,
        "description": doc.description,
        "category": doc.category,
        "financial_year": doc.financial_year,
        "investor_id": str(doc.investor_id),
    }
    changes = payload.model_dump(exclude_unset=True)

    if "investor_id" in changes and changes["investor_id"] is not None:
        if changes["investor_id"] != doc.investor_id:
            target_investor = (
                await db.execute(
                    select(PortalUser).where(
                        PortalUser.id == changes["investor_id"],
                        PortalUser.role == "INVESTOR",
                    )
                )
            ).scalar_one_or_none()
            if not target_investor:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Target investor account not found or is not an investor.",
                )
            doc.investor_id = changes["investor_id"]

    if "title" in changes and changes["title"] is not None:
        doc.title = changes["title"].strip()
    if "description" in changes:
        doc.description = changes["description"].strip() if changes["description"] else None
    if "category" in changes and changes["category"] is not None:
        doc.category = changes["category"].strip()
    if "financial_year" in changes:
        doc.financial_year = changes["financial_year"]
    if "document_url" in changes:
        doc.document_url = changes["document_url"].strip() if changes["document_url"] else None
    if "document_filename" in changes:
        doc.document_filename = changes["document_filename"].strip() if changes["document_filename"] else None
    if "document_size" in changes:
        doc.document_size = changes["document_size"].strip() if changes["document_size"] else None
    if "is_published" in changes and changes["is_published"] is not None:
        doc.is_published = changes["is_published"]
        if doc.is_published and not doc.published_at:
            doc.published_at = datetime.now(UTC)
    if "display_order" in changes and changes["display_order"] is not None:
        doc.display_order = changes["display_order"]

    doc.updated_at = datetime.now(UTC)
    await db.flush()

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_KIT_DOCUMENT_UPDATED",
        entity_table="investor_kit_documents",
        entity_id=doc.id,
        old_state=old_state,
        new_state={
            "title": doc.title,
            "category": doc.category,
            "financial_year": doc.financial_year,
            "investor_id": str(doc.investor_id),
        },
        request=request,
    )
    await db.commit()
    await db.refresh(doc)
    return Envelope(data=InvestorKitDocumentOut.model_validate(doc), message="Investor Kit document updated successfully.")


@router.delete(
    "/kit-documents/{id}",
    response_model=Envelope[dict[str, bool]],
    dependencies=ADMIN_WRITE,
    summary="Delete an Investor Kit document",
)
async def delete_investor_kit_document_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[dict[str, bool]]:
    doc = (await db.execute(select(InvestorKitDocument).where(InvestorKitDocument.id == id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor Kit document not found.")

    old_state = {"investor_id": str(doc.investor_id), "title": doc.title}
    storage_key_to_delete = doc.storage_key
    await db.delete(doc)
    await db.flush()

    if storage_key_to_delete:
        remove_stored_file(storage_key_to_delete)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_KIT_DOCUMENT_DELETED",
        entity_table="investor_kit_documents",
        entity_id=id,
        old_state=old_state,
        new_state=None,
        request=request,
    )
    await db.commit()
    return Envelope(data={"deleted": True}, message="Investor Kit document deleted successfully.")


@router.post(
    "/kit-documents/{id}/upload",
    response_model=Envelope[InvestorKitDocumentOut],
    dependencies=ADMIN_WRITE,
    summary="Upload or replace an Investor Kit document file in private storage",
)
async def upload_investor_kit_document_file_replace_admin(
    id: UUID,
    request: Request,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    filename: str = Query(min_length=1, max_length=255),
) -> Envelope[InvestorKitDocumentOut]:
    doc = (await db.execute(select(InvestorKitDocument).where(InvestorKitDocument.id == id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor Kit document not found.")

    storage_key, content_type, size, sha256 = await store_upload(request)
    old_storage_key = doc.storage_key
    old_filename = doc.document_filename
    try:
        doc.storage_key = storage_key
        doc.document_filename = filename.strip()
        doc.document_size = f"{size // 1024} KB" if size >= 1024 else f"{size} B"
        doc.document_url = f"/api/v1/investor/kit-documents/{doc.id}/download"
        doc.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="INVESTOR_KIT_DOCUMENT_REPLACED",
            entity_table="investor_kit_documents",
            entity_id=doc.id,
            old_state={"storage_key": old_storage_key, "filename": old_filename},
            new_state={"storage_key": storage_key, "filename": filename.strip(), "size_bytes": size},
            request=request,
        )
        await db.commit()
    except Exception:
        await db.rollback()
        remove_stored_file(storage_key)
        raise

    if old_storage_key and old_storage_key != storage_key:
        remove_stored_file(old_storage_key)

    await db.refresh(doc)
    return Envelope(data=InvestorKitDocumentOut.model_validate(doc), message="Investor Kit document file updated successfully.")


@router.get(
    "/kit-documents/{id}/download",
    dependencies=ADMIN_READ,
    summary="Admin authenticated download of an Investor Kit document",
)
async def download_kit_document_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
) -> Response:
    doc = (await db.execute(select(InvestorKitDocument).where(InvestorKitDocument.id == id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor Kit document not found.")
    filename = doc.document_filename or f"investor_kit_{doc.title}.pdf"
    if not filename.lower().endswith(".pdf"):
        filename += ".pdf"
    headers = {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
        "Content-Disposition": f'attachment; filename="{filename}"',
    }
    if doc.storage_key:
        path = resolve_storage_path(doc.storage_key)
        if path.is_file():
            return FileResponse(path, media_type="application/pdf", filename=filename, content_disposition_type="attachment", headers=headers)
    pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"
    return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)


@router.patch(
    "/kit-documents/{id}/publish",
    response_model=Envelope[InvestorKitDocumentOut],
    dependencies=ADMIN_WRITE,
    summary="Toggle publish state of an Investor Kit document",
)
async def toggle_publish_investor_kit_document_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[InvestorKitDocumentOut]:
    doc = (await db.execute(select(InvestorKitDocument).where(InvestorKitDocument.id == id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor Kit document not found.")

    old_pub = doc.is_published
    doc.is_published = not old_pub
    if doc.is_published:
        doc.published_at = datetime.now(UTC)
    doc.updated_at = datetime.now(UTC)
    await db.flush()

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_KIT_DOCUMENT_PUBLISHED" if doc.is_published else "INVESTOR_KIT_DOCUMENT_UNPUBLISHED",
        entity_table="investor_kit_documents",
        entity_id=doc.id,
        old_state={"is_published": old_pub},
        new_state={"is_published": doc.is_published},
        request=request,
    )
    await db.commit()
    await db.refresh(doc)
    return Envelope(data=InvestorKitDocumentOut.model_validate(doc))


# --- Investor Dividends ---

@router.get(
    "/investors/{investor_id}/dividends",
    response_model=Envelope[list[InvestorDividendOut]],
    dependencies=ADMIN_READ,
    summary="List all dividend records assigned to a specific investor",
)
async def list_investor_dividends_admin(
    investor_id: UUID,
    db: Db,
) -> Envelope[list[InvestorDividendOut]]:
    investor = (await db.execute(select(PortalUser).where(PortalUser.id == investor_id, PortalUser.role == "INVESTOR"))).scalar_one_or_none()
    if not investor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor not found.")

    stmt = (
        select(InvestorDividend)
        .where(InvestorDividend.investor_id == investor_id)
        .order_by(InvestorDividend.financial_year.desc(), InvestorDividend.payment_date.desc().nullslast(), InvestorDividend.display_order.asc())
    )
    rows = (await db.execute(stmt)).scalars().all()
    return Envelope(data=[InvestorDividendOut.model_validate(r) for r in rows])


@router.post(
    "/investors/{investor_id}/dividends",
    response_model=Envelope[InvestorDividendOut],
    status_code=status.HTTP_201_CREATED,
    dependencies=ADMIN_WRITE,
    summary="Create a new dividend record for a specific investor",
)
async def create_investor_dividend_admin(
    investor_id: UUID,
    payload: InvestorDividendCreateIn,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[InvestorDividendOut]:
    investor = (await db.execute(select(PortalUser).where(PortalUser.id == investor_id, PortalUser.role == "INVESTOR"))).scalar_one_or_none()
    if not investor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor not found.")

    record = InvestorDividend(
        investor_id=investor.id,
        financial_year=payload.financial_year,
        period=payload.period.strip() if payload.period else "Interim",
        dividend_rate=payload.dividend_rate.strip() if payload.dividend_rate else None,
        gross_amount=payload.gross_amount,
        net_amount=payload.net_amount,
        currency=payload.currency.strip() if payload.currency else "MYR",
        payout_policy="Payout: Based on actuals",
        status=payload.status.strip() if payload.status else "Announced",
        declaration_date=payload.declaration_date,
        record_date=payload.record_date,
        payment_date=payload.payment_date,
        description=payload.description.strip() if payload.description else None,
        document_url=payload.document_url.strip() if payload.document_url else None,
        document_filename=payload.document_filename.strip() if payload.document_filename else None,
        document_size=payload.document_size.strip() if payload.document_size else None,
        is_published=payload.is_published,
        display_order=payload.display_order,
        created_by_admin_id=admin.id,
    )
    db.add(record)
    await db.flush()

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_DIVIDEND_CREATED",
        entity_table="investor_dividends",
        entity_id=record.id,
        old_state=None,
        new_state={"investor_id": str(investor.id), "financial_year": record.financial_year, "period": record.period},
        request=request,
    )
    await db.commit()
    await db.refresh(record)
    return Envelope(data=InvestorDividendOut.model_validate(record), message="Dividend record created successfully.")


@router.get(
    "/dividends/{id}",
    response_model=Envelope[InvestorDividendOut],
    dependencies=ADMIN_READ,
    summary="Get a specific dividend record by ID",
)
async def get_investor_dividend_by_id_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
) -> Envelope[InvestorDividendOut]:
    record = (await db.execute(select(InvestorDividend).where(InvestorDividend.id == id))).scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dividend record not found.")
    return Envelope(data=InvestorDividendOut.model_validate(record))


@router.put(
    "/dividends/{id}",
    response_model=Envelope[InvestorDividendOut],
    dependencies=ADMIN_WRITE,
    summary="Update an existing dividend record",
)
@router.patch(
    "/dividends/{id}",
    response_model=Envelope[InvestorDividendOut],
    dependencies=ADMIN_WRITE,
    summary="Update an existing dividend record",
)
async def update_investor_dividend_admin(
    id: UUID,
    payload: InvestorDividendUpdateIn,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[InvestorDividendOut]:
    record = (await db.execute(select(InvestorDividend).where(InvestorDividend.id == id))).scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dividend record not found.")

    old_state = {
        "financial_year": record.financial_year,
        "period": record.period,
        "status": record.status,
        "investor_id": str(record.investor_id),
    }
    changes = payload.model_dump(exclude_unset=True)

    if "investor_id" in changes and changes["investor_id"] is not None:
        if changes["investor_id"] != record.investor_id:
            target_investor = (
                await db.execute(
                    select(PortalUser).where(
                        PortalUser.id == changes["investor_id"],
                        PortalUser.role == "INVESTOR",
                    )
                )
            ).scalar_one_or_none()
            if not target_investor:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Target investor account not found or is not an investor.",
                )
            record.investor_id = changes["investor_id"]

    if "financial_year" in changes and changes["financial_year"] is not None:
        record.financial_year = changes["financial_year"]
    if "period" in changes and changes["period"] is not None:
        record.period = changes["period"].strip()
    if "dividend_rate" in changes:
        record.dividend_rate = changes["dividend_rate"].strip() if changes["dividend_rate"] else None
    if "gross_amount" in changes:
        record.gross_amount = changes["gross_amount"]
    if "net_amount" in changes:
        record.net_amount = changes["net_amount"]
    if "currency" in changes and changes["currency"] is not None:
        record.currency = changes["currency"].strip()
    record.payout_policy = "Payout: Based on actuals"
    if "status" in changes and changes["status"] is not None:
        record.status = changes["status"].strip()
    if "declaration_date" in changes:
        record.declaration_date = changes["declaration_date"]
    if "record_date" in changes:
        record.record_date = changes["record_date"]
    if "payment_date" in changes:
        record.payment_date = changes["payment_date"]
    if "description" in changes:
        record.description = changes["description"].strip() if changes["description"] else None
    if "document_url" in changes:
        doc_url_val = changes["document_url"].strip() if changes["document_url"] else None
        if not doc_url_val and record.storage_key:
            doc_url_val = f"/api/v1/investor/dividends/{record.id}/download"
        record.document_url = doc_url_val
    if "document_filename" in changes:
        record.document_filename = changes["document_filename"].strip() if changes["document_filename"] else None
    if "document_size" in changes:
        record.document_size = changes["document_size"].strip() if changes["document_size"] else None
    if "is_published" in changes and changes["is_published"] is not None:
        record.is_published = changes["is_published"]
    if "display_order" in changes and changes["display_order"] is not None:
        record.display_order = changes["display_order"]

    record.updated_at = datetime.now(UTC)
    await db.flush()

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_DIVIDEND_UPDATED",
        entity_table="investor_dividends",
        entity_id=record.id,
        old_state=old_state,
        new_state={
            "financial_year": record.financial_year,
            "period": record.period,
            "status": record.status,
            "investor_id": str(record.investor_id),
        },
        request=request,
    )
    await db.commit()
    await db.refresh(record)
    return Envelope(data=InvestorDividendOut.model_validate(record), message="Dividend record updated successfully.")


@router.delete(
    "/dividends/{id}",
    response_model=Envelope[dict[str, bool]],
    dependencies=ADMIN_WRITE,
    summary="Delete a dividend record",
)
async def delete_investor_dividend_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[dict[str, bool]]:
    record = (await db.execute(select(InvestorDividend).where(InvestorDividend.id == id))).scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dividend record not found.")

    old_state = {"investor_id": str(record.investor_id), "financial_year": record.financial_year, "period": record.period}
    storage_key_to_delete = record.storage_key
    await db.delete(record)
    await db.flush()

    if storage_key_to_delete:
        remove_stored_file(storage_key_to_delete)

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_DIVIDEND_DELETED",
        entity_table="investor_dividends",
        entity_id=id,
        old_state=old_state,
        new_state=None,
        request=request,
    )
    await db.commit()
    return Envelope(data={"deleted": True}, message="Dividend record deleted successfully.")


@router.get(
    "/dividends/{id}/download",
    dependencies=ADMIN_READ,
    summary="Admin authenticated download of a dividend supporting document",
)
async def download_dividend_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
) -> Response:
    record = (await db.execute(select(InvestorDividend).where(InvestorDividend.id == id))).scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dividend record not found.")
    filename = record.document_filename or f"dividend_{record.financial_year}.pdf"
    if not filename.lower().endswith(".pdf"):
        filename += ".pdf"
    headers = {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
        "Content-Disposition": f'attachment; filename="{filename}"',
    }
    if record.storage_key:
        path = resolve_storage_path(record.storage_key)
        if path.is_file():
            return FileResponse(path, media_type="application/pdf", filename=filename, content_disposition_type="attachment", headers=headers)
    pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"
    return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)


@router.patch(
    "/dividends/{id}/publish",
    response_model=Envelope[InvestorDividendOut],
    dependencies=ADMIN_WRITE,
    summary="Toggle publish state of a dividend record",
)
async def toggle_publish_investor_dividend_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[InvestorDividendOut]:
    record = (await db.execute(select(InvestorDividend).where(InvestorDividend.id == id))).scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dividend record not found.")

    old_pub = record.is_published
    record.is_published = not old_pub
    record.updated_at = datetime.now(UTC)
    await db.flush()

    await record_audit_log(
        session=db,
        actor_admin=admin,
        action="INVESTOR_DIVIDEND_PUBLISHED" if record.is_published else "INVESTOR_DIVIDEND_UNPUBLISHED",
        entity_table="investor_dividends",
        entity_id=record.id,
        old_state={"is_published": old_pub},
        new_state={"is_published": record.is_published},
        request=request,
    )
    await db.commit()
    await db.refresh(record)
    return Envelope(data=InvestorDividendOut.model_validate(record))


@router.post(
    "/dividends/{id}/upload",
    response_model=Envelope[InvestorDividendOut],
    dependencies=ADMIN_WRITE,
    summary="Upload, attach, or replace a supporting document on an existing dividend record in private storage",
)
async def upload_investor_dividend_document_admin(
    id: UUID,
    request: Request,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    filename: str = Query(min_length=1, max_length=255),
) -> Envelope[InvestorDividendOut]:
    record = (await db.execute(select(InvestorDividend).where(InvestorDividend.id == id))).scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dividend record not found.")

    storage_key, content_type, size, sha256 = await store_upload(request)
    old_storage_key = record.storage_key
    try:
        record.storage_key = storage_key
        record.document_filename = filename.strip()
        record.document_size = f"{size // 1024} KB" if size >= 1024 else f"{size} B"
        record.document_url = f"/api/v1/investor/dividends/{record.id}/download"
        record.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="INVESTOR_DIVIDEND_DOCUMENT_UPLOADED",
            entity_table="investor_dividends",
            entity_id=record.id,
            old_state={"storage_key": old_storage_key},
            new_state={"storage_key": storage_key, "filename": filename.strip(), "size_bytes": size},
            request=request,
        )
        await db.commit()
    except Exception:
        await db.rollback()
        remove_stored_file(storage_key)
        raise

    if old_storage_key and old_storage_key != storage_key:
        remove_stored_file(old_storage_key)

    await db.refresh(record)
    return Envelope(data=InvestorDividendOut.model_validate(record), message="Dividend document uploaded successfully.")


@router.delete(
    "/dividends/{id}/document",
    response_model=Envelope[InvestorDividendOut],
    dependencies=ADMIN_WRITE,
    summary="Detach and remove a document from a dividend record while preserving all financial data",
)
async def detach_investor_dividend_document_admin(
    id: UUID,
    db: Db,
    admin: AdminUser = Depends(get_current_user),
    request: Request = None,
) -> Envelope[InvestorDividendOut]:
    record = (await db.execute(select(InvestorDividend).where(InvestorDividend.id == id))).scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dividend record not found.")

    old_storage_key = record.storage_key
    try:
        record.storage_key = None
        record.document_url = None
        record.document_filename = None
        record.document_size = None
        record.updated_at = datetime.now(UTC)
        await db.flush()

        await record_audit_log(
            session=db,
            actor_admin=admin,
            action="INVESTOR_DIVIDEND_DOCUMENT_DETACHED",
            entity_table="investor_dividends",
            entity_id=record.id,
            old_state={"storage_key": old_storage_key},
            new_state={"storage_key": None},
            request=request,
        )
        await db.commit()
    except Exception:
        await db.rollback()
        raise

    if old_storage_key:
        remove_stored_file(old_storage_key)

    await db.refresh(record)
    return Envelope(data=InvestorDividendOut.model_validate(record), message="Dividend document detached successfully.")



