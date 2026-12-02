"""Add oauth_state_nonces table for atomic single-use OAuth state replay protection

Revision ID: 0025_oauth_state_nonces
Revises: 0024_portal_user_archive
Create Date: 2026-12-02 23:55:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0025_oauth_state_nonces"
down_revision: str | None = "0024_portal_user_archive"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "oauth_state_nonces",
        sa.Column("state_hash", sa.String(length=64), primary_key=True),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_oauth_state_nonces_expires_at", "oauth_state_nonces", ["expires_at"])


def downgrade() -> None:
    op.drop_index("ix_oauth_state_nonces_expires_at", table_name="oauth_state_nonces")
    op.drop_table("oauth_state_nonces")
