"""SQLAlchemy models for Content Management System (CMS).

Includes:
- InvestorContent: 10 Investor Relations sections (Highlights, Statements, Reports, etc.)
- ServiceItem: Commercial Services and Divisions management
- CompanySetting: Corporate profile, contact info, SSM registration, and media
- Director: Board of directors and leadership team members
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class InvestorContent(Base):
    """Content management entity for all 10 Investor Relations categories."""

    __tablename__ = "investor_content"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    # highlights, statements, reports, kit, announcements, presentations, meetings, dividends, calendar, alerts
    section: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    financial_year: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    category: Mapped[str | None] = mapped_column(String(100), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    metrics: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    agenda: Mapped[str | None] = mapped_column(Text, nullable=True)
    event_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    priority: Mapped[str | None] = mapped_column(String(20), default="NORMAL", nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="DRAFT", nullable=False, index=True)
    is_published: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    document_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    document_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    document_size: Mapped[str | None] = mapped_column(String(50), nullable=True)
    cover_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    storage_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_private: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    migration_status: Mapped[str] = mapped_column(String(50), default="NO_ATTACHMENT", nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_by_admin_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class ServiceItem(Base):
    """Commercial services and division offerings management."""

    __tablename__ = "services"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)  # slug / id (e.g. mineral-water)
    code: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    sector: Mapped[str] = mapped_column(String(100), default="Commercial Service", nullable=False)
    accent_color: Mapped[str] = mapped_column(String(20), default="#0284C7", nullable=False)
    image: Mapped[str | None] = mapped_column(String(500), nullable=True)
    images: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    scope_focus: Mapped[str | None] = mapped_column(Text, nullable=True)
    highlights: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    capabilities: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    product_offerings: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    packaging_options: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    specifications: Mapped[list[dict[str, str]]] = mapped_column(JSONB, default=list, nullable=False)
    target_customers: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    applications: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    documents: Mapped[list[dict[str, str]]] = mapped_column(JSONB, default=list, nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class CompanySetting(Base):
    """Company profile, registration, and corporate media configuration."""

    __tablename__ = "company_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    legal_name: Mapped[str] = mapped_column(String(255), default="EDEN BOUNTY Sdn. Bhd.", nullable=False)
    registration_number: Mapped[str] = mapped_column(
        String(100), default="202501058702 (1660108-D)", nullable=False
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    about: Mapped[str | None] = mapped_column(Text, nullable=True)
    mission: Mapped[str | None] = mapped_column(Text, nullable=True)
    vision: Mapped[str | None] = mapped_column(Text, nullable=True)
    core_values: Mapped[list[dict[str, str]]] = mapped_column(JSONB, default=list, nullable=False)
    registered_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    office_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    corporate_email: Mapped[str | None] = mapped_column(String(255), default="info@edenbounty.org", nullable=True)
    telephone: Mapped[str | None] = mapped_column(String(50), default="+60 3-5524 1234", nullable=True)
    other_contacts: Mapped[list[dict[str, str]]] = mapped_column(JSONB, default=list, nullable=False)
    website: Mapped[str | None] = mapped_column(String(255), default="https://edenbounty.org", nullable=True)
    enquiry_contact: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    incorporation_details: Mapped[str | None] = mapped_column(Text, nullable=True)
    media: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class Director(Base):
    """Board of directors and executive leadership team members."""

    __tablename__ = "directors"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    designation: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[str] = mapped_column(String(50), default="Board of Directors", nullable=False)
    photo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    photo_storage_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    bio: Mapped[str] = mapped_column(Text, nullable=False)
    experience: Mapped[str | None] = mapped_column(Text, nullable=True)
    linkedin_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    display_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
