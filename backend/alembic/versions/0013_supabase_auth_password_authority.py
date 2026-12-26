"""Add credential-authority marker for Supabase-managed portal accounts.

Revision ID: 0013_supabase_auth_password_authority
Revises: 0012_deactivate_shisha_and_axe_oil
Create Date: 2026-12-26
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0013_supabase_auth_password_authority"
down_revision: Union[str, None] = "0012_deactivate_shisha_and_axe_oil"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "portal_users",
        sa.Column(
            "auth_provider",
            sa.String(length=20),
            server_default="LEGACY",
            nullable=False,
        ),
    )
    op.create_check_constraint(
        "portal_users_auth_provider_check",
        "portal_users",
        "auth_provider IN ('LEGACY', 'SUPABASE')",
    )


def downgrade() -> None:
    op.drop_constraint(
        "portal_users_auth_provider_check",
        "portal_users",
        type_="check",
    )
    op.drop_column("portal_users", "auth_provider")
