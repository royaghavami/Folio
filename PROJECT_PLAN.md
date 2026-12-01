# Folio — Project Plan

## Status after Phase 1

Phase 1 is usable. You can add references from a DOI, URL, PDF, or local path, keep them across restarts, organize them, search them, and back up the database.

Shipped: scaffolding, Alembic schema (including reserved notes, dictionary, and relationship tables), dark desk UI, dashboard, library CRUD, metadata preview before save, external and managed files, collections with drag-and-drop membership and manual reorder, tags, projects, FTS search, zip backup, Pytest and Vitest.

Not shipped, and not shown as if they work: dictionary, standalone notes, knowledge graph, citation export, in-app restore, semantic search, and any language model. Deterministic “related in your library” suggestions (shared authors, keywords, tags) are included because they do not invent anything.

Folio is a local-first research desk for collecting literature, keeping reading state, organizing collections and projects, and (in later phases) linking notes, concepts, and a knowledge graph. It is a personal tool, not a hosted multi-user product.

The first milestone is a usable vertical slice: a polished dark interface, a real SQLite database, and a library you can fill from a DOI, a URL, a PDF upload, or a path to a file already on disk.

## Decisions

### Repository layout

```
backend/          FastAPI application, migrations, tests
frontend/         Vite + React + TypeScript client
data/             SQLite database, managed files, backups (gitignored)
PROJECT_PLAN.md
WORKLOG.md
README.md
.env.example
```

The frontend never talks to SQLite. It calls a versioned REST API under `/api`. OpenAPI is the contract. The client keeps generated TypeScript types in `frontend/src/types/api.generated.ts` and a thin hand-written wrapper in `frontend/src/lib/api.ts`.

### Why this shape

- **Services own transactions and rules.** Route handlers validate input, call a service, and map errors. There is no second copy of business rules in the client and no per-table repository interface that would only forward to SQLAlchemy. A repository layer can appear later if a service grows past one persistence style.
- **Phase-2 tables exist in the first migration.** Notes, dictionary entries, and graph relationships are created up front so later phases add behavior instead of reshaping core keys. Their APIs and screens are not part of this release, and the interface does not pretend they are.
- **Search is a document index, not a query scattered across pages.** `search_documents` holds one row per entity. SQLite FTS5 (`search_fts`) indexes `title` and `body`. Resource saves refresh that row inside the same transaction. A future semantic index can key off `entity_type` + `entity_id` without replacing FTS.
- **Metadata is suggestive until the user saves it.** Lookup endpoints return a preview and a field-by-field source. Nothing is written until create/update. `resources.field_origins` records the current source of each field (`crossref`, `openalex`, `arxiv`, `html`, `pdf`, `manual`). A refresh proposes a diff and applies only the fields the user accepts, and never a field whose origin is `manual`.
- **External files stay where they are.** An attachment is either `external` (absolute path, never copied) or `managed` (copied under `data/storage`). The API opens and streams files only by attachment id, and only after the resolved path is confirmed to sit inside a configured library root. There is no general-purpose path or shell endpoint.
- **Identifiers.** Primary keys are UUID strings so exports and future sync do not depend on SQLite rowids. FTS uses its own integer rowid via `search_documents.id`.

### Stack

| Layer | Choice |
| --- | --- |
| UI | React, TypeScript, Vite, Tailwind, shadcn/ui, Lucide, React Router, dnd-kit |
| API | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2 |
| Database | SQLite (WAL, foreign keys on) via Alembic migrations |
| Search | FTS5 with the porter tokenizer |
| PDF | PyMuPDF for metadata and text extraction on import |
| Metadata | Crossref, OpenAlex, arXiv, HTML citation meta tags. All optional; timeouts are short; failure falls back to manual entry |
| Tests | Pytest; Vitest + Testing Library |

React Flow is intentionally not installed until the knowledge graph phase.

### Local file constraint

A browser cannot see the real path of a file the user picks in a file input. Folio therefore has two honest paths:

1. **Upload** — the browser sends bytes. The server stores a managed copy.
2. **Register an existing file** — the user supplies an absolute path (typed, or chosen by a native dialog on the machine running the API). The file is referenced in place and is never copied.

The native dialog is a convenience. The path it returns is still checked against library roots, because the client could send any string.

Default readable roots are the managed storage directory and `data/inbox`. Add paper folders with `FOLIO_LIBRARY_ROOTS` (path-separator-separated). Copying or opening `/etc/passwd` through the API is rejected.

### Database (migration 001)

Phase 1 is fully used. Later-phase tables are created empty.

**In use now**

- `resources` — bibliographic identity, reading status, progress, rating, personal notes, takeaways, questions, findings, limitations, per-field provenance.
- `authors`, `resource_authors` — ordered authorship.
- `resource_keywords` — metadata keywords, distinct from user tags.
- `attachments`, `attachment_texts` — external or managed files, plus extracted text.
- `collections`, `collection_resources` — nested collections, many-to-many membership, order.
- `tags`, `resource_tags`.
- `projects`, `project_resources` — named research efforts with a status.
- `metadata_events` — append-only record of lookups and accepted refreshes.
- `search_documents`, `search_fts` — full-text index.

**Reserved for later phases (no API yet)**

- `notes`, `note_links` — notes that can point at many resources, concepts, or projects, including a page label.
- `dictionary_entries`, `dictionary_aliases`, `dictionary_relations` — terms, abbreviations, related concepts. `familiarity` is the hook for a future review schedule.
- `relationships` — typed edges (`related_to`, `cites`, `explains`, `implements`, `extends`, `contradicts`, `compares_with`, `uses`, `depends_on`) independent of any graph widget.

Reading status values: `to_read`, `reading`, `read`, `reference_only`, `archived`.

Resource types: `paper`, `book`, `book_chapter`, `journal_article`, `conference_paper`, `technical_report`, `website`, `documentation`, `video`, `other`.

### API (v1)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness and database path |
| GET | `/api/dashboard` | Counts, queues, recent resources, projects |
| POST | `/api/metadata/lookup` | DOI or URL preview, duplicates, no write |
| POST | `/api/metadata/pdf` | Upload a PDF, return a preview and a short-lived token |
| POST | `/api/metadata/path` | Inspect a path inside the library roots |
| GET/POST | `/api/resources` | List and create |
| GET/PATCH/DELETE | `/api/resources/{id}` | Read, update, delete |
| POST | `/api/resources/{id}/touch` | Mark accessed |
| POST | `/api/resources/{id}/metadata/preview` | Propose refreshed metadata |
| POST | `/api/resources/{id}/metadata/apply` | Apply accepted fields |
| POST/DELETE | `/api/resources/{id}/tags` | Assign or remove tags |
| GET/POST | `/api/attachments` | Register an external path or upload a managed file |
| GET | `/api/attachments/{id}/file` | Stream a registered file |
| POST | `/api/attachments/{id}/open` | Open it with the OS file handler |
| POST | `/api/attachments/{id}/relink` | Point an external file at a new path |
| DELETE | `/api/attachments/{id}` | Remove the record; managed bytes are deleted, external files are not |
| GET/POST | `/api/collections` | List tree and create |
| PATCH/DELETE | `/api/collections/{id}` | Rename, reparent, delete |
| POST | `/api/collections/reorder` | Persist sibling order |
| POST/DELETE | `/api/collections/{id}/resources/{resource_id}` | Membership |
| GET/POST | `/api/tags` | List and create |
| GET/POST/PATCH/DELETE | `/api/projects` | Project CRUD |
| POST/DELETE | `/api/projects/{id}/resources/{resource_id}` | Membership |
| GET | `/api/search` | FTS query with type filter and sort |
| POST | `/api/maintenance/backup` | Consistent SQLite backup plus managed files, as a zip |

Deletes of resources, collections, projects, and tags ask for confirmation in the UI. Deleting a collection does not delete its resources. Deleting a resource deletes memberships and managed attachments for that resource only.

### Intelligence boundary

`backend/app/intelligence/provider.py` defines a `ResearchAssistant` protocol with methods for summarize, extract concepts, and embed. `NullResearchAssistant` is the default and returns “not configured”. No network model is called. Recommendations in this release are deterministic: shared keywords, shared authors, and shared tags, computed in SQL.

### Duplicate policy

A create or lookup reports duplicates when any of these match:

- the same normalized DOI
- the same SHA-256 file hash
- the same normalized title and the same publication year (year may be missing on either side, in which case title alone matches only when it is at least 12 characters)

The user can still save. Folio does not silently merge.

### Client

Persistent sidebar, command palette (`Ctrl/Cmd+K`), brass-on-charcoal theme, dense library list, resource page with immediate reading-status changes, collection tree with drag-and-drop membership, project list, and search results that name the entity type. Undo for collection membership is a toast that calls the inverse request.

Dictionary, notes, and the knowledge graph are absent from navigation until they work.

### Backup

`POST /api/maintenance/backup` uses the SQLite online backup API, copies `data/storage`, and writes `data/backups/folio-YYYYMMDD-HHMMSS.zip`. The same action is available as `python -m app.cli backup`. Restore is a documented manual step in this phase (stop the app, replace `data/folio.db` and `data/storage` from the zip). An in-app restore that could destroy data stays out until there is a tested dry-run.

### Risks

| Risk | Mitigation |
| --- | --- |
| Metadata providers change or rate-limit | Short timeouts, ordered fallbacks, manual entry always works offline |
| FTS drift | Index updates run in the same transaction as the entity write; tests cover them |
| External-file API used as a file reader | Allowlist of roots, attachment-id only for read/open, no shell strings |
| Browser cannot supply absolute paths | Explicit path registration plus optional native picker |
| Large PDF text | Stored in `attachment_texts`, not on the resource row; FTS indexes a bounded excerpt plus the full body |
| Schema churn in phase 2 | Core future tables ship in migration 001 |

## Phases

### Phase 1 — Foundation and library (this release)

Scaffolding, migrations, design system, dashboard, library CRUD, DOI/URL/PDF/path intake with review before save, external and managed files, open and relink, collections, tags, projects, drag-and-drop membership, FTS search, backup, tests.

### Phase 2 — Knowledge management

Dictionary and notes APIs and screens, markdown, backlinks, cross-links, term detection against the dictionary, search over notes and terms.

### Phase 3 — Graph and research tools

Relationship API, React Flow local graph, literature comparison, citation export, richer reading queue.

### Phase 4 — Automation

Stronger PDF indexing, keyword suggestions, related-resource panel, pluggable assistant, optional local model, semantic search beside FTS.

### Phase 5 — Refinement

Deeper keyboard shortcuts, in-app restore with a dry run, performance, broader tests, polish.

## Phase 1 acceptance

The application starts locally, keeps data across restarts, retrieves metadata for a DOI or URL, stores an uploaded or referenced PDF, opens a registered file, searches by title, supports collections and tags including multi-collection membership and drag-and-drop, edits resource fields, changes reading status, and writes a database backup.
