"""Add dedicated inactive General Contact division for guest contact intake

Revision ID: 0023_add_general_contact_division
Revises: 0022_investor_content_visibility_and_storage_key
Create Date: 2026-12-02 13:25:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0023_add_general_contact_division"
down_revision: str | None = "0022_investor_content_visibility_and_storage_key"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Seed the dedicated inactive General Contact division idempotently."""
    op.execute(
        sa.text(
            """
            INSERT INTO divisions (
                id,
                code,
                name,
                sector,
                accent_color,
                is_active,
                manufacturer_attribution,
                disclaimer
            )
            VALUES (
                'general-contact',
                'EB-DIV-11',
                'General Contact',
                'Corporate Desk',
                '#64748B',
                false,
                NULL,
                NULL
            )
            ON CONFLICT (id) DO NOTHING
            """
        )
    )


def downgrade() -> None:
    """Remove the General Contact division row if unreferenced."""
    op.execute(sa.text("DELETE FROM divisions WHERE id = 'general-contact'"))
