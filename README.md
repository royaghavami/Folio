# Folio

Folio is a local research desk. It keeps papers, reading status, collections, tags, projects, notes, and a technical dictionary in a SQLite database on your machine. Metadata from Crossref, OpenAlex, arXiv, or a page is a suggestion until you save it. Files you already have can stay where they are.

The graph draws papers, notes, terms, and projects from the relationships you stored. It opens in 3D, and a flat view of the same records is still there. It does not invent links.

## Run it

Requirements: Python 3.12, Node.js 22.

```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
npm install
npm install --prefix frontend
cp .env.example .env
npm run dev
```

Open http://127.0.0.1:4317. The API listens on http://127.0.0.1:8787. The Vite server proxies `/api` to it.

The database is created on first launch at `data/folio.db`. Restarting does not wipe it.

## What you can do

- Add a reference from a DOI, a URL, a PDF upload, an absolute path, or by typing it.
- Correct the fetched fields before saving. Each field remembers whether it came from you or from a provider.
- Change reading status from the library list.
- Put one reference in several collections by dragging, or from the reference page.
- Write a note in Markdown and link it to more than one paper.
- Keep a dictionary of terms, with aliases, familiarity, and the papers and notes that use them.
- Search titles, abstracts, notes, definitions, aliases, and extracted PDF text.
- Back up from the dashboard, the command palette (`Ctrl` or `Cmd` + `K`), or `npm run backup`.

## Files that already live on disk

A browser cannot see the real path of a file you pick in a file dialog. Folio therefore has two honest options:

1. **Upload** copies the bytes into `data/storage`.
2. **Register a path** stores the absolute path and never copies or moves the file.

Registered paths must sit inside a library root. The defaults are `data/storage` and `data/inbox`. Add your own folders in `.env`:

```bash
FOLIO_LIBRARY_ROOTS=/home/you/papers
```

Separate several folders with `:` on macOS and Linux, or `;` on Windows. Opening a file uses the attachment id, checks that the resolved path is still inside a root, and only then calls the operating system. There is no endpoint that runs a shell command or reads an arbitrary path.

`Browse` on the add screen asks the machine running the API for a native file dialog. On a headless machine, paste the path instead.

## Backup and restore

`npm run backup` writes `data/backups/folio-YYYYMMDD-HHMMSS.zip`. The zip contains `folio.db` and the managed `storage/` tree. External files are not copied, because they were never Folio's to move.

To restore, stop Folio, replace `data/folio.db` with `folio.db` from the zip, and replace `data/storage` with the zip's `storage` folder.

You can also download a backup from `GET /api/maintenance/backups/{filename}` after creating one with `POST /api/maintenance/backup`.

## Tests

```bash
npm test
```

Backend tests use Pytest and a temporary database. Frontend tests use Vitest.

## Layout

- `backend/app/api` — HTTP routes
- `backend/app/services` — rules, metadata providers, files, search
- `backend/app/models` — relational schema, including tables reserved for later phases
- `backend/alembic` — migrations, including the FTS5 index
- `frontend/src` — the desk interface
- `PROJECT_PLAN.md` — architecture and phases
- `WORKLOG.md` — what was decided while building

API documentation is the OpenAPI document at `http://127.0.0.1:8787/docs` while the API is running.

## Offline

The library, search, collections, and backups work without a network. DOI and URL lookup need the network and fail cleanly when a provider does not answer. No model is called. `backend/app/intelligence/provider.py` is the empty slot for a future local assistant.
