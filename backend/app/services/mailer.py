"""Minimal transactional email sender for invitation, verification, and password-reset flows.

Supports two transports controlled by ``EMAIL_PROVIDER``:
- ``resend``: Resend HTTPS API (``https://api.resend.com/emails`` over port 443), recommended for
  cloud platforms like Render where outbound SMTP ports are restricted.
- ``smtp``: Direct SMTP/TLS (using ``SMTP_*`` settings).

The configuration guard disables live email outside verified production, so development and tests
never send real mail. Message bodies contain one-time links/OTPs and are never logged.
"""

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

RESEND_API_URL = "https://api.resend.com/emails"
RESEND_TIMEOUT_SECONDS = 15.0


def _active_provider() -> str:
    return (settings.EMAIL_PROVIDER or "smtp").strip().lower()


def _sender_address() -> str:
    return (settings.EMAIL_FROM or settings.SMTP_USER or "info@edenbounty.org").strip()


def _formatted_sender() -> str:
    addr = _sender_address()
    if not addr or "<" in addr:
        return addr
    return f"EDEN BOUNTY <{addr}>"


def email_delivery_available() -> bool:
    if _active_provider() == "resend":
        return bool((settings.RESEND_API_KEY or "").strip() and _sender_address())
    return bool(settings.SMTP_ENABLED and settings.SMTP_USER and settings.SMTP_PASSWORD)


def _send_blocking(message: EmailMessage) -> None:
    context = ssl.create_default_context()
    if settings.SMTP_USE_SSL:
        with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, context=context, timeout=20) as client:
            client.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            client.send_message(message)
    else:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20) as client:
            client.starttls(context=context)
            client.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            client.send_message(message)


async def _send_via_resend(to: str, subject: str, body: str) -> bool:
    """Sends a transactional email via Resend HTTPS API (port 443). Never logs secrets or body."""
    api_key = (settings.RESEND_API_KEY or "").strip()
    sender = _formatted_sender()
    if not api_key or not sender:
        return False

    payload = {
        "from": sender,
        "to": [to],
        "subject": subject,
        "text": body,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=RESEND_TIMEOUT_SECONDS) as client:
            resp = await client.post(RESEND_API_URL, json=payload, headers=headers)
        if resp.status_code not in (200, 201, 202):
            logger.error("Transactional email rejected by Resend (status=%s)", resp.status_code)
            return False
        data = resp.json()
        if not isinstance(data, dict) or not data.get("id"):
            logger.error("Transactional email via Resend returned unexpected response payload")
            return False
        return True
    except (httpx.HTTPError, ValueError) as exc:
        logger.error("Transactional email could not be sent via Resend (%s)", type(exc).__name__)
        return False


async def send_email(to: str, subject: str, body: str) -> bool:
    """Sends a plain-text email. Returns False (and logs without content) on failure."""
    if not email_delivery_available():
        return False

    if _active_provider() == "resend":
        return await _send_via_resend(to, subject, body)

    message = EmailMessage()
    message["From"] = _formatted_sender()
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    try:
        await asyncio.to_thread(_send_blocking, message)
        return True
    except (OSError, smtplib.SMTPException) as exc:
        logger.error("Transactional email could not be sent (%s)", type(exc).__name__)
        return False


async def send_password_reset_otp_email(to: str, full_name: str, otp: str) -> bool:
    """Dispatches a professional branded password-reset OTP email via SMTP."""
    subject = "EDEN BOUNTY — Password Recovery Verification Code"
    body = (
        f"Dear {full_name or 'Valued Client'},\n\n"
        "A password recovery request has been initiated for your EDEN BOUNTY portal account.\n\n"
        f"Your single-use 6-digit verification code is:\n\n"
        f"    {otp}\n\n"
        "Security Notice:\n"
        "- This code will expire in 5 minutes.\n"
        "- It can only be used once.\n"
        "- If you did not request this password reset, please ignore this message. Your account remains secure.\n"
        "- Never share this code with anyone. EDEN BOUNTY staff will never ask for your verification code.\n\n"
        "Best regards,\n"
        "Security & Operations Desk\n"
        "EDEN BOUNTY Sdn. Bhd.\n"
        "Kuala Lumpur, Malaysia\n"
    )
    return await send_email(to, subject, body)

