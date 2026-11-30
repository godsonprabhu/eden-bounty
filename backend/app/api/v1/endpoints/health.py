"""Health check endpoints for application and database connectivity."""

import asyncio
import socket
from datetime import UTC, datetime

from app.core.config import settings
from app.db.session import check_database_connection
from fastapi import APIRouter, Response, status
from pydantic import BaseModel

router = APIRouter(tags=["Health"])


class HealthResponse(BaseModel):
    status: str
    app: str
    version: str
    database: str
    timestamp: str


class DatabaseDnsResponse(BaseModel):
    """Credential-free DNS diagnostic for the configured Supabase pooler."""

    status: str
    hostname: str
    addresses: list[str]
    timestamp: str


@router.get("/health", response_model=HealthResponse)
async def get_health(response: Response) -> HealthResponse:
    """Verifies application readiness and database connectivity.

    Does not expose sensitive credentials, URLs, or internal state.
    """
    db_connected = await check_database_connection()
    current_time = datetime.now(UTC).isoformat()

    if db_connected:
        return HealthResponse(
            status="healthy",
            app=settings.APP_NAME,
            version=settings.APP_VERSION,
            database="connected",
            timestamp=current_time,
        )
    else:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return HealthResponse(
            status="degraded",
            app=settings.APP_NAME,
            version=settings.APP_VERSION,
            database="disconnected",
            timestamp=current_time,
        )


@router.get("/diagnostics/database-dns", response_model=DatabaseDnsResponse)
async def get_database_dns() -> DatabaseDnsResponse:
    """Resolve the known database pooler hostname without reading DATABASE_URL.

    This temporary diagnostic intentionally reports only DNS resolution and IPs;
    resolver errors and connection configuration are not returned or logged.
    """
    hostname = "aws-1-ap-southeast-1.pooler.supabase.com"
    try:
        records = await asyncio.to_thread(
            socket.getaddrinfo, hostname, 5432, type=socket.SOCK_STREAM
        )
        addresses = sorted({record[4][0] for record in records})
    except OSError:
        addresses = []

    return DatabaseDnsResponse(
        status="resolved" if addresses else "unresolved",
        hostname=hostname,
        addresses=addresses,
        timestamp=datetime.now(UTC).isoformat(),
    )
