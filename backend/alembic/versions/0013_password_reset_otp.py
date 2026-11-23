"""password reset via email OTP verification

Revision ID: 0013_password_reset_otp
Revises: 0012_deactivate_shisha_and_axe_oil
Create Date: 2026-11-16 19:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0013_password_reset_otp"
down_revision: Union[str, None] = "0012_deactivate_shisha_and_axe_oil"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "portal_password_reset_otps",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("portal_user_id", sa.UUID(), nullable=False),
        sa.Column("otp_hash", sa.String(length=64), nullable=False),
        sa.Column("salt", sa.String(length=32), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reset_token_hash", sa.String(length=64), nullable=True),
        sa.Column("requested_ip", sa.String(length=45), nullable=True),
        sa.ForeignKeyConstraint(["portal_user_id"], ["portal_users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_portal_password_reset_otps_portal_user_id",
        "portal_password_reset_otps",
        ["portal_user_id"],
        unique=False,
    )
    op.create_index(
        "ix_portal_password_reset_otps_expires_at",
        "portal_password_reset_otps",
        ["expires_at"],
        unique=False,
    )
    op.create_index(
        "ix_portal_password_reset_otps_otp_hash",
        "portal_password_reset_otps",
        ["otp_hash"],
        unique=False,
    )
    op.create_index(
        "ix_portal_password_reset_otps_reset_token_hash",
        "portal_password_reset_otps",
        ["reset_token_hash"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_portal_password_reset_otps_reset_token_hash", table_name="portal_password_reset_otps")
    op.drop_index("ix_portal_password_reset_otps_otp_hash", table_name="portal_password_reset_otps")
    op.drop_index("ix_portal_password_reset_otps_expires_at", table_name="portal_password_reset_otps")
    op.drop_index("ix_portal_password_reset_otps_portal_user_id", table_name="portal_password_reset_otps")
    op.drop_table("portal_password_reset_otps")
