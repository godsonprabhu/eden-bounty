"""Align legacy schema indexes and constraints with ORM metadata.

Revision ID: 0028_align_orm_index_metadata
Revises: 0027_supabase_auth_password_authority
Create Date: 2026-12-26
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0028_align_orm_index_metadata"
down_revision: Union[str, None] = "0027_supabase_auth_password_authority"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # SQLAlchemy represents unique=True,index=True as a unique index.
    op.drop_constraint(
        "investor_alert_preferences_investor_id_key",
        "investor_alert_preferences",
        type_="unique",
    )
    op.drop_index(
        "ix_investor_alert_preferences_investor_id",
        table_name="investor_alert_preferences",
    )
    op.create_index(
        "ix_investor_alert_preferences_investor_id",
        "investor_alert_preferences",
        ["investor_id"],
        unique=True,
    )

    # InvestorComment.created_at is intentionally not indexed in the ORM.
    op.drop_index(
        "ix_investor_comments_created_at",
        table_name="investor_comments",
    )

    # services.code retains uniqueness through ix_services_code, matching ORM metadata.
    op.drop_constraint("services_code_key", "services", type_="unique")


def downgrade() -> None:
    op.create_unique_constraint(
        "services_code_key", "services", ["code"]
    )
    op.create_index(
        "ix_investor_comments_created_at",
        "investor_comments",
        ["created_at"],
    )
    op.drop_index(
        "ix_investor_alert_preferences_investor_id",
        table_name="investor_alert_preferences",
    )
    op.create_unique_constraint(
        "investor_alert_preferences_investor_id_key",
        "investor_alert_preferences",
        ["investor_id"],
    )
    op.create_index(
        "ix_investor_alert_preferences_investor_id",
        "investor_alert_preferences",
        ["investor_id"],
    )
