"""Add director photo storage key

Revision ID: 0021_director_photo_storage_key
Revises: 0020_admin_must_change_password
Create Date: 2026-11-21 17:30:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0021_director_photo_storage_key"
down_revision: str | None = "0020_admin_must_change_password"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "directors",
        sa.Column("photo_storage_key", sa.String(length=255), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("directors", "photo_storage_key")
