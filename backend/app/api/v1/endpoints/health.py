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
    status: str
    hostname: str
    addresses: list[str]
    tcp_status: str
    diagnostic_stage: str
    error_type: str | None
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
    """Safely diagnose configured database DNS and TCP connectivity."""

    hostname = "unavailable"
    addresses = []
    tcp_status = "not_tested"
    diagnostic_stage = "initialization"
    error_type = None

    try:
        diagnostic_stage = "parse_database_url"
        db_url = make_url(settings.async_database_url)
        hostname = db_url.host or ""
        port = db_url.port or 5432

        diagnostic_stage = "dns_resolution"
        records = await asyncio.to_thread(
            socket.getaddrinfo, hostname, port, type=socket.SOCK_STREAM
        )
        addresses = sorted({record[4][0] for record in records})

        diagnostic_stage = "tcp_connection"

        if addresses:
            try:
                connection = await asyncio.to_thread(
                    socket.create_connection,
                    (hostname, port),
                    5,
                )
                connection.close()
                tcp_status = "connected"
            except OSError as exc:
                tcp_status = "failed"
                error_type = type(exc).__name__

        diagnostic_stage = "completed"

    except Exception as exc:
        error_type = type(exc).__name__
        tcp_status = "failed"

    return DatabaseDnsResponse(
        status="resolved" if addresses else "unresolved",
        hostname=hostname,
        addresses=addresses,
        tcp_status=tcp_status,
        diagnostic_stage=diagnostic_stage,
        error_type=error_type,
        timestamp=datetime.now(UTC).isoformat(),
    )
