"""Correct service images to match existing verified assets

Revision ID: 0016_correct_service_images
Revises: 0015_correct_division_codes_and_director_cleanup
Create Date: 2026-11-19 12:25:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0016_correct_service_images"
down_revision: Union[str, None] = "0015_correct_division_codes_and_director_cleanup"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()

    # 1. Update construction images
    conn.execute(
        sa.text(
            """
            UPDATE services
            SET images = '["/images/services/construction/modern-villa-development-sunset.png", "/images/services/construction/modern-villa-blueprint-sunset.png", "/images/services/construction/sunset-construction-site-engineers.png"]'::jsonb,
                updated_at = now()
            WHERE id = 'construction'
            """
        )
    )

    # 2. Update petroleum-products images
    conn.execute(
        sa.text(
            """
            UPDATE services
            SET images = '["/images/services/petroleum-products/petroleum-products-fuel-bulk-lubricants.png", "/images/services/petroleum-products/petroleum-supply-triptych-1.png", "/images/services/petroleum-products/petroleum-supply-triptych-2.png"]'::jsonb,
                updated_at = now()
            WHERE id = 'petroleum-products'
            """
        )
    )

    # 3. Update furnace-oil images
    conn.execute(
        sa.text(
            """
            UPDATE services
            SET images = '["/images/services/furnace-oil/furnace-oil-refinery-sunset.png", "/images/services/furnace-oil/furnace-oil-at-sunset-refinery.png", "/images/services/furnace-oil/industrial-furnace-oil-plant.png"]'::jsonb,
                updated_at = now()
            WHERE id = 'furnace-oil'
            """
        )
    )

    # 4. Update agricultural-drones images
    conn.execute(
        sa.text(
            """
            UPDATE services
            SET images = '["/images/services/agricultural-drones/agricultural-industrial-drone-operations.png", "/images/services/agricultural-drones/agricultural-security-drone-operations.png", "/images/services/agricultural-drones/agricultural-surveillance-drones.png"]'::jsonb,
                updated_at = now()
            WHERE id = 'agricultural-drones'
            """
        )
    )


def downgrade() -> None:
    conn = op.get_bind()

    conn.execute(
        sa.text(
            """
            UPDATE services
            SET images = '["/images/services/construction/building-promotions-infrastructure.png", "/images/services/construction/commercial-building-development.png", "/images/services/construction/sustainable-building-construction.png"]'::jsonb,
                updated_at = now()
            WHERE id = 'construction'
            """
        )
    )
    conn.execute(
        sa.text(
            """
            UPDATE services
            SET images = '["/images/services/petroleum-products/industrial-fuel-storage-terminal.png", "/images/services/petroleum-products/offshore-oil-tanker-logistics.png", "/images/services/petroleum-products/commercial-bulk-fuel-dispensing.png"]'::jsonb,
                updated_at = now()
            WHERE id = 'petroleum-products'
            """
        )
    )
    conn.execute(
        sa.text(
            """
            UPDATE services
            SET images = '["/images/services/furnace-oil/heavy-industrial-refinery-sunset.png", "/images/services/furnace-oil/thermal-power-station-generation.png", "/images/services/furnace-oil/marine-boiler-fuel-system.png"]'::jsonb,
                updated_at = now()
            WHERE id = 'furnace-oil'
            """
        )
    )
    conn.execute(
        sa.text(
            """
            UPDATE services
            SET images = '["/images/services/agricultural-drones/autonomous-crop-spraying-drone.png", "/images/services/agricultural-drones/precision-agriculture-drone-fleet.png", "/images/services/agricultural-drones/multispectral-farmland-survey-drone.png"]'::jsonb,
                updated_at = now()
            WHERE id = 'agricultural-drones'
            """
        )
    )
