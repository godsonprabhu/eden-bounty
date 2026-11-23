"""Create investor comments table for Investor Alerts inquiry submissions

Revision ID: 0017_investor_comments
Revises: 0016_correct_service_images
Create Date: 2026-11-19 13:05:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


# revision identifiers, used by Alembic.
revision: str = "0017_investor_comments"
down_revision: Union[str, None] = "0016_correct_service_images"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "investor_comments",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "investor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("portal_users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("subject", sa.String(200), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False),
        sa.Column("status", sa.String(20), server_default="NEW", nullable=False),
        sa.Column("admin_notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('NEW', 'REVIEWED', 'REPLIED')",
            name="ck_investor_comments_status",
        ),
    )

    op.create_index(
        "ix_investor_comments_investor_id",
        "investor_comments",
        ["investor_id"],
    )
    op.create_index(
        "ix_investor_comments_status",
        "investor_comments",
        ["status"],
    )
    op.create_index(
        "ix_investor_comments_created_at",
        "investor_comments",
        ["created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_investor_comments_created_at", table_name="investor_comments")
    op.drop_index("ix_investor_comments_status", table_name="investor_comments")
    op.drop_index("ix_investor_comments_investor_id", table_name="investor_comments")
    op.drop_table("investor_comments")
