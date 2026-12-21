# Folio

Folio is a local-first research desk for graduate students. It keeps papers, reading status, notes, technical terms, and projects in a SQLite database on your own machine, and it draws the relationships you stored among those records.

A literature review is rarely just a list of PDFs. The useful context is often split across a reference manager, a notebook, a glossary, and a project tracker. Folio keeps those records separate, then lets a paper, a note, a term, and a project point at one another so the context can be found again later.

## The academic problem

While reading, a student needs to remember which papers are unread, what a paper actually claimed, which unfamiliar term appeared, and how that term relates to a question written weeks earlier. Those pieces often live in different tools. The cost is not only extra applications. It is the work of reconstructing the link between a source, an interpretation, and a reusable concept.

Folio was built for that reconstruction problem. It does not try to replace every research tool, and it does not claim a measured productivity gain. The current evidence is that the connected workflow exists and can be used locally.

## What Folio does today

These capabilities are implemented:

- Add a paper from a DOI, a URL, a PDF upload, an absolute path, or by typing the record.
- Review suggested metadata before saving. Each field keeps whether it came from you or from Crossref, OpenAlex, arXiv, or a page.
- Track reading status, progress, collections, tags, and projects.
- Write Markdown notes, including headings, tables, math, and code, and link one note to several papers, terms, or projects.
- Keep a technical dictionary with definitions, aliases, familiarity, and links to the papers and notes that use a term.
- Search titles, abstracts, notes, definitions, aliases, and extracted PDF text.
- Open a knowledge graph of papers, notes, terms, and projects. The graph opens in 3D. A flat view of the same records remains available. Edges are stored relationships, not inferred ones.
- Back up the database and Folio-managed files.

## What is planned, not shipped

These are not available yet:

- Citation export
- In-app restore
- Semantic search
- Automatic relationship inference
- A language-model assistant
- Shared multi-user hosting
- A measured usability study

`backend/app/intelligence/provider.py` is an empty slot for a future local assistant. No model is called today.

## How the pieces fit

The browser interface is React and TypeScript. The API is FastAPI. SQLite stores the library, and Alembic applies schema changes. Full-text search uses SQLite FTS5.

A paper, note, term, and project each have their own record. Links are stored explicitly:

- Note links live with the note.
- Paper-to-term links record whether a paper introduces or discusses a concept.
- Project membership stays on the project.
- Citations and other paper-to-paper relations are stored as relationships.

The graph reads those tables. It does not invent edges from titles or abstracts. Paper size is citation count on a log scale. A missing count uses a middle size, not zero. Opacity follows publication year when the year is known.

On a crowded graph, titles stay on the selected record and its neighbors. Hover a node, or choose **Show all labels**, to read the rest. Long titles are shortened on the canvas; the full title appears when the node is hovered or selected.

## Local-first storage and privacy

Folio is designed to run on the researcher's computer. The library, notes, dictionary, search, and backups do not need a hosted account. DOI and URL lookup contact external metadata providers and fail cleanly when those providers do not answer.

The default data directory is `data/` in the repository. Set `FOLIO_DATA_DIR` to keep a separate library, for example a demo or a second project.

Files already on disk can stay where they are. Folio stores the path only if the file sits inside an allowed library root. Uploaded files are copied into the data directory. Opening a file checks that the resolved path is still inside a root. There is no endpoint that runs a shell command or reads an arbitrary path.

A backup zip contains the SQLite database and Folio-managed files. External files are not copied, because Folio never moved them. Restore is currently a manual step: stop Folio, then replace the database and managed storage from the zip.

## A Research Workflow in Folio

The screenshots below come from a running copy of Folio and one isolated demo library about datacenter networks and distributed training. They are an illustration of the workflow, not evidence of user adoption or time saved.

### 1. See the reading desk

![Research dashboard with papers in different reading stages](docs/screenshots/01-research-dashboard.png)

The desk shows what is waiting, what is in progress, and which project the papers belong to. Reading stage stays visible so the next paper is a choice, not a search through folders.

### 2. Add a paper and review the metadata

![Adding a paper from a DOI and reviewing fetched metadata](docs/screenshots/02-adding-a-paper.png)

A DOI lookup fills the form and labels each field with its source. Nothing is saved until the researcher confirms or corrects the record.

### 3. Keep the paper, its status, and its links together

![Jupiter Rising with reading status and progress](docs/screenshots/03-resource-details.png)

The paper page holds bibliographic fields, reading status, and the researcher's own takeaways and questions. Linked notes, terms, and graph connections are on the same record; a closer view is in [the workflow notes](docs/workflow.md).

### 4. Write the observation next to the source

![Research note with headings and a comparison table](docs/screenshots/04-research-notes.png)

The note compares Jupiter's assumptions with questions that matter for training traffic. Headings and a table keep the comparison readable, and the note stays linked to the papers and terms it discusses.

### 5. Store the terms that will be needed again

![Technical dictionary of networking and training terms](docs/screenshots/05-technical-dictionary.png)

Clos network, ECMP, RDMA, and rail-optimized topology are dictionary entries, not sentences buried in a PDF. A later search can find the definition without reopening every paper.

### 6. See the stored relationships

![3D knowledge graph of papers, notes, terms, and a project](docs/screenshots/06-knowledge-graph.png)

The graph shows the same library as connected records. The lines are relationships stored in Folio. Selecting a paper narrows the view to its neighborhood.

### 7. Focus on one paper

![Focused graph around Jupiter Rising](docs/screenshots/07-focused-graph.png)

Focusing Jupiter Rising keeps the paper, the note written about it, the terms it discusses, and the project it belongs to. Unrelated records drop out of this neighborhood view.

Light mode uses the same layout. One dashboard capture is included with the other screenshots in [the workflow notes](docs/workflow.md).

## Install and run

Requirements: Python 3.12 and Node.js 22.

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

To keep a separate library:

```bash
FOLIO_DATA_DIR=/absolute/path/to/another-library npm run dev
```

## Tests

```bash
npm test
npm run build --prefix frontend
npm run lint --prefix frontend
```

Backend tests use Pytest and a temporary database. Frontend tests use Vitest.

## Current limitations

- Restore is manual. A backup is not the same thing as a tested restore.
- There is no citation export.
- Search is lexical, not semantic.
- The graph shows stored links only.
- Folio is a single-user local application.
- The repository does not currently include a license. Until a license is chosen, the source is publicly available, not formally open source. A permissive license such as MIT would be a reasonable default for a local student tool, but that choice belongs to the repository owner.
- No user study has been run. A proposed comparison protocol is in [docs/EVALUATION.md](docs/EVALUATION.md).

## Layout

- `backend/app/api` — HTTP routes
- `backend/app/services` — rules, metadata providers, files, search
- `backend/app/models` — relational schema
- `backend/alembic` — migrations, including the FTS5 index
- `frontend/src` — the desk interface
- `docs/screenshots` — captures from a running demo library
- `PROJECT_PLAN.md` — architecture and phases
- `WORKLOG.md` — decisions made while building

API documentation is the OpenAPI document at `http://127.0.0.1:8787/docs` while the API is running.

## Offline use

The library, search, collections, notes, dictionary, graph, and backups work without a network. DOI and URL lookup need the network.
