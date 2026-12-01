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
