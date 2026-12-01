from __future__ import annotations

import hashlib
import os
import platform
import re
import shutil
import subprocess
from pathlib import Path

from app.config import Settings
from app.errors import AppError
from app.textutil import safe_filename

MAX_STORED_TEXT = 500_000
_IMPORT_TOKEN = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def resolve_allowed_file(settings: Settings, raw_path: str) -> Path:
    if not settings.allow_external_files:
        raise AppError(
            "External file references are disabled.",
            status_code=403,
            code="external_files_disabled",
        )
    candidate = Path(raw_path).expanduser()
    if not candidate.is_absolute():
        raise AppError("Use an absolute file path.", status_code=400, code="path_not_absolute")
    try:
        resolved = candidate.resolve(strict=True)
    except FileNotFoundError as exc:
        raise AppError("That file could not be found.", status_code=404, code="file_not_found") from exc
    if not resolved.is_file():
        raise AppError("That path is not a file.", status_code=400, code="not_a_file")
    if not _is_within_roots(resolved, settings):
        raise AppError(
            "That file is outside the configured library folders. "
            "Add its directory to FOLIO_LIBRARY_ROOTS, or upload a copy instead.",
            status_code=403,
            code="path_not_allowed",
        )
    return resolved


def _is_within_roots(resolved: Path, settings: Settings) -> bool:
    for root in settings.library_root_paths():
        try:
            root_resolved = root.resolve()
        except FileNotFoundError:
            continue
        if resolved == root_resolved or root_resolved in resolved.parents:
            return True
    return False


def attachment_path(settings: Settings, attachment) -> Path | None:  # type: ignore[no-untyped-def]
    if attachment.storage_mode == "managed":
        if not attachment.stored_relative_path:
            return None
        root = settings.storage_dir.resolve()
        candidate = (settings.storage_dir / attachment.stored_relative_path).resolve()
        if root not in candidate.parents and candidate != root:
            return None
        return candidate
    if not attachment.external_path:
        return None
    try:
        return resolve_allowed_file(settings, attachment.external_path)
    except AppError:
        return None


def write_managed_bytes(settings: Settings, resource_id: str, attachment_id: str, filename: str, payload: bytes) -> str:
    relative = f"{resource_id}/{attachment_id}_{safe_filename(filename)}"
    destination = settings.storage_dir / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(payload)
    return relative


def move_into_storage(settings: Settings, source: Path, resource_id: str, attachment_id: str, filename: str) -> str:
    relative = f"{resource_id}/{attachment_id}_{safe_filename(filename)}"
    destination = settings.storage_dir / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(str(source), destination)
    return relative


def remove_managed_file(settings: Settings, attachment) -> None:  # type: ignore[no-untyped-def]
    if attachment.storage_mode != "managed" or not attachment.stored_relative_path:
        return
    path = attachment_path(settings, attachment)
    if path and path.is_file():
        path.unlink()
    parent = settings.storage_dir / attachment.stored_relative_path.split("/")[0]
    if parent.is_dir() and not any(parent.iterdir()):
        parent.rmdir()


def open_with_os(path: Path) -> None:
    system = platform.system()
    if system == "Windows":
        os.startfile(path)  # type: ignore[attr-defined]
        return
    command = ["open", str(path)] if system == "Darwin" else ["xdg-open", str(path)]
    if system != "Darwin" and shutil.which("xdg-open") is None:
        raise AppError(
            "This machine has no xdg-open handler. Use Open in Folio instead.",
            status_code=501,
            code="no_opener",
        )
    subprocess.run(command, check=False, timeout=10)


def pick_file_dialog() -> str | None:
    has_display = bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))
    if not has_display:
        raise AppError(
            "No graphical file dialog is available. Paste an absolute path.",
            status_code=400,
            code="no_file_dialog",
        )
    if shutil.which("zenity"):
        completed = subprocess.run(
            ["zenity", "--file-selection", "--title=Choose a research file"],
            capture_output=True,
            text=True,
            timeout=180,
            check=False,
        )
        if completed.returncode != 0:
            return None
        chosen = completed.stdout.strip()
        return chosen or None
    try:
        import tkinter as tk
        from tkinter import filedialog
    except Exception as exc:  # noqa: BLE001
        raise AppError(
            "No graphical file dialog is available. Paste an absolute path.",
            status_code=400,
            code="no_file_dialog",
        ) from exc
    root = tk.Tk()
    root.withdraw()
    chosen = filedialog.askopenfilename(title="Choose a research file")
    root.destroy()
    return chosen or None


def read_capped(handle, limit: int) -> bytes:
    """Read at most `limit` bytes, then one extra byte so an oversized body can be rejected."""
    payload = handle.read(limit + 1)
    if payload is None:
        payload = b""
    if len(payload) > limit:
        raise AppError("That file is larger than the 80 MB limit.", status_code=413, code="file_too_large")
    return payload


def contained_file(root: Path, relative: str) -> Path | None:
    """Return a file inside root, or None when the path escapes or is not a file."""
    if not relative or relative.startswith(("/", "\\")) or ".." in Path(relative).parts:
        return None
    root_resolved = root.resolve()
    candidate = (root / relative).resolve()
    if candidate != root_resolved and root_resolved not in candidate.parents:
        return None
    if not candidate.is_file():
        return None
    return candidate


def save_incoming(settings: Settings, token: str, filename: str, payload: bytes) -> Path:
    folder = _incoming_folder(settings, token)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / safe_filename(filename)
    path.write_bytes(payload)
    return path


def incoming_file(settings: Settings, token: str) -> Path:
    folder = _incoming_folder(settings, token)
    if not folder.is_dir():
        raise AppError("That import expired. Drop the file again.", status_code=404, code="token_expired")
    files = [path for path in folder.iterdir() if path.is_file()]
    if not files:
        raise AppError("That import expired. Drop the file again.", status_code=404, code="token_expired")
    return files[0]


def _incoming_folder(settings: Settings, token: str) -> Path:
    if not _IMPORT_TOKEN.fullmatch(token or ""):
        raise AppError("That import expired. Drop the file again.", status_code=404, code="token_expired")
    root = settings.incoming_dir.resolve()
    folder = (settings.incoming_dir / token).resolve()
    if folder != root and root not in folder.parents:
        raise AppError("That import expired. Drop the file again.", status_code=404, code="token_expired")
    return folder


def discard_incoming(settings: Settings, token: str) -> None:
    try:
        folder = _incoming_folder(settings, token)
    except AppError:
        return
    if folder.is_dir():
        shutil.rmtree(folder, ignore_errors=True)


def sweep_incoming(settings: Settings, max_age_seconds: int = 48 * 3600) -> None:
    import time

    if not settings.incoming_dir.exists():
        return
    cutoff = time.time() - max_age_seconds
    for child in settings.incoming_dir.iterdir():
        try:
            if child.is_dir() and child.stat().st_mtime < cutoff:
                shutil.rmtree(child, ignore_errors=True)
        except OSError:
            continue
