"""Create investor alert preferences table for publication subscriptions

Revision ID: 0018_investor_alert_preferences
Revises: 0017_investor_comments
Create Date: 2026-11-19 13:35:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


# revision identifiers, used by Alembic.
revision: str = "0018_investor_alert_preferences"
down_revision: Union[str, None] = "0017_investor_comments"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "investor_alert_preferences",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "investor_id",
            UUID(as_uuid=True),
            sa.ForeignKey("portal_users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("disclosure", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("financial_statement", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("annual_report", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("announcements", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("consent", sa.Boolean(), server_default=sa.true(), nullable=False),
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
    )
    op.create_index(
        "ix_investor_alert_preferences_investor_id",
        "investor_alert_preferences",
        ["investor_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_investor_alert_preferences_investor_id",
        table_name="investor_alert_preferences",
    )
    op.drop_table("investor_alert_preferences")
