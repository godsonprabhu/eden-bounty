"""Investor-specific Investor Kit documents and Dividend records

Revision ID: 0019_investor_specific_kit_and_dividends
Revises: 0018_investor_alert_preferences
Create Date: 2026-11-21 14:00:00
"""
from typing import Sequence, Union
import uuid
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0019_investor_specific_kit_and_dividends"
down_revision: Union[str, None] = "0018_investor_alert_preferences"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. investor_kit_documents
    op.create_table(
        "investor_kit_documents",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
        sa.Column("investor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("portal_users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("category", sa.String(length=100), server_default="Investor Pack", nullable=False),
        sa.Column("financial_year", sa.Integer(), nullable=True),
        sa.Column("document_url", sa.String(length=500), nullable=True),
        sa.Column("document_filename", sa.String(length=255), nullable=True),
        sa.Column("document_size", sa.String(length=50), nullable=True),
        sa.Column("storage_key", sa.String(length=120), nullable=True),
        sa.Column("is_published", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_by_admin_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index("ix_investor_kit_documents_investor_id", "investor_kit_documents", ["investor_id"], unique=False)
    op.create_index("ix_investor_kit_documents_financial_year", "investor_kit_documents", ["financial_year"], unique=False)
    op.create_index("ix_investor_kit_documents_is_published", "investor_kit_documents", ["is_published"], unique=False)

    # 2. investor_dividends
    op.create_table(
        "investor_dividends",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
        sa.Column("investor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("portal_users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("financial_year", sa.Integer(), nullable=False),
        sa.Column("period", sa.String(length=50), server_default="Interim", nullable=False),
        sa.Column("dividend_rate", sa.String(length=50), nullable=True),
        sa.Column("gross_amount", sa.Numeric(precision=12, scale=4), nullable=True),
        sa.Column("net_amount", sa.Numeric(precision=12, scale=4), nullable=True),
        sa.Column("currency", sa.String(length=10), server_default="MYR", nullable=False),
        sa.Column("payout_policy", sa.String(length=100), server_default="Payout: Based on actuals", nullable=False),
        sa.Column("status", sa.String(length=30), server_default="Announced", nullable=False),
        sa.Column("declaration_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("record_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("payment_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("document_url", sa.String(length=500), nullable=True),
        sa.Column("document_filename", sa.String(length=255), nullable=True),
        sa.Column("document_size", sa.String(length=50), nullable=True),
        sa.Column("storage_key", sa.String(length=120), nullable=True),
        sa.Column("is_published", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_by_admin_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index("ix_investor_dividends_investor_id", "investor_dividends", ["investor_id"], unique=False)
    op.create_index("ix_investor_dividends_financial_year", "investor_dividends", ["financial_year"], unique=False)
    op.create_index("ix_investor_dividends_status", "investor_dividends", ["status"], unique=False)
    op.create_index("ix_investor_dividends_is_published", "investor_dividends", ["is_published"], unique=False)

    # Seed baseline records for existing default investor: investor@edenbounty.org
    conn = op.get_bind()
    investor = conn.execute(
        sa.text("SELECT id FROM portal_users WHERE email = 'investor@edenbounty.org' AND role = 'INVESTOR' LIMIT 1")
    ).fetchone()

    if investor:
        inv_id = investor[0]
        # Baseline Kit Document
        conn.execute(
            sa.text("""
                INSERT INTO investor_kit_documents (
                    id, investor_id, title, description, category, financial_year,
                    document_url, document_filename, document_size, is_published, published_at, display_order
                ) VALUES (
                    :id, :investor_id, :title, :description, :category, :financial_year,
                    :document_url, :document_filename, :document_size, true, now(), 1
                )
            """),
            {
                "id": uuid.uuid4(),
                "investor_id": inv_id,
                "title": "FY 2026 Institutional Investor Factsheet & Media Kit",
                "description": "Comprehensive investor kit containing company profile, financial summary, segment analysis, and executive commentary.",
                "category": "Investor Pack",
                "financial_year": 2026,
                "document_url": "/documents/investors/Investor-Kit-2026.pdf",
                "document_filename": "Investor-Kit-2026.pdf",
                "document_size": "2.4 MB",
            }
        )

        # Baseline Dividend Record (Payout: Based on actuals; no AGM references)
        conn.execute(
            sa.text("""
                INSERT INTO investor_dividends (
                    id, investor_id, financial_year, period, dividend_rate, currency,
                    payout_policy, status, payment_date, record_date, description,
                    document_url, document_filename, document_size, is_published, display_order
                ) VALUES (
                    :id, :investor_id, :financial_year, :period, :dividend_rate, :currency,
                    :payout_policy, :status, '2026-12-08 00:00:00+00', '2026-11-23 00:00:00+00', :description,
                    :document_url, :document_filename, :document_size, true, 1
                )
            """),
            {
                "id": uuid.uuid4(),
                "investor_id": inv_id,
                "financial_year": 2026,
                "period": "Interim",
                "dividend_rate": "0.25 MYR per share",
                "currency": "MYR",
                "payout_policy": "Payout: Based on actuals",
                "status": "Announced",
                "description": "Interim single-tier dividend declaration for FY 2026. Payout: Based on actuals.",
                "document_url": "/documents/investors/Dividend-Notice-FY2026.pdf",
                "document_filename": "Dividend-Notice-FY2026.pdf",
                "document_size": "1.2 MB",
            }
        )


def downgrade() -> None:
    op.drop_table("investor_dividends")
    op.drop_table("investor_kit_documents")
