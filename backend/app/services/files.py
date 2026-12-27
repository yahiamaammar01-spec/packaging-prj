"""Upload handling: size limits, extension + content checks, random server-side names."""

import io
import uuid
from pathlib import Path

from fastapi import UploadFile
from PIL import Image, UnidentifiedImageError

from app.core.config import get_settings
from app.core.errors import AppError

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp"}
IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
# Design files customers commonly send for printing. Served only to staff, always as attachments.
QUOTATION_EXT = IMAGE_EXT | {".pdf", ".svg", ".ai", ".eps", ".psd", ".zip"}
PDF_MAGIC = b"%PDF"


def _read_limited(upload: UploadFile) -> bytes:
    limit = get_settings().max_upload_mb * 1024 * 1024
    data = upload.file.read(limit + 1)
    if len(data) > limit:
        raise AppError(f"File too large (max {get_settings().max_upload_mb} MB)", "file_too_large", 413)
    if not data:
        raise AppError("Empty file", "empty_file", 422)
    return data


def _ext(upload: UploadFile) -> str:
    return Path(upload.filename or "").suffix.lower()


def save_product_image(upload: UploadFile) -> tuple[str, str]:
    """Returns (public_url, stored_relative_path)."""
    ext = _ext(upload)
    if ext not in IMAGE_EXT:
        raise AppError("Images must be JPG, PNG or WEBP", "invalid_file_type", 415)
    data = _read_limited(upload)
    try:
        with Image.open(io.BytesIO(data)) as img:
            img.verify()
            if img.format not in IMAGE_FORMATS:
                raise AppError("Unsupported image format", "invalid_file_type", 415)
    # Pillow reports damaged files as SyntaxError/ValueError (e.g. bad PNG checksum), not only OSError.
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise AppError("File is not a valid image", "invalid_image", 415) from exc
    folder = get_settings().public_media_path / "products"
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}{'.jpg' if ext == '.jpeg' else ext}"
    (folder / name).write_bytes(data)
    return f"/media/products/{name}", f"public/products/{name}"


def save_quotation_file(upload: UploadFile, reference: str) -> tuple[str, int, str]:
    """Returns (stored_relative_path, size, content_type)."""
    ext = _ext(upload)
    if ext not in QUOTATION_EXT:
        raise AppError("Allowed files: images, PDF, SVG, AI, EPS, PSD, ZIP", "invalid_file_type", 415)
    data = _read_limited(upload)
    if ext in IMAGE_EXT:
        try:
            with Image.open(io.BytesIO(data)) as img:
                img.verify()
        except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
            raise AppError("File is not a valid image", "invalid_image", 415) from exc
    if ext == ".pdf" and not data.startswith(PDF_MAGIC):
        raise AppError("File is not a valid PDF", "invalid_file", 415)
    folder = get_settings().private_media_path / "quotations" / reference
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}{ext}"
    (folder / name).write_bytes(data)
    content_type = upload.content_type or "application/octet-stream"
    return f"private/quotations/{reference}/{name}", len(data), content_type


def absolute(stored_path: str) -> Path:
    root = get_settings().upload_path
    path = (root / stored_path).resolve()
    if root not in path.parents:
        raise AppError("Invalid file path", "invalid_path", 400)
    return path


def delete_stored(stored_path: str | None) -> None:
    if not stored_path:
        return
    try:
        absolute(stored_path).unlink(missing_ok=True)
    except AppError:
        pass
