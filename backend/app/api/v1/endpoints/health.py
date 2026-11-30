"""Health check endpoints for application and database connectivity."""

import asyncio
import socket
from datetime import UTC, datetime

from app.core.config import settings
from sqlalchemy.engine import make_url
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
    """Credential-free database network diagnostic."""

    status: str
    hostname: str
    addresses: list[str]
    tcp_status: str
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
    """Test DNS resolution and TCP connectivity to the configured database."""
    hostname = "unavailable"
    addresses = []
    tcp_status = "not_tested"

    try:
        db_url = make_url(settings.async_database_url)
        hostname = db_url.host or ""
        port = db_url.port or 5432

        records = await asyncio.to_thread(
            socket.getaddrinfo, hostname, port, type=socket.SOCK_STREAM
        )
        addresses = sorted({record[4][0] for record in records})

        if addresses:
            try:
                await asyncio.to_thread(
                    socket.create_connection,
                    (hostname, port),
                    5,
                )
                tcp_status = "connected"
            except OSError:
                tcp_status = "failed"

    except Exception:
        addresses = []
        tcp_status = "failed"

    return DatabaseDnsResponse(
        status="resolved" if addresses else "unresolved",
        hostname=hostname,
        addresses=addresses,
        tcp_status=tcp_status,
        timestamp=datetime.now(UTC).isoformat(),
    )
