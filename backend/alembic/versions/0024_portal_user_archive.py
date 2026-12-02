"""Add archive columns to portal_users for safe investor/customer archiving

Revision ID: 0024_portal_user_archive
Revises: 0023_add_general_contact_division
Create Date: 2026-12-02 16:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0024_portal_user_archive"
down_revision: str | None = "0023_add_general_contact_division"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("portal_users", sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "portal_users",
        sa.Column(
            "archived_by_admin_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("admin_users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_portal_users_archived_at", "portal_users", ["archived_at"])


def downgrade() -> None:
    op.drop_index("ix_portal_users_archived_at", table_name="portal_users")
    op.drop_column("portal_users", "archived_by_admin_id")
    op.drop_column("portal_users", "archived_at")
