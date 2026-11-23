"""Correct service division codes and clean placeholder directors

Revision ID: 0015_correct_division_codes_and_director_cleanup
Revises: 0014_cms_investor_services_company
Create Date: 2026-11-18 20:20:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0015_correct_division_codes_and_director_cleanup"
down_revision: Union[str, None] = "0014_cms_investor_services_company"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()

    # 1. Update CMS services table codes to match canonical corporate mappings:
    # - petroleum-products: EB-DIV-07
    # - furnace-oil: EB-DIV-09
    # - agricultural-drones: EB-DIV-10
    conn.execute(
        sa.text(
            "UPDATE services SET code = 'EB-DIV-07', updated_at = now() WHERE id = 'petroleum-products'"
        )
    )
    conn.execute(
        sa.text(
            "UPDATE services SET code = 'EB-DIV-09', updated_at = now() WHERE id = 'furnace-oil'"
        )
    )
    conn.execute(
        sa.text(
            "UPDATE services SET code = 'EB-DIV-10', updated_at = now() WHERE id = 'agricultural-drones'"
        )
    )

    # 2. Remove placeholder/mock director records from active listings:
    # - 'Godson Prabhu' (seeded in initial 0014 migration)
    # - 'Datin Sarah Lim' (inserted during automated CMS testing)
    # This leaves genuine directors intact and ensures no foreign key conflicts.
    conn.execute(
        sa.text(
            "DELETE FROM directors WHERE full_name IN ('Godson Prabhu', 'Datin Sarah Lim')"
        )
    )


def downgrade() -> None:
    conn = op.get_bind()

    # Revert division codes back to sequential placeholders
    conn.execute(
        sa.text(
            "UPDATE services SET code = 'EB-DIV-04', updated_at = now() WHERE id = 'petroleum-products'"
        )
    )
    conn.execute(
        sa.text(
            "UPDATE services SET code = 'EB-DIV-05', updated_at = now() WHERE id = 'furnace-oil'"
        )
    )
    conn.execute(
        sa.text(
            "UPDATE services SET code = 'EB-DIV-06', updated_at = now() WHERE id = 'agricultural-drones'"
        )
    )
