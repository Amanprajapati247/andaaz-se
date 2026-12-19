from __future__ import annotations

import re
import threading
import time
from collections import defaultdict, deque
from pathlib import Path

from fastapi import HTTPException, Request, UploadFile

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".m4v"}
ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_MEDIA_SERVE_EXTENSIONS = ALLOWED_VIDEO_EXTENSIONS | ALLOWED_IMAGE_EXTENSIONS


class SlidingWindowRateLimiter:
    """Thread-safe per-IP sliding window rate limiter for public API protection."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, limit: int, window_sec: int) -> None:
        now = time.monotonic()
        cutoff = now - window_sec
        with self._lock:
            q = self._buckets[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(window_sec - (now - q[0])))
                raise HTTPException(
                    status_code=429,
                    detail="Too many requests. Please wait a moment and try again.",
                    headers={"Retry-After": str(retry_after)},
                )
            q.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()


def get_client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def get_caller_owner_id(request: Request) -> str:
    """Resolve stable caller identity from optional bearer token sub or X-Session-Id."""
    sess = (request.headers.get("x-session-id") or "").strip()
    if sess and re.fullmatch(r"[A-Za-z0-9_-]{8,64}", sess):
        return f"sess:{sess}"
    return "anon"


async def read_validated_upload(
    upload: UploadFile,
    *,
    max_bytes: int,
    allowed_extensions: set[str],
    expected_mime_prefix: str,
    label: str,
) -> tuple[str, bytes]:
    """Stream an UploadFile in chunks with strict size cap and extension/MIME checks."""
    filename = Path(upload.filename or "").name or f"upload{next(iter(allowed_extensions))}"
    ext = Path(filename).suffix.lower()
    content_type = (upload.content_type or "").lower()

    if ext not in allowed_extensions:
        allowed_str = ", ".join(sorted(allowed_extensions))
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported {label} format '{ext or 'unknown'}'. Allowed: {allowed_str}.",
        )

    if content_type and not (
        content_type.startswith(expected_mime_prefix)
        or content_type == "application/octet-stream"
    ):
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported {label} media type '{content_type}'.",
        )

    chunks: list[bytes] = []
    total = 0
    chunk_size = 1024 * 1024  # 1 MB
    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            max_mb = max_bytes // (1024 * 1024)
            raise HTTPException(
                status_code=413,
                detail=f"{label.capitalize()} exceeds the {max_mb} MB size limit.",
            )
        chunks.append(chunk)

    data = b"".join(chunks)
    if not data:
        raise HTTPException(status_code=400, detail=f"Uploaded {label} file is empty.")

    # Basic image magic-byte validation to block spoofed files
    if expected_mime_prefix == "image/":
        is_jpg = data.startswith(b"\xff\xd8\xff")
        is_png = data.startswith(b"\x89PNG\r\n\x1a\n")
        is_webp = len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
        if not (is_jpg or is_png or is_webp):
            raise HTTPException(status_code=415, detail="Invalid image file contents.")

    return filename, data


def validate_safe_media_key(s3_key: str) -> str:
    """Restrict /media/{s3_key} access strictly to recipe media artifacts."""
    clean = s3_key.lstrip("/")
    if ".." in clean or "\\" in clean or not clean.startswith("recipes/"):
        raise HTTPException(status_code=403, detail="Access denied for requested media path.")
    ext = Path(clean).suffix.lower()
    if ext not in ALLOWED_MEDIA_SERVE_EXTENSIONS:
        raise HTTPException(status_code=403, detail="Requested file type cannot be served.")
    return clean
