from pathlib import Path

from alembic import command
from alembic.config import Config

from app.config import Settings

BACKEND_ROOT = Path(__file__).resolve().parents[1]


def upgrade_database(settings: Settings) -> None:
    settings.ensure_dirs()
    config = Config(str(BACKEND_ROOT / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_ROOT / "alembic"))
    config.set_main_option("sqlalchemy.url", settings.database_url)
    command.upgrade(config, "head")
