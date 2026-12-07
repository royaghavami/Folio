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

## 2026-12-07 — Global Dark and Light appearance

Audited all routes and shared components before changing colors. Original color sources were the Violet Graphite variable block and reading callouts in `index.css`; fixed syntax CSS imported by `MarkdownView`; graph edge literals in `lib/graph.ts`; literals in `GraphCanvas`, `GraphScene`, `ResearchNode`, `GraphPanel`, `EntityConnections`, and `GraphPage`; fixed dark Sonner configuration; and black/white overlay/shadow utilities in dialog, alert-dialog, sheet, paper detail, and shell. Tailwind uses CSS-first configuration, with no separate theme config file. Other page and UI components already consume semantic utilities (including inputs, tables, badges, tabs, selects, popovers, dropdowns, tooltips, checkboxes, and loading/error states).

Added `lib/theme.tsx`, a root ThemeProvider, the pre-paint preference bootstrap, and the sidebar's two-option Appearance control. Central tokens implement the requested VS Code-inspired neutral and semantic palettes. Existing localStorage conventions are used with a dedicated `folio.appearance` key, safe fallback to Dark, blocked-storage handling, and cross-tab storage events. Root inheritance covers portals and notifications. Both graph renderers share the same source of colors; spatial labels rebuild with the selected palette and receive a compact readable background. Selection retains entity color and changes size/emphasis. Edge colors stay neutral except highlighted connections.

Added `EntityIndicator` and applied semantic identities to navigation, route headers, paper/note/term/project rows, search and command results, related links, graph nodes, the graph legend, and connection rows. Replaced the fixed dark syntax stylesheet with themed highlight tokens. Retained typography, reading controls, node shapes, existing decorative surface treatment, and all note image functionality.

Browser verification used the running app at port 4317. Inspected screenshots of the dashboard in both modes, paper reading content, dictionary detail/form, note Markdown/code/table previews in both modes, quick-capture dialogs in both modes, search overlay, paper creation, and flat/spatial graphs. Navigated all sidebar routes in both modes and checked existing paper, note, and term details plus create forms and search. Light survived a page reload; navigation retained the selection. No browser console errors were reported. No records were created or modified by the theme checks; temporary Markdown preview text was cleared. Final appearance left Dark.

Validation: 18 frontend tests, 25 backend tests, production TypeScript/Vite build, and whitespace/color-literal audit. Existing build notices about bundle size and a dependency's module directive, and Python dependency deprecations remain unrelated. Shared tooltip/popover/dropdown/confirmation styles were audited for token inheritance; not every possible open control/state was manually exercised. Persistence across an actual browser process restart was represented by reload and provider unmount/remount tests.

Remaining fixed artwork: `frontend/public/favicon.svg` retains its original brand colors; uploaded figures and PDF/browser viewer content retain their source colors. Dependency styles are not rewritten on disk; used graph and syntax surfaces are overridden with application tokens. Dense spatial graphs retain the existing potential for overlapping labels; focus, hover, zoom, and the detail panel remain available.
