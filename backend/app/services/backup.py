from __future__ import annotations

import sqlite3
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from app.config import Settings
from app.errors import AppError
from app.schemas import BackupOut

_NAME = __import__("re").compile(r"^folio-\d{8}-\d{6}\.zip$")


def create_backup(settings: Settings) -> Path:
    settings.ensure_dirs()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    zip_path = settings.backup_dir / f"folio-{stamp}.zip"
    temporary = settings.backup_dir / f".tmp-{stamp}.db"
    if not settings.database_path.exists():
        raise AppError("The database has not been created yet.", status_code=400, code="no_database")
    source = sqlite3.connect(settings.database_path)
    try:
        destination = sqlite3.connect(temporary)
        try:
            source.backup(destination)
        finally:
            destination.close()
    finally:
        source.close()
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.write(temporary, "folio.db")
        if settings.storage_dir.exists():
            for file_path in settings.storage_dir.rglob("*"):
                if file_path.is_file():
                    archive.write(file_path, Path("storage") / file_path.relative_to(settings.storage_dir))
    temporary.unlink(missing_ok=True)
    return zip_path


def list_backups(settings: Settings) -> list[BackupOut]:
    settings.ensure_dirs()
    items: list[BackupOut] = []
    for path in sorted(settings.backup_dir.glob("folio-*.zip"), reverse=True):
        if not _NAME.match(path.name):
            continue
        stamp = datetime.strptime(path.stem.removeprefix("folio-"), "%Y%m%d-%H%M%S").replace(tzinfo=timezone.utc)
        items.append(BackupOut(filename=path.name, created_at=stamp, byte_size=path.stat().st_size))
    return items


def backup_file(settings: Settings, filename: str) -> Path:
    if not _NAME.match(filename):
        raise AppError("Unknown backup.", status_code=404, code="not_found")
    path = settings.backup_dir / filename
    if not path.is_file():
        raise AppError("Unknown backup.", status_code=404, code="not_found")
    return path
