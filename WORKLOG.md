# Worklog

## 2026-12-01

The repository was empty. Folio is a new local-first app, not a patch on an existing product.

Decisions recorded in `PROJECT_PLAN.md` and carried into the code:

- Services own transactions. Routes stay thin. There is no pass-through repository layer.
- Phase 2 tables (notes, dictionary, graph edges) are created in the first migration and have no API yet, so the interface cannot pretend they work.
- Full-text search is a `search_documents` row per entity plus an FTS5 table kept in sync by triggers. Semantic search can key off the same entity later.
- Metadata lookup returns a preview. Saving is a separate request. `field_origins` records the current source of each bibliographic field. A refresh will not replace a field whose origin is `manual`.
- External files are allowlisted by directory. The browser upload path is the only way to bring in bytes from outside those directories. Managed copies and external references are different attachment modes.
- Alembic's SQLite connection is committed explicitly. DDL on SQLite is not transactional, and an uncommitted version row made the next startup try to create tables that already existed.

Phase 1 is implemented: dashboard, library, DOI/URL/PDF/path intake, reading status, collections with drag-and-drop membership, tags, projects, FTS search, and zip backups. Twelve backend tests and five frontend tests cover the acceptance paths that do not need a browser.

Not built, on purpose: dictionary UI, note objects, knowledge graph, citation export, in-app restore, and any model-backed summary.

## 2026-12-01 — foundation review

The existing 12 backend tests and 6 frontend tests passed before any change. A separate probe found that deleting a tag still attached to a paper crashed inside SQLAlchemy, because the tag relationship tried to null a primary-key column. Collection and project renames and deletes also left stale names in the search index.

Those writes now reindex the affected papers in the same transaction. Import tokens must be UUIDs under `data/incoming`. Static files cannot be served from outside `frontend/dist`. Uploads stop at the size limit. The client treats a non-JSON error as an API error, project links stay inside the router, and a page boundary replaces a blank crash screen.

No schema migration. The library database was not rewritten.

Left alone: library filters that the API already supports, BM25 ordering on the library list, orphan authors, the reading-note columns, and manual restore. The next phase should be notes and the dictionary. The graph has no new objects to connect until those exist.

## 2026-12-01 — Violet Graphite

The brass palette is now Violet Graphite, defined once in `frontend/src/index.css`. Body text and metadata are larger, page titles sit nearer 28px, and a reference can open a reading view with adjustable size, line height, and width. Dictionary, notes, and the graph still have no screens, so they were not restyled.

## 2026-12-01 — Notes and dictionary

Notes and dictionary entries are real records. A note can point at several papers, terms, projects, and other notes through `note_links`. A paper’s concepts are `relationships` rows, not a second copy of those links. Related terms stay in `dictionary_relations`. Aliases gained a `kind` so abbreviations are distinct. Tags are shared. Archived notes drop out of search. Migration `c3a91e7b2f10` only adds columns and the two tag tables.

The desk has Notes and Dictionary in the sidebar, a Markdown editor with preview and autosave, a term page, backlinks, quick capture from Add, and search that opens the right kind of record. Reading fields on a paper were left in place. The graph is still not drawn.

Backend tests: 21 passed. Frontend tests: 7 passed. Typecheck passed.

## 2026-12-01 — Reading type

Paper titles, abstracts, reading notes, independent notes, and dictionary text now use Source Serif 4, with their own sizes and a small set of reading colors. Newsreader stays on the logo and the page titles that are navigation, not the thing being read. Sidebar, controls, and metadata labels are unchanged.

## 2026-12-01 — Knowledge graph

The graph page reads papers, notes, terms, and projects, and the edges already stored for them. Citations and other links that had no table of their own go in `relationships`. A paper’s citation count is optional. Missing stays missing. Deleting a record removes graph rows that pointed at it.

Backend tests: 23 passed. Frontend tests: 12 passed.

## 2026-12-01 — Spatial graph

The knowledge graph now opens as a 3D view of the same records. React Flow remains the flat view. Positions settle with a fixed force pass and then stay put. Paper size and opacity mean the same thing as before. Frontend tests: 13 passed. Backend tests: 23 passed.
