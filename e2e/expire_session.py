"""Expire or age synthetic sessions in the isolated E2E database."""

import asyncio
import os
import sys
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.models.admin import AdminSession, AdminUser
from app.db.session import AsyncSessionLocal
from app.models.portal import PortalSession, PortalUser


async def main() -> None:
    url = os.environ.get("DATABASE_URL", "")
    if "127.0.0.1" not in url and "localhost" not in url:
        raise SystemExit("Refusing to expire sessions outside loopback E2E database.")
    if "/eb_playwright_test_" not in url:
        raise SystemExit("Refusing to expire sessions outside eb_playwright_test database.")
    if len(sys.argv) not in (2, 3) or "@example.com" not in sys.argv[1]:
        raise SystemExit("Expected one synthetic example.com account email and optional mode.")

    email = sys.argv[1]
    mode = sys.argv[2] if len(sys.argv) == 3 else "portal-expired"
    now = datetime.now(UTC)

    async with AsyncSessionLocal() as session:
        if mode == "portal-expired":
            await session.execute(
                update(PortalSession)
                .where(PortalSession.portal_user_id.in_(select(PortalUser.id).where(PortalUser.email == email)))
                .values(expires_at=now - timedelta(minutes=1))
            )
        elif mode == "admin-absolute":
            await session.execute(
                update(AdminSession)
                .where(AdminSession.admin_user_id.in_(select(AdminUser.id).where(AdminUser.email == email)))
                .values(expires_at=now - timedelta(minutes=1), last_activity_at=now)
            )
        elif mode == "admin-idle":
            await session.execute(
                update(AdminSession)
                .where(AdminSession.admin_user_id.in_(select(AdminUser.id).where(AdminUser.email == email)))
                .values(last_activity_at=now - timedelta(minutes=31), expires_at=now + timedelta(hours=7))
            )
        elif mode == "admin-activity-stale":
            await session.execute(
                update(AdminSession)
                .where(AdminSession.admin_user_id.in_(select(AdminUser.id).where(AdminUser.email == email)))
                .values(last_activity_at=now - timedelta(seconds=90), expires_at=now + timedelta(hours=7))
            )
        else:
            raise SystemExit(f"Unknown mode: {mode}")
        await session.commit()


asyncio.run(main())
