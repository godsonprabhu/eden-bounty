"""Admin must change password flag

Revision ID: 0020_admin_must_change_password
Revises: 0019_investor_specific_kit_and_dividends
Create Date: 2026-11-21 15:00:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0020_admin_must_change_password"
down_revision: Union[str, None] = "0019_investor_specific_kit_and_dividends"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "admin_users",
        sa.Column("must_change_password", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("admin_users", "must_change_password")
