"""Add investor_expectations table for non-binding investor expectations and management review

Revision ID: 0026_investor_expectations
Revises: 0025_oauth_state_nonces
Create Date: 2026-12-03 15:10:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0026_investor_expectations"
down_revision: str | None = "0025_oauth_state_nonces"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "investor_expectations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "investor_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("portal_users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("expected_annual_roi", sa.Numeric(6, 2), nullable=True),
        sa.Column("preferred_distribution_frequency", sa.String(length=40), nullable=True),
        sa.Column("expected_investment_duration", sa.String(length=60), nullable=True),
        sa.Column("preferred_divisions", sa.JSON(), nullable=True),
        sa.Column("expected_company_growth", sa.Text(), nullable=True),
        sa.Column("areas_requiring_improvement", sa.Text(), nullable=True),
        sa.Column("risk_tolerance", sa.String(length=30), nullable=True),
        sa.Column("investment_horizon", sa.String(length=30), nullable=True),
        sa.Column("future_investment_intentions", sa.Text(), nullable=True),
        sa.Column("suggestions", sa.Text(), nullable=True),
        sa.Column("additional_comments", sa.Text(), nullable=True),
        sa.Column("management_expectations", sa.Text(), nullable=True),
        sa.Column("review_status", sa.String(length=30), server_default="SUBMITTED", nullable=False),
        sa.Column("management_response", sa.Text(), nullable=True),
        sa.Column(
            "reviewed_by_admin_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("admin_users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "review_status IN ('SUBMITTED', 'UNDER_REVIEW', 'REVIEWED', 'ACKNOWLEDGED')",
            name="ck_investor_expectations_status",
        ),
    )
    op.create_index("ix_investor_expectations_investor_id", "investor_expectations", ["investor_id"])
    op.create_index("ix_investor_expectations_review_status", "investor_expectations", ["review_status"])


def downgrade() -> None:
    op.drop_index("ix_investor_expectations_review_status", table_name="investor_expectations")
    op.drop_index("ix_investor_expectations_investor_id", table_name="investor_expectations")
    op.drop_table("investor_expectations")
