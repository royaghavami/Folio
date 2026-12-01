from __future__ import annotations

import os
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Runtime configuration. Environment variables use the FOLIO_ prefix."""

    model_config = SettingsConfigDict(
        env_prefix="FOLIO_",
        env_file=REPO_ROOT / ".env",
        extra="ignore",
    )

    data_dir: Path = REPO_ROOT / "data"
    library_roots: str = ""
    host: str = "127.0.0.1"
    port: int = 8787
    cors_origins: str = "http://127.0.0.1:4317,http://localhost:4317"
    mailto: str = "folio@localhost"
    metadata_timeout_seconds: float = 8.0
    allow_external_files: bool = True
    max_upload_bytes: int = Field(default=80 * 1024 * 1024)

    @field_validator("data_dir", mode="before")
    @classmethod
    def _absolute_data_dir(cls, value: str | Path) -> Path:
        return Path(value).expanduser().resolve()

    @property
    def database_path(self) -> Path:
        return self.data_dir / "folio.db"

    @property
    def database_url(self) -> str:
        return "sqlite:///" + self.database_path.as_posix()

    @property
    def storage_dir(self) -> Path:
        return self.data_dir / "storage"

    @property
    def inbox_dir(self) -> Path:
        return self.data_dir / "inbox"

    @property
    def backup_dir(self) -> Path:
        return self.data_dir / "backups"

    @property
    def incoming_dir(self) -> Path:
        return self.data_dir / "incoming"

    def ensure_dirs(self) -> None:
        for path in (
            self.data_dir,
            self.storage_dir,
            self.inbox_dir,
            self.backup_dir,
            self.incoming_dir,
        ):
            path.mkdir(parents=True, exist_ok=True)

    def library_root_paths(self) -> list[Path]:
        roots = [self.storage_dir, self.inbox_dir]
        raw = self.library_roots.strip()
        if raw:
            for part in raw.split(os.pathsep):
                if part.strip():
                    roots.append(Path(part.strip()).expanduser().resolve())
        return roots

    def origin_list(self) -> list[str]:
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]
