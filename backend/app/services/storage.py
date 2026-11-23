"""Private file storage for confidential investor documents (CR-C6).

Files are written under ``settings.PRIVATE_STORAGE_DIR`` with random names. That directory is
not served by Next.js, Caddy or FastAPI static routes; the only way out is an authenticated
download endpoint that first checks ownership in the database.
"""

import asyncio
import hashlib
import io
import logging
import os
import re
import secrets
import struct
import warnings
from pathlib import Path
from typing import Any

from fastapi import HTTPException, Request, status
from PIL import Image, ImageFile

from app.core.config import settings

logger = logging.getLogger(__name__)

# Accepted upload types, identified by leading bytes rather than by the client-declared type.
_SIGNATURES: dict[str, bytes] = {"application/pdf": b"%PDF-"}
_CHUNK = 64 * 1024

# PDF features that run code or carry other files. Financial reports and investment documents do
# not need them, and they are the usual vehicles for malicious PDFs, so such files are refused.
_ACTIVE_PDF_NAMES = {
    b"JavaScript",
    b"JS",
    b"Launch",
    b"EmbeddedFile",
    b"EmbeddedFiles",
    b"RichMedia",
    b"SubmitForm",
    b"ImportData",
}
_PDF_NAME = re.compile(rb"/((?:[A-Za-z0-9._+\-]|#[0-9A-Fa-f]{2})+)")
_HEX_ESCAPE = re.compile(rb"#([0-9A-Fa-f]{2})")


def _decode_name(raw: bytes) -> bytes:
    """PDF names may hex-escape characters (/J#61vaScript == /JavaScript)."""
    return _HEX_ESCAPE.sub(lambda m: bytes([int(m.group(1), 16)]), raw)


def inspect_pdf(path: Path) -> str | None:
    """Structural checks on a stored PDF. Returns a reason to reject it, or None.

    This is a filter, not a malware scanner: names inside compressed object streams are not
    visible to it. Enable DOCUMENT_SCAN_MODE=clamav for signature-based scanning as well.
    """
    data = path.read_bytes()
    if b"%%EOF" not in data[-2048:]:
        return "The PDF appears to be incomplete or damaged"
    for match in _PDF_NAME.finditer(data):
        if _decode_name(match.group(1)) in _ACTIVE_PDF_NAMES:
            return "PDFs containing scripts, launch actions, embedded files or form submission are not accepted"
    return None


class ScannerUnavailable(RuntimeError):
    pass


async def clamav_scan(path: Path) -> str | None:
    """Streams the file to clamd (INSTREAM). Returns the signature name if infected, else None.

    Raises ScannerUnavailable on any connection or protocol problem so callers can fail closed.
    """
    async def _scan() -> str | None:
        reader, writer = await asyncio.open_connection(settings.CLAMAV_HOST, settings.CLAMAV_PORT)
        try:
            writer.write(b"zINSTREAM\0")
            with path.open("rb") as handle:
                while chunk := handle.read(_CHUNK):
                    writer.write(struct.pack(">I", len(chunk)) + chunk)
                    await writer.drain()
            writer.write(struct.pack(">I", 0))
            await writer.drain()
            reply = (await reader.readuntil(b"\0")).rstrip(b"\0").decode("utf-8", "replace").strip()
        finally:
            writer.close()
        if reply.endswith("OK"):
            return None
        if reply.endswith("FOUND"):
            return reply.split(":", 1)[-1].removesuffix("FOUND").strip() or "malware"
        raise ScannerUnavailable(f"Unexpected scanner reply ({reply[:40]!r})")

    try:
        return await asyncio.wait_for(_scan(), timeout=settings.CLAMAV_TIMEOUT_SECONDS)
    except ScannerUnavailable:
        raise
    except (TimeoutError, OSError, asyncio.IncompleteReadError, asyncio.LimitOverrunError) as exc:
        raise ScannerUnavailable(type(exc).__name__) from exc


async def _screen_document(path: Path) -> None:
    reason = await asyncio.to_thread(inspect_pdf, path)
    if reason:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=reason)
    if (settings.DOCUMENT_SCAN_MODE or "off").strip().lower() == "clamav":
        try:
            signature = await clamav_scan(path)
        except ScannerUnavailable as exc:
            logger.error("Document scanner unavailable (%s); upload refused", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document scanning is unavailable, so the document was not stored. Please try again later.",
            ) from exc
        if signature:
            logger.warning("Uploaded document rejected by malware scan (%s)", signature)
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="The document was rejected by the malware scan and was not stored.",
            )


def storage_root() -> Path:
    root = Path(settings.PRIVATE_STORAGE_DIR).expanduser().resolve()
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    return root


def resolve_storage_path(storage_key: str) -> Path:
    """Maps a stored key to its path, refusing anything that would escape the storage root."""
    root = storage_root()
    path = (root / storage_key).resolve()
    if path.parent != root or not storage_key or "/" in storage_key or "\\" in storage_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    return path


def sanitize_filename(name: str) -> str:
    """Removes path traversal, CRLF, and quote characters from filename."""
    cleaned = Path(name).name
    cleaned = re.sub(r'[\r\n\t"\']', '_', cleaned)
    return cleaned.strip() or "document"


def validate_and_transcode_image(
    file_bytes: bytes,
    max_dim: int = 4096,
    max_pixels: int = 16_777_216,
    max_bytes: int = 5_242_880,
) -> tuple[bytes, str, str]:
    """Validates, decompresses within pixel bounds, verifies integrity, checks dimensions,
    strips metadata/EXIF/payloads, and re-encodes to raster format.
    Returns (cleaned_bytes, extension, mime_type).
    """
    if len(file_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image file exceeds maximum allowed size ({max_bytes // (1024 * 1024)} MB)",
        )

    # Immediate rejection of SVG and XML documents
    header_check = file_bytes[:4096].lower()
    if b"<svg" in header_check or b"<?xml" in header_check or b"<!doctype svg" in header_check:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="SVG format is not permitted for upload",
        )

    ImageFile.LOAD_TRUNCATED_IMAGES = False
    Image.MAX_IMAGE_PIXELS = max_pixels

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            # Stage 1: Fast verify
            stream = io.BytesIO(file_bytes)
            with Image.open(stream) as img:
                img.verify()
                fmt = (img.format or "").upper()
                if fmt not in ("PNG", "JPEG", "WEBP"):
                    raise HTTPException(
                        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                        detail=f"Unsupported image format '{fmt}'. Allowed formats: PNG, JPEG, WEBP.",
                    )

            # Stage 2: Full pixel decode and dimension validation
            stream.seek(0)
            with Image.open(stream) as img:
                img.load()
                w, h = img.size
                total = w * h
                if w > max_dim or h > max_dim or total > max_pixels:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Image dimensions ({w}x{h}, {total} pixels) exceed limits (max {max_dim}x{max_dim}, {max_pixels} pixels).",
                    )

                clean_buf = io.BytesIO()
                if fmt == "PNG":
                    mode = "RGBA" if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info) else "RGB"
                    clean_img = img.convert(mode)
                    clean_img.save(clean_buf, format="PNG", optimize=True)
                    ext = ".png"
                    mime = "image/png"
                elif fmt == "JPEG":
                    clean_img = img.convert("RGB")
                    clean_img.save(clean_buf, format="JPEG", quality=90, optimize=True)
                    ext = ".jpg"
                    mime = "image/jpeg"
                elif fmt == "WEBP":
                    mode = "RGBA" if img.mode in ("RGBA", "LA") else "RGB"
                    clean_img = img.convert(mode)
                    clean_img.save(clean_buf, format="WEBP", quality=90)
                    ext = ".webp"
                    mime = "image/webp"

                return clean_buf.getvalue(), ext, mime

    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image pixel density exceeds safety limits (decompression bomb detected).",
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Malformed or invalid image data: {type(exc).__name__}",
        ) from exc


def get_public_media_dir() -> Path:
    media_dir = Path(os.getenv("MEDIA_UPLOAD_DIR", "/var/lib/edenbounty/media")).expanduser().resolve()
    media_dir.mkdir(parents=True, exist_ok=True, mode=0o755)
    return media_dir


def store_public_media(content: bytes, ext: str) -> tuple[str, str, int]:
    """Stores public media in MEDIA_UPLOAD_DIR with unique filename and 'xb' mode.
    Never overwrites existing files. Returns (filename, url, size).
    """
    media_dir = get_public_media_dir()
    for _ in range(10):
        filename = f"{secrets.token_hex(16)}{ext}"
        target = media_dir / filename
        try:
            with target.open("xb") as f:
                target.chmod(0o644)
                f.write(content)
            return filename, f"/uploads/{filename}", len(content)
        except FileExistsError:
            continue
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Failed to generate a unique filename for public media",
    )


async def store_public_pdf(
    content: bytes, max_bytes: int = settings.MAX_DOCUMENT_BYTES
) -> tuple[str, str, int, str]:
    """Stores public PDF in MEDIA_UPLOAD_DIR.
    Validates %PDF- signature, structural inspection, and ClamAV if enabled.
    Returns (filename, url, size, sha256).
    """
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Document exceeds the size limit",
        )
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded document is empty",
        )
    if not content.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PDF documents are accepted",
        )
    media_dir = get_public_media_dir()
    target: Path | None = None
    for _ in range(10):
        filename = f"{secrets.token_hex(16)}.pdf"
        candidate = media_dir / filename
        try:
            with candidate.open("xb") as f:
                candidate.chmod(0o644)
                f.write(content)
            target = candidate
            break
        except FileExistsError:
            continue
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to generate a unique filename for public PDF",
        )

    try:
        await _screen_document(target)
    except BaseException:
        target.unlink(missing_ok=True)
        raise

    digest = hashlib.sha256(content).hexdigest()
    return target.name, f"/uploads/{target.name}", len(content), digest


def store_private_image(content: bytes, ext: str) -> tuple[str, str, int]:
    """Stores private image (e.g. director photo) in PRIVATE_STORAGE_DIR.
    Returns (storage_key, mime_type, size).
    """
    root = storage_root()
    storage_key = f"{secrets.token_hex(24)}{ext}"
    path = root / storage_key
    with path.open("xb") as f:
        path.chmod(0o600)
        f.write(content)
    mime = "image/png" if ext == ".png" else ("image/jpeg" if ext in (".jpg", ".jpeg") else "image/webp")
    return storage_key, mime, len(content)


async def store_private_pdf(
    content: bytes, max_bytes: int = settings.MAX_DOCUMENT_BYTES
) -> tuple[str, str, int, str]:
    """Stores private PDF (e.g. company profile PDF) in PRIVATE_STORAGE_DIR.
    Validates %PDF- signature, structural inspection, and ClamAV if enabled.
    Returns (storage_key, content_type, size, sha256).
    """
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Document exceeds the size limit",
        )
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded document is empty",
        )
    if not content.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PDF documents are accepted",
        )
    storage_key = f"{secrets.token_hex(24)}.pdf"
    path = storage_root() / storage_key
    try:
        with path.open("xb") as f:
            path.chmod(0o600)
            f.write(content)
        await _screen_document(path)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    digest = hashlib.sha256(content).hexdigest()
    return storage_key, "application/pdf", len(content), digest


async def store_upload(request: Request) -> tuple[str, str, int, str]:
    """Streams the request body to private storage.

    Returns (storage_key, content_type, size_bytes, sha256). Enforces the size limit while
    streaming (never trusting Content-Length), validates the file signature, refuses PDFs with
    active content and, when DOCUMENT_SCAN_MODE=clamav, scans with ClamAV (fail closed). A file
    that fails any check is deleted before the error is returned.
    """
    limit = settings.MAX_DOCUMENT_BYTES
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        raise HTTPException(status_code=413, detail="Document exceeds the size limit")

    storage_key = f"{secrets.token_hex(24)}.bin"
    path = storage_root() / storage_key
    digest = hashlib.sha256()
    size = 0
    head = b""
    try:
        with path.open("xb") as handle:
            path.chmod(0o600)
            async for chunk in request.stream():
                if not chunk:
                    continue
                size += len(chunk)
                if size > limit:
                    raise HTTPException(
                        status_code=413, detail="Document exceeds the size limit"
                    )
                if len(head) < 16:
                    head += chunk[: 16 - len(head)]
                digest.update(chunk)
                handle.write(chunk)
        if size == 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The uploaded document is empty")
        content_type = next((ct for ct, sig in _SIGNATURES.items() if head.startswith(sig)), None)
        if content_type is None:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Only PDF documents are accepted",
            )
        await _screen_document(path)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return storage_key, content_type, size, digest.hexdigest()


def remove_stored_file(storage_key: str | None) -> bool:
    """Best-effort cleanup used when the database insert that should own the file fails,
    or during two-phase replacement after transaction commit.
    """
    if not storage_key:
        return True
    try:
        resolve_storage_path(storage_key).unlink(missing_ok=True)
        return True
    except (HTTPException, OSError) as exc:
        logger.error(
            "Failed to delete stored file '%s' from disk (%s). File retained as orphan.",
            storage_key,
            exc,
        )
        return False


def remove_public_media(filename_or_url: str | None) -> bool:
    """Best-effort cleanup of public media file (e.g. during two-phase replacement or detachment).
    Safe against path traversal.
    """
    if not filename_or_url:
        return True
    try:
        raw = str(filename_or_url).strip()
        if ".." in raw:
            return False
        media_dir = get_public_media_dir()
        name = Path(raw).name
        if not name or name in (".", "..") or "/" in name or "\\" in name:
            return False
        target = (media_dir / name).resolve()
        if target.parent != media_dir:
            return False
        target.unlink(missing_ok=True)
        return True
    except OSError as exc:
        logger.error(
            "Failed to delete public media '%s' from disk (%s). File retained as orphan.",
            filename_or_url,
            exc,
        )
        return False


async def reconcile_new_public_media_on_commit_failure(
    url_or_filename: str,
    check_referenced_callback: Any,
) -> None:
    """Reconciles newly staged public media file after an ambiguous db.commit() failure.
    Deletes the file only if confirmed unreferenced. If confirmed referenced or uncertain,
    retains the file and logs for audit reconciliation.
    """
    try:
        is_ref = await check_referenced_callback(url_or_filename)
        if is_ref is False:
            logger.info("Reconciliation confirmed DB does not reference public media '%s'; deleting unreferenced file.", url_or_filename)
            remove_public_media(url_or_filename)
        else:
            logger.warning(
                "Commit failure outcome ambiguous or DB references public media '%s' (is_referenced=%s). Retaining file for reconciliation.",
                url_or_filename,
                is_ref,
            )
    except Exception as exc:  # noqa: BLE001
        logger.error(
            "Reconciliation check failed for public media '%s' (%s). Retaining file as orphan for reconciliation.",
            url_or_filename,
            exc,
        )


async def reconcile_new_file_on_commit_failure(
    storage_key: str,
    check_referenced_callback: Any,
) -> None:
    """Reconciles new storage file after an ambiguous db.commit() failure.
    Deletes the file only if confirmed unreferenced. If confirmed referenced or uncertain,
    retains the file and logs for audit reconciliation.
    """
    try:
        is_ref = await check_referenced_callback(storage_key)
        if is_ref is False:
            logger.info("Reconciliation confirmed DB does not reference '%s'; deleting unreferenced file.", storage_key)
            remove_stored_file(storage_key)
        else:
            logger.warning(
                "Commit failure outcome ambiguous or DB references '%s' (is_referenced=%s). Retaining file for reconciliation.",
                storage_key,
                is_ref,
            )
    except Exception as exc:  # noqa: BLE001
        logger.error(
            "Reconciliation check failed for '%s' (%s). Retaining file as orphan for reconciliation.",
            storage_key,
            exc,
        )
