import argparse
import json
from pathlib import Path

from app.config import Settings
from app.main import create_app
from app.migrate import upgrade_database
from app.services.backup import create_backup


def main() -> None:
    parser = argparse.ArgumentParser(prog="folio")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("migrate")
    sub.add_parser("backup")
    openapi = sub.add_parser("openapi")
    openapi.add_argument("--out", type=Path, default=Path("openapi.json"))
    args = parser.parse_args()
    settings = Settings()
    if args.command == "migrate":
        upgrade_database(settings)
        print(settings.database_path)
        return
    if args.command == "backup":
        upgrade_database(settings)
        path = create_backup(settings)
        print(path)
        return
    app = create_app(settings)
    args.out.write_text(json.dumps(app.openapi(), indent=2))
    print(args.out)


if __name__ == "__main__":
    main()
