"""Add storage_key, is_private and migration_status to investor_content

Revision ID: 0022_investor_content_visibility_and_storage_key
Revises: 0021_director_photo_storage_key
Create Date: 2026-11-23 10:30:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0022_investor_content_visibility_and_storage_key"
down_revision: str | None = "0021_director_photo_storage_key"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Add columns to investor_content
    op.add_column(
        "investor_content",
        sa.Column("storage_key", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "investor_content",
        sa.Column("is_private", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )
    op.add_column(
        "investor_content",
        sa.Column("migration_status", sa.String(length=50), nullable=False, server_default=sa.text("'NO_ATTACHMENT'")),
    )

    # 2. Index on is_private
    op.create_index(
        "ix_investor_content_is_private",
        "investor_content",
        ["is_private"],
        unique=False,
    )

    # 3. Data backfill preserving all existing records & metadata without modifying is_published
    # Category A: Legacy mock placeholder paths without physical files on disk
    op.execute(
        sa.text(
            """
            UPDATE investor_content
            SET migration_status = 'PENDING_ATTACHMENT',
                is_private = true,
                storage_key = NULL
            WHERE document_url LIKE '/documents/investors/%'
            """
        )
    )

    # Category B: Rows with empty or NULL document URLs
    op.execute(
        sa.text(
            """
            UPDATE investor_content
            SET migration_status = 'NO_ATTACHMENT',
                is_private = true,
                storage_key = NULL
            WHERE document_url IS NULL OR trim(document_url) = ''
            """
        )
    )

    # Category C: Any unrecognized legacy URLs (flagged for review)
    op.execute(
        sa.text(
            """
            UPDATE investor_content
            SET migration_status = 'NEEDS_REVIEW',
                is_private = true,
                storage_key = NULL
            WHERE document_url IS NOT NULL
              AND trim(document_url) != ''
              AND document_url NOT LIKE '/documents/investors/%'
            """
        )
    )


def downgrade() -> None:
    op.drop_index("ix_investor_content_is_private", table_name="investor_content")
    op.drop_column("investor_content", "migration_status")
    op.drop_column("investor_content", "is_private")
    op.drop_column("investor_content", "storage_key")
