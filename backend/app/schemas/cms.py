"""Pydantic schemas for CMS, Investor Content, Services, and Company Management."""

from datetime import datetime
from typing import Any, Generic, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

T = TypeVar("T")


class Envelope(BaseModel, Generic[T]):
    """Standard API response envelope."""

    model_config = ConfigDict(from_attributes=True)
    data: T
    message: str | None = None


# ==============================================================================
# Investor Content
# ==============================================================================

class InvestorContentBase(BaseModel):
    section: str = Field(..., description="Section key: highlights, statements, reports, kit, announcements, presentations, meetings, dividends, calendar, alerts")
    title: str = Field(..., min_length=2, max_length=255)
    financial_year: int | None = Field(default=None)
    category: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None)
    metrics: dict[str, Any] | None = Field(default=None)
    agenda: str | None = Field(default=None)
    event_date: datetime | None = Field(default=None)
    priority: str | None = Field(default="NORMAL", max_length=20)
    status: str = Field(default="DRAFT", max_length=20)  # DRAFT, PUBLISHED, ARCHIVED
    is_published: bool = Field(default=False)
    document_url: str | None = Field(default=None, max_length=500)
    document_filename: str | None = Field(default=None, max_length=255)
    document_size: str | None = Field(default=None, max_length=50)
    cover_image_url: str | None = Field(default=None, max_length=500)
    display_order: int = Field(default=0)
    is_private: bool = Field(default=True)


class InvestorContentCreateIn(InvestorContentBase):
    pass


class InvestorContentUpdateIn(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=255)
    financial_year: int | None = Field(default=None)
    category: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None)
    metrics: dict[str, Any] | None = Field(default=None)
    agenda: str | None = Field(default=None)
    event_date: datetime | None = Field(default=None)
    priority: str | None = Field(default=None, max_length=20)
    status: str | None = Field(default=None, max_length=20)
    is_published: bool | None = Field(default=None)
    is_private: bool | None = Field(default=None)
    document_url: str | None = Field(default=None, max_length=500)
    document_filename: str | None = Field(default=None, max_length=255)
    document_size: str | None = Field(default=None, max_length=50)
    cover_image_url: str | None = Field(default=None, max_length=500)
    display_order: int | None = Field(default=None)


class InvestorContentOut(InvestorContentBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    is_private: bool = True
    migration_status: str = "NO_ATTACHMENT"
    has_document: bool = False
    published_at: datetime | None = None
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="wrap")
    @classmethod
    def wrap_has_document(cls, data: Any, handler: Any) -> Any:
        has_doc = False
        if isinstance(data, dict):
            sk = data.get("storage_key")
            du = data.get("document_url")
            has_doc = bool((sk and str(sk).strip()) or (du and str(du).strip() and not str(du).startswith("/documents/investors/")))
            if "has_document" in data:
                has_doc = data["has_document"]
        elif hasattr(data, "storage_key") or hasattr(data, "document_url"):
            sk = getattr(data, "storage_key", None)
            du = getattr(data, "document_url", None)
            has_doc = bool((sk and str(sk).strip()) or (du and str(du).strip() and not str(du).startswith("/documents/investors/")))

        instance = handler(data)
        if hasattr(data, "has_document") and getattr(data, "has_document") is not None:
            instance.has_document = getattr(data, "has_document")
        elif isinstance(data, dict) and "has_document" in data and data["has_document"] is not None:
            instance.has_document = data["has_document"]
        else:
            instance.has_document = has_doc
        return instance


# ==============================================================================
# Services
# ==============================================================================

class ServiceBase(BaseModel):
    id: str = Field(..., min_length=2, max_length=50)
    code: str = Field(..., min_length=2, max_length=20)
    name: str = Field(..., min_length=2, max_length=150)
    sector: str = Field(default="Commercial Service", max_length=100)
    accent_color: str = Field(default="#0284C7", max_length=20)
    image: str | None = Field(default=None, max_length=500)
    images: list[str] = Field(default_factory=list)
    description: str = Field(...)
    scope_focus: str | None = Field(default=None)
    highlights: list[str] = Field(default_factory=list)
    capabilities: list[str] = Field(default_factory=list)
    product_offerings: list[str] = Field(default_factory=list)
    packaging_options: list[str] = Field(default_factory=list)
    specifications: list[dict[str, str]] = Field(default_factory=list)
    target_customers: list[str] = Field(default_factory=list)
    applications: list[str] = Field(default_factory=list)
    documents: list[dict[str, str]] = Field(default_factory=list)
    display_order: int = Field(default=0)
    is_active: bool = Field(default=True)


class ServiceCreateIn(ServiceBase):
    pass


class ServiceUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    sector: str | None = Field(default=None, max_length=100)
    accent_color: str | None = Field(default=None, max_length=20)
    image: str | None = Field(default=None, max_length=500)
    images: list[str] | None = Field(default=None)
    description: str | None = Field(default=None)
    scope_focus: str | None = Field(default=None)
    highlights: list[str] | None = Field(default=None)
    capabilities: list[str] | None = Field(default=None)
    product_offerings: list[str] | None = Field(default=None)
    packaging_options: list[str] | None = Field(default=None)
    specifications: list[dict[str, str]] | None = Field(default=None)
    target_customers: list[str] | None = Field(default=None)
    applications: list[str] | None = Field(default=None)
    documents: list[dict[str, str]] | None = Field(default=None)
    display_order: int | None = Field(default=None)
    is_active: bool | None = Field(default=None)


class ServiceOut(ServiceBase):
    model_config = ConfigDict(from_attributes=True)

    created_at: datetime
    updated_at: datetime


# ==============================================================================
# Company Settings
# ==============================================================================

class CompanySettingUpdateIn(BaseModel):
    legal_name: str | None = Field(default=None, max_length=255)
    registration_number: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None)
    about: str | None = Field(default=None)
    mission: str | None = Field(default=None)
    vision: str | None = Field(default=None)
    core_values: list[dict[str, str]] | None = Field(default=None)
    registered_address: str | None = Field(default=None)
    office_address: str | None = Field(default=None)
    corporate_email: str | None = Field(default=None, max_length=255)
    telephone: str | None = Field(default=None, max_length=50)
    other_contacts: list[dict[str, str]] | None = Field(default=None)
    website: str | None = Field(default=None, max_length=255)
    enquiry_contact: dict[str, Any] | None = Field(default=None)
    incorporation_details: str | None = Field(default=None)
    media: dict[str, Any] | None = Field(default=None)


class CompanySettingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    legal_name: str
    registration_number: str
    description: str | None = None
    about: str | None = None
    mission: str | None = None
    vision: str | None = None
    core_values: list[dict[str, str]] = Field(default_factory=list)
    registered_address: str | None = None
    office_address: str | None = None
    corporate_email: str | None = None
    telephone: str | None = None
    other_contacts: list[dict[str, str]] = Field(default_factory=list)
    website: str | None = None
    enquiry_contact: dict[str, Any] = Field(default_factory=dict)
    incorporation_details: str | None = None
    media: dict[str, Any] = Field(default_factory=dict)
    updated_at: datetime


class PublicCompanySettingMedia(BaseModel):
    model_config = ConfigDict(extra="ignore")

    logo_url: str | None = None
    favicon_url: str | None = None
    banner_url: str | None = None


class PublicCompanySettingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    legal_name: str
    registration_number: str
    description: str | None = None
    about: str | None = None
    mission: str | None = None
    vision: str | None = None
    core_values: list[dict[str, str]] = Field(default_factory=list)
    registered_address: str | None = None
    office_address: str | None = None
    corporate_email: str | None = None
    telephone: str | None = None
    other_contacts: list[dict[str, str]] = Field(default_factory=list)
    website: str | None = None
    enquiry_contact: dict[str, Any] = Field(default_factory=dict)
    incorporation_details: str | None = None
    media: PublicCompanySettingMedia = Field(default_factory=PublicCompanySettingMedia)
    updated_at: datetime


class AdminCompanySettingMedia(BaseModel):
    model_config = ConfigDict(extra="ignore")

    logo_url: str | None = None
    favicon_url: str | None = None
    banner_url: str | None = None
    profile_pdf_filename: str | None = None
    profile_pdf_size: int | None = None
    profile_pdf_updated_at: str | None = None
    profile_pdf_url: str | None = None


class AdminCompanySettingOut(CompanySettingOut):
    model_config = ConfigDict(from_attributes=True)

    media: AdminCompanySettingMedia = Field(default_factory=AdminCompanySettingMedia)


# ==============================================================================
# Directors & Leadership
# ==============================================================================

class DirectorBase(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    designation: str = Field(..., min_length=2, max_length=150)
    category: str = Field(default="Board of Directors", max_length=50)
    photo_url: str | None = Field(default=None, max_length=500)
    bio: str = Field(...)
    experience: str | None = Field(default=None)
    linkedin_url: str | None = Field(default=None, max_length=255)
    display_order: int = Field(default=0)
    is_active: bool = Field(default=True)


class DirectorCreateIn(DirectorBase):
    pass


class DirectorUpdateIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    designation: str | None = Field(default=None, min_length=2, max_length=150)
    category: str | None = Field(default=None, max_length=50)
    photo_url: str | None = Field(default=None, max_length=500)
    bio: str | None = Field(default=None)
    experience: str | None = Field(default=None)
    linkedin_url: str | None = Field(default=None, max_length=255)
    display_order: int | None = Field(default=None)
    is_active: bool | None = Field(default=None)


class DirectorOut(DirectorBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime
    updated_at: datetime


class PublicDirectorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    full_name: str
    designation: str
    category: str
    photo_url: str | None = None
    bio: str
    experience: str | None = None
    linkedin_url: str | None = None
    display_order: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


class AdminDirectorOut(DirectorOut):
    model_config = ConfigDict(from_attributes=True)


# ==============================================================================
# Media Upload
# ==============================================================================

class MediaUploadRequest(BaseModel):
    filename: str
    content_base64: str


class MediaUploadOut(BaseModel):
    url: str
    filename: str
    content_type: str
    size_bytes: int
    size_formatted: str
