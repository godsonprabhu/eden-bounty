"""Public and Investor Portal endpoints for CMS content (Services, Company, Investor Content)."""

from pathlib import Path
from typing import Annotated, Any
from uuid import UUID

from app.api.deps import get_db, investor_auth
from app.models.cms import CompanySetting, Director, InvestorContent, ServiceItem
from app.models.portal import PortalUser
from app.schemas.cms import (
    Envelope,
    InvestorContentOut,
    PublicCompanySettingOut,
    PublicDirectorOut,
    ServiceOut,
)
from app.services.storage import get_public_media_dir, resolve_storage_path
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse, Response
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(tags=["Public & Investor CMS"])

Db = Annotated[AsyncSession, Depends(get_db)]
InvestorAuth = Annotated[tuple[Any, PortalUser], Depends(investor_auth)] if False else Any


# ==============================================================================
# Public Services
# ==============================================================================

@router.get(
    "/public/services",
    response_model=Envelope[list[ServiceOut]],
    summary="Get all active public services",
)
async def get_public_services(db: Db) -> Envelope[list[ServiceOut]]:
    stmt = (
        select(ServiceItem)
        .where(ServiceItem.is_active.is_(True))
        .order_by(ServiceItem.display_order.asc(), ServiceItem.created_at.asc())
    )
    rows = (await db.execute(stmt)).scalars().all()
    return Envelope(data=[ServiceOut.model_validate(r) for r in rows])


@router.get(
    "/public/services/{id}",
    response_model=Envelope[ServiceOut],
    summary="Get public service details by slug",
)
async def get_public_service(id: str, db: Db) -> Envelope[ServiceOut]:
    service = (
        await db.execute(
            select(ServiceItem).where(ServiceItem.id == id.strip(), ServiceItem.is_active.is_(True))
        )
    ).scalar_one_or_none()
    if not service:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service not found.")
    return Envelope(data=ServiceOut.model_validate(service))


# ==============================================================================
# Public Company & Leadership
# ==============================================================================

@router.get(
    "/public/company",
    response_model=Envelope[PublicCompanySettingOut],
    summary="Get public company profile and verified contact information",
)
async def get_public_company(db: Db) -> Envelope[PublicCompanySettingOut]:
    setting = (await db.execute(select(CompanySetting).where(CompanySetting.id == 1))).scalar_one_or_none()
    if not setting:
        setting = CompanySetting(id=1)
        db.add(setting)
        await db.commit()
        await db.refresh(setting)
    return Envelope(data=PublicCompanySettingOut.model_validate(setting))


@router.get(
    "/public/directors",
    response_model=Envelope[list[PublicDirectorOut]],
    summary="Get public board of directors and executive leadership",
)
async def get_public_directors(db: Db) -> Envelope[list[PublicDirectorOut]]:
    stmt = (
        select(Director)
        .where(Director.is_active.is_(True))
        .order_by(Director.display_order.asc(), Director.created_at.asc())
    )
    rows = (await db.execute(stmt)).scalars().all()
    data: list[PublicDirectorOut] = []
    for r in rows:
        item = PublicDirectorOut.model_validate(r)
        item.photo_url = None
        data.append(item)
    return Envelope(data=data)


# ==============================================================================
# Protected Investor Content (Authenticated Investor Portal Only)
# ==============================================================================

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


@router.get(
    "/investor/content",
    response_model=Envelope[list[InvestorContentOut]],
    dependencies=[Depends(investor_auth)],
    summary="Get published investor content for authenticated investors (strictly published only)",
)
async def get_investor_portal_content(
    db: Db,
    section: str | None = Query(None, description="Section filter"),
) -> Envelope[list[InvestorContentOut]]:
    stmt = (
        select(InvestorContent)
        .where(InvestorContent.is_published.is_(True), InvestorContent.status == "PUBLISHED")
    )
    if section:
        slugs = SLUG_ALIASES.get(section.lower().strip(), [section.lower().strip()])
        stmt = stmt.where(InvestorContent.section.in_(slugs))
    stmt = stmt.order_by(InvestorContent.display_order.asc(), desc(InvestorContent.created_at))
    rows = (await db.execute(stmt)).scalars().all()
    data: list[InvestorContentOut] = []
    for r in rows:
        item = InvestorContentOut.model_validate(r)
        if r.is_private and r.storage_key:
            item.document_url = f"/api/v1/investor/content/{r.id}/download"
            item.has_document = True
        elif not r.is_private and r.document_url:
            item.has_document = True
        data.append(item)
    return Envelope(data=data)


@router.get(
    "/investor/content/{id}/download",
    dependencies=[Depends(investor_auth)],
    summary="Authenticated investor download of published investor content document",
)
async def download_investor_content_portal(
    id: UUID,
    db: Db,
) -> FileResponse:
    item = (
        await db.execute(
            select(InvestorContent).where(
                InvestorContent.id == id,
                InvestorContent.is_published.is_(True),
                InvestorContent.status == "PUBLISHED",
            )
        )
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investor content document not found.")

    if item.is_private:
        if not item.storage_key:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No document attached to this content item.")
        path = resolve_storage_path(item.storage_key)
    else:
        if not item.document_url:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No document attached to this content item.")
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
# Public Investor Content Metadata (Overview only for public website)
# ==============================================================================

@router.get(
    "/investor-content/public",
    response_model=Envelope[list[InvestorContentOut]],
    summary="Get published investor content preview metadata for public IR pages",
)
async def get_public_investor_content(
    db: Db,
    section: str | None = Query(None, description="Section filter"),
) -> Envelope[list[InvestorContentOut]]:
    stmt = (
        select(InvestorContent)
        .where(InvestorContent.is_published.is_(True), InvestorContent.status == "PUBLISHED")
    )
    if section:
        slugs = SLUG_ALIASES.get(section.lower().strip(), [section.lower().strip()])
        stmt = stmt.where(InvestorContent.section.in_(slugs))
    stmt = stmt.order_by(InvestorContent.display_order.asc(), desc(InvestorContent.created_at))
    rows = (await db.execute(stmt)).scalars().all()
    data: list[InvestorContentOut] = []
    for r in rows:
        item = InvestorContentOut.model_validate(r)
        if r.is_private:
            item.document_url = None
            item.document_filename = None
            item.document_size = None
            item.has_document = False
        data.append(item)
    return Envelope(data=data)
