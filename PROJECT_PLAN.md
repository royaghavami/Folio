# Folio — Project Plan

## Status after Phase 3

The desk now has a knowledge graph over the records you already keep. Papers, notes, terms, and projects are nodes. Edges are the relationships stored in the database. Nothing is inferred.

Shipped with the graph: citation count as an optional number on a paper, neighborhood focus, filters, and a way to add or remove a relationship from the graph or from a record page.

Not shipped: spaced repetition, citation export, in-app restore, semantic search, and any language model. Reading fields on a paper are still not notes.

## Foundation review

Reviewed before Phase 2. The service layer, SQLite schema, and allowlisted file access are sound enough to build on. No migration was required, and existing library data is unchanged.

Fixed, because they would corrupt search or fail ordinary edits:

- Deleting a tag that was still on a paper raised an internal error. The tag relationship now deletes its links, and the papers are reindexed in the same transaction.
- Renaming or deleting a collection or project left the old name in the full-text index, including papers that lived only in a nested collection. Those writes reindex the affected papers.
- An import token in a create request was joined onto the incoming folder as a path. Tokens must now be UUIDs, and the resolved folder must stay inside `data/incoming`.
- Built frontend files, once `frontend/dist` exists, are served only when the resolved path stays inside that directory.
- Uploads are rejected after `max_upload_bytes` plus one byte, instead of reading an unbounded body and then checking.
- A failed request rolls the database session back before the session is closed.
- The API client no longer throws a JSON parse error when a response is not JSON.
- Project titles navigate inside the app. A page error boundary keeps a crash from blanking the window.

Left in place on purpose:

- The library list does not yet expose the tag, collection, and project filters the API already accepts. Library search orders by date added, while the search page orders by BM25.
- Duplicate DOIs are allowed. The warning is the control, not a unique index.
- Authors with no remaining papers are kept, so a later paper can reuse the same author row.
- Reading notes still live in columns on `resources`. That is the Phase 1 shape. Phase 2 should add note records and leave those columns as the quick reading fields.
- `GET /resources/{id}/related` and the attachment routes return the right JSON but are not all declared with response models. Do not invent a second client for them.
- PDF text in the index is capped. The full extraction stays in `attachment_texts`.
- There is no background job queue. Metadata fetches happen inside the request.
- Frontend tests cover formatting, the status control, and the command palette. Page flows are covered by the API tests and by using the desk.
- Restore is still a manual file replacement.

The plan text that mentioned generated types at `frontend/src/types/api.generated.ts` was ahead of the code. The client types are handwritten in `frontend/src/types.ts`.

## Phase 2 decisions

Notes, terms, and papers stay separate rows. A note is not a column on a paper.

- Note targets live in `note_links` (`resource`, `dictionary_entry`, `project`, `note`), unique per note and target. They are not copied into `relationships`, because a link can carry a page label and the graph phase should not see the same edge twice.
- A paper’s concepts live in `relationships`: source `resource`, target `dictionary_entry`, relation `introduces` or `discusses`.
- Related terms stay in `dictionary_relations`, stored in one direction and read from either side.
- Aliases and abbreviations share `dictionary_aliases`, with a `kind` column. A normalized alias cannot match another term.
- Tags reuse the existing `tags` table through `note_tags` and `dictionary_tags`.
- `notes.pinned` and `notes.archived` are flags. An archived note leaves the search index and stays in the archived list.
- Familiarity remains an integer: new 0, learning 1, familiar 2, mastered 3. The API also accepts those words. There is no review schedule yet.
- Known note types are `general`, `research`, `summary`, `reading`, `explanation`, `idea`, `question`, `meeting`, and `observation`. Any later slug of the same shape is accepted without a migration.
- Search stays one `search_documents` row per entity. Notes use `note`. Terms use `dictionary`. Deleting a note, term, paper, or project removes the links that pointed at it.
- Markdown is rendered without raw HTML. Math uses KaTeX. Code uses highlight.js.

Migration `c3a91e7b2f10` adds the new columns and the two tag tables. It does not rewrite existing papers.

## Phase 3 decisions

The graph reads existing tables. It does not copy them into a second edge list.

- Note links stay in `note_links`. A link to a term is shown as Explains. Other note links are shown as References.
- Related terms stay in `dictionary_relations`.
- A project’s papers stay in `project_resources` and are shown as Contains.
- Citations, paper-to-paper relations, paper-to-term links, and a project’s notes or terms live in `relationships`.
- `resources.citation_count` is null until a count is stored. The graph draws that as a middle size. Zero is a known count and draws smaller. Size uses a log scale capped at 20,000.
- Paper opacity uses publication year. Unknown years use a neutral opacity. Recency runs from the current year back 25 years.
- Deleting a paper, note, term, or project deletes `relationships` rows that touch it. Note links and memberships already cascade.
- The graph opens in three dimensions. Dragging the background orbits the camera. A flat view of the same records remains available. The 3D positions come from a force layout that runs a fixed number of steps, then stops. A node that has already been placed, including one you dragged, stays where it is.

Migration `e7c41a90b2d6` adds `resources.citation_count` and `relationships.reference`.

## Next phase

Citation export can follow, using the citation edges the graph now stores. A flashcard schedule can wait until the dictionary has been used for a while. Do not infer edges from text.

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

The frontend never talks to SQLite. It calls a versioned REST API under `/api`. OpenAPI is the contract. The client keeps handwritten types in `frontend/src/types.ts` and a thin wrapper in `frontend/src/lib/api.ts`.

### Why this shape

- **Services own transactions and rules.** Route handlers validate input, call a service, and map errors. There is no second copy of business rules in the client and no per-table repository interface that would only forward to SQLAlchemy. A repository layer can appear later if a service grows past one persistence style.
- **Phase-2 tables exist in the first migration.** Notes, dictionary entries, and graph relationships were created up front. Notes and the dictionary now have services, routes, and screens. The graph table is still unused by the interface.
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
| POST | `/api/resources/{id}/attachments` | Upload a managed file |
| POST | `/api/attachments/register` | Register an external path |
| GET | `/api/attachments/{id}/file` | Stream a registered file |
| POST | `/api/attachments/{id}/open` | Open it with the OS file handler |
| POST | `/api/attachments/{id}/relink` | Point an external file at a new path |
| DELETE | `/api/attachments/{id}` | Remove the record; managed bytes are deleted, external files are not |
| GET/POST | `/api/collections` | List tree and create |
| PATCH/DELETE | `/api/collections/{id}` | Rename, reparent, delete |
| POST | `/api/collections/reorder` | Persist sibling order |
| POST | `/api/collections/membership` | Add or move a resource between collections |
| DELETE | `/api/collections/{id}/resources/{resource_id}` | Remove a membership |
| GET/POST | `/api/tags` | List and create. Assign tags with `tag_ids` on the resource update |
| DELETE | `/api/tags/{id}` | Delete a tag and its links |
| GET/POST/PATCH/DELETE | `/api/projects` | Project CRUD |
| POST/DELETE | `/api/projects/{id}/resources/{resource_id}` | Membership |
| GET | `/api/search` | FTS query with an optional entity-type filter |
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

Persistent sidebar, command palette (`Ctrl/Cmd+K`), global VS Code-inspired Dark and Light themes, dense library list, resource page with immediate reading-status changes and an optional reading view, collection tree with drag-and-drop membership, project list, and search results that name the entity type. Undo for collection membership is a toast that calls the inverse request. Colors and type sizes live in `frontend/src/index.css`.

Dictionary, notes, and the knowledge graph are available in navigation with consistent entity colors in both themes.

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

### Phase 2 — Knowledge management (this release)

Notes and dictionary APIs and screens, Markdown with preview, pin and archive, familiarity, aliases, backlinks, links among notes, papers, projects, and terms, quick capture, and search over papers, notes, and terms. Automatic term detection while typing, and spaced repetition, are not in this release.

### Phase 3 — Knowledge graph (this release)

Interactive graph of papers, notes, terms, and projects. Real stored edges only. Citation size, publication opacity, focus, filters, and relationship editing. Citation export is still later.

### Phase 4 — Automation

Stronger PDF indexing, keyword suggestions, related-resource panel, pluggable assistant, optional local model, semantic search beside FTS.

### Phase 5 — Refinement

Deeper keyboard shortcuts, in-app restore with a dry run, performance, broader tests, polish.

## Phase 1 acceptance

The application starts locally, keeps data across restarts, retrieves metadata for a DOI or URL, stores an uploaded or referenced PDF, opens a registered file, searches by title, supports collections and tags including multi-collection membership and drag-and-drop, edits resource fields, changes reading status, and writes a database backup.

## Global appearance — completed 2026-12-07

Dark and Light are the only appearance modes. Dark is the first-run default. The sidebar Appearance selector is available in desktop navigation and the mobile navigation sheet; there is no separate Settings route. `folio.appearance` in localStorage persists the choice and synchronizes other tabs. A bootstrap script applies the preference before the first paint. `ThemeProvider` wraps the router, tooltips, and notifications and updates the document root immediately without reloading.

The palettes and semantic aliases live in `frontend/src/index.css` (Tailwind v4's CSS-first configuration). Papers are blue, notes purple, terms teal, projects green, and connections yellow. Semantic indicators retain text and icons; rows and navigation use thin accents and restrained tints. Source Serif 4 reading typography and adjustable reading dimensions remain unchanged. Both graph implementations consume root tokens; WebGL and canvas resolve the CSS colors through `useGraphPalette`, including rebuilding label textures on theme changes. Vendor graph defaults and Markdown syntax highlighting now use Folio tokens.

Acceptance checks: both modes inspected across dashboard, library and paper detail/reading view, notes and note editor, dictionary and term editor, collections, projects, search, and both graph views. Create forms, command palette, quick capture, Markdown/code/table preview, navigation, and refresh persistence checked. Provider tests cover portals, remount persistence, cross-tab synchronization, invalid settings, and blocked storage. No theme-specific color literals remain in application TS/TSX components. Uploaded images/PDF contents and the static favicon are intentionally not recolored. Dense spatial graph labels can still overlap; hover and the detail panel provide the full title.
