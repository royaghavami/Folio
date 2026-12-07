"""Immutable local image assets referenced by note Markdown, including unsaved drafts."""

import re
from hashlib import sha256

import pymupdf

from app.config import Settings
from app.errors import AppError
from app.services.files import contained_file

MAX_IMAGE_BYTES = 10 * 1024 * 1024
IMAGE_TYPES = {"png": "image/png", "jpg": "image/jpeg", "gif": "image/gif"}


def save_image(settings: Settings, payload: bytes) -> str:
    extension = None
    if payload.startswith(b"\x89PNG\r\n\x1a\n"):
        extension = "png"
    elif payload.startswith(b"\xff\xd8\xff"):
        extension = "jpg"
    elif payload.startswith((b"GIF87a", b"GIF89a")):
        extension = "gif"
    if extension is None:
        raise AppError("Choose a PNG, JPEG, or GIF image.", status_code=415, code="invalid_image")
    try:
        pixmap = pymupdf.Pixmap(payload)
        if pixmap.width * pixmap.height > 40_000_000:
            raise ValueError("Image exceeds 40 megapixels")
    except Exception as exc:
        raise AppError("That image is damaged or exceeds 40 megapixels.", status_code=422, code="invalid_image") from exc
    name = f"{sha256(payload).hexdigest()}.{extension}"
    folder = settings.storage_dir / "note-images"
    folder.mkdir(parents=True, exist_ok=True)
    destination = folder / name
    if not destination.exists():
        destination.write_bytes(payload)
    return name


def image_file(settings: Settings, name: str):
    if not re.fullmatch(r"[0-9a-f]{64}\.(png|jpg|gif)", name):
        raise AppError("Image not found.", status_code=404, code="not_found")
    path = contained_file(settings.storage_dir / "note-images", name)
    if path is None:
        raise AppError("Image not found.", status_code=404, code="not_found")
    return path, IMAGE_TYPES[path.suffix[1:]]
