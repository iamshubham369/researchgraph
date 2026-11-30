# ResearchGraph

A conversation-first AI research workspace combining a **living, quote-verified knowledge graph**, a **LangGraph agent orchestrator**, **interactive generative artifacts**, **approval-gated local experiment execution**, **persistent memory**, and **portable Markdown / PDF / `project.json` export**.

---

## 1. Problem Statement & Proposed Solution

### Problem Statement
Researchers working across dozens of PDFs, web articles, datasets, and experiment scripts face fragmented workflows:
- Claims and experimental results get separated from their exact source quotes and page numbers.
- AI assistants frequently hallucinate entities or relationships without verifiable provenance.
- Reproducing baselines or running what-if ablations happens in disconnected terminals, with repeated dependency errors and no audit trail.
- Research outputs are locked in siloed tabs rather than a structured, shareable knowledge artifact.

### Proposed Solution
**ResearchGraph** unifies literature ingestion, graph construction, conversational analysis, and reproducible experimentation in a single workspace:
- **Quote-Verified Knowledge Graph**: Every extracted node and edge carries a `chunk_id`, page number, and verbatim quote verified via `rapidfuzz.fuzz.partial_ratio >= 90` (ungrounded extractions are automatically dropped).
- **Event-Sourced Provenance**: All graph mutations are recorded in an append-only `graph_events` log with inverse payloads for `undo`, `redo`, node merging, and per-run rollback (`revert-run/{run_id}`).
- **Human-in-the-Loop Orchestration**: A single LangGraph `StateGraph` routes between specialist research tools and pauses behind explicit approval interrupts before installing dependencies or executing code.
- **Experiment Memory & What-If Reruns**: A sandboxed per-run Python `uv venv` runner captures missing-dependency failures, requests user approval for fixes, stores verified fixes in `experiment_memory`, and reuses them automatically on subsequent what-if runs.
- **Offline-Capable Demo Mode**: `DEMO_MODE=true` replays structured LLM outputs through the exact same `LLMClient.generate_structured` pipeline using prompt-hash disk caching (`fixtures/demo/cached_llm`).

---

## 2. Key Features (Implemented)

- **Multi-Source Ingestion & Deduplication**
  - PDF extraction via PyMuPDF (`pymupdf`) with page numbers and heading/section detection.
  - Web URL extraction via `trafilatura` and arXiv paper ingestion.
  - ~800-token chunking with 100-token overlap and SHA-256 content-hash deduplication.
  - Metadata enrichment via OpenAlex, Semantic Scholar, and arXiv, plus deterministic `references` edges.
- **Living Knowledge Graph (`@xyflow/react`)**
  - Typed nodes (`paper`, `website`, `dataset`, `code`, `concept`, `question`, `experiment`, `result`, `finding`, `note`, `method`, `limitation`) with trust levels (`verified`, `reproduced`, `user_confirmed`, `ai_hypothesis`, `unverified`).
  - Ontology-validated edges (`suggested`, `accepted`, `verified`, `rejected`) with provenance popovers and hover neighborhood highlighting.
  - Entity resolution (normalization, acronym expansion, cosine similarity `>= 0.88` auto-merge, `0.75–0.88` duplicate-review queue).
  - Leiden community clustering (`igraph` + `leidenalg`, with NetworkX Louvain fallback) and `d3-force` / `elkjs` layouts preserving pinned node positions.
  - List & Grid views, Tiptap rich-text node notes, and undo/redo/revert-run controls.
- **Conversational Workspace & Generative Artifacts**
  - Streaming chat responses with clickable inline citation chips.
  - Inline interactive artifacts rendered with TanStack Table (`comparison_table`) and Recharts.
  - Expandable Agent Activity Strip with live SSE updates (`/workspaces/{id}/events`), pause, resume, and redirect controls.
  - Adaptive workspace modes (`explore`, `investigate`, `execute`, `review`) and `Ctrl/Cmd+K` command palette (`cmdk`).
- **Approval-Gated Sandboxed Experiment Runner**
  - Isolated per-run `uv venv`, 180s wall-clock timeout, memory limits (Windows Job Object / POSIX `RLIMIT_AS`), and proxy isolation.
  - Live `stdout`/`stderr` streaming over SSE (`experiment_log`).
  - Baseline reproduction (`crop_disease_cnn.py` on synthetic `AppleLeafSubset-240`), failure capture (`MISSING_DEP:yaml`), approval-gated fix, and what-if rerun with `experiment_memory` reuse.
- **Portable Export & Re-Import**
  - Export workspace briefs as **Markdown** (with embedded SVG graph snapshot), **PDF** (WeasyPrint with PyMuPDF fallback), and **JSON** (`project.json`) with full re-import (`/workspaces/import`).

---

## 3. Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript 5, Tailwind CSS 3, `@xyflow/react` 12, `d3-force`, `elkjs`, `@tanstack/react-query`, `@tanstack/react-table`, `@tiptap/react`, Recharts, Framer Motion, Zustand, `cmdk`, Lucide Icons |
| **Backend** | FastAPI, Uvicorn, Pydantic v2, Pydantic Settings, SQLModel, Alembic, LangGraph (`langgraph`, `langgraph-checkpoint-sqlite`), `sse-starlette`, `httpx` |
| **AI / NLP / Graph** | `sentence-transformers`, ChromaDB, `scikit-learn`, `rapidfuzz`, PyMuPDF (`pymupdf`), `trafilatura`, NetworkX, `igraph`, `leidenalg`, WeasyPrint |
| **Database & Storage** | SQLite (WAL mode) via SQLModel/SQLAlchemy, SQLite LangGraph checkpointer (`data/langgraph_checkpoints.db`), ChromaDB local persistence (`data/chroma`) |
| **Testing & Tooling** | `uv`, `pytest`, Vitest, Testing Library, Playwright, `pnpm` / `npm` |

---

## 4. System Architecture

```
+-------------------------------------------------------------------+
|                        Next.js 15 Frontend                        |
|  Landing (/)  |  Studio (/workspace)                              |
|  GraphCanvas (React Flow) · ChatPanel · Artifacts · Experiments   |
|  SourcesPanel · AgentsPanel · TimelinePanel · TiptapNoteEditor    |
+------------------------+-----------------------+------------------+
                         | REST (fetch)          | SSE (EventSource)
                         v                       v
+-------------------------------------------------------------------+
|                       FastAPI Backend (apps/api)                  |
|  Routes: workspaces, graph, sources, chat, agents,                |
|          experiments, export, events                              |
+--------+--------------------+---------------------+---------------+
         |                    |                     |
         v                    v                     v
+----------------+   +------------------+   +-----------------------+
| Graph Pipeline |   | LangGraph        |   | Sandboxed Experiment  |
| - Ingest/Chunk |   | Orchestrator     |   | Runner                |
| - LLM Extract  |   | - Intent/Plan    |   | - Per-run uv venv     |
| - Quote Verify |   | - Tool Routing   |   | - Timeout & Mem Cap   |
| - Resolve      |   | - Approval Gate  |   | - Experiment Memory   |
| - Cluster      |   | - SqliteSaver    |   | - Live SSE Logs       |
+--------+-------+   +--------+---------+   +-----------+-----------+
         |                    |                         |
         +--------------------+-------------------------+
                              v
+-------------------------------------------------------------------+
|  Persistence Layer                                                |
|  - SQLite WAL (data/researchgraph.db): 20 SQLModel tables         |
|  - ChromaDB (data/chroma): vector embeddings                      |
|  - Disk LLM Cache (fixtures/demo/cached_llm)                      |
+-------------------------------------------------------------------+
```

---

## 5. Project Folder Structure

```text
researchgraph/
├── .env.example                 # Environment variable template
├── Makefile                     # Task shortcuts (Unix/make)
├── scripts/
│   ├── build_demo_fixtures.py   # Demo fixture builder script
│   └── run.ps1                  # Windows PowerShell task runner (install/dev/prod/test/demo)
├── apps/
│   ├── api/                     # FastAPI + LangGraph backend
│   │   ├── alembic/             # Alembic migrations
│   │   ├── alembic.ini
│   │   ├── pyproject.toml       # Python 3.11–3.12 dependencies (uv)
│   │   ├── uv.lock
│   │   ├── app/
│   │   │   ├── agents/          # LangGraph StateGraph orchestrator
│   │   │   ├── artifacts/       # Generative artifact helpers
│   │   │   ├── db/              # SQLite WAL session & demo seeding
│   │   │   ├── events/          # In-process SSE event bus
│   │   │   ├── experiments/     # Sandboxed uv venv experiment runner
│   │   │   ├── export/          # Markdown, PDF, project.json exporter
│   │   │   ├── extract/         # Structured LLM extraction + quote check
│   │   │   ├── graph/           # Pipeline, events, clustering, relationships
│   │   │   ├── ingest/          # PDF/URL/arXiv ingestion & embeddings
│   │   │   ├── llm/             # Provider-agnostic LLMClient + disk cache
│   │   │   ├── memory/          # Knowledge, experiment & performance memory
│   │   │   ├── models/          # SQLModel schema (20 tables)
│   │   │   ├── resolve/         # Entity resolution & duplicate detection
│   │   │   ├── routes/          # FastAPI routers
│   │   │   ├── tools/           # Research tools invoked by orchestrator
│   │   │   ├── config.py        # Pydantic Settings loader
│   │   │   ├── demo_runner.py   # Scripted end-to-end verification runner
│   │   │   └── main.py          # FastAPI app & lifespan initialization
│   │   └── tests/               # Pytest suite (15 tests)
│   └── web/                     # Next.js 15 frontend
│       ├── package.json
│       ├── pnpm-lock.yaml
│       ├── playwright.config.ts
│       ├── vitest.config.ts
│       ├── src/
│       │   ├── app/             # App Router pages (/, /workspace)
│       │   ├── components/      # Graph, Chat, Artifacts, Experiments, Shell, etc.
│       │   ├── hooks/           # SSE event stream hook
│       │   ├── lib/             # API client, TypeScript types, utilities
│       │   └── store/           # Zustand workspace store
│       └── tests/               # Playwright E2E specs
├── docs/
│   ├── REPORT.md                # Implementation & verification report
│   ├── metrics.md               # Graph pipeline quality metrics
│   └── ui-fix/                  # UI verification screenshots
├── experiments/
│   └── templates/
│       └── crop_disease_cnn.py  # Reproducible CPU CNN experiment template
└── fixtures/
    └── demo/                    # Demo PDFs, labelled graph, cached LLM responses
```

---

## 6. Prerequisites

- **Python**: `>= 3.11, < 3.13` (automatically provisioned by `uv` if not installed globally)
- **`uv`**: `>= 0.5` ([astral.sh/uv](https://docs.astral.sh/uv/))
- **Node.js**: `>= 20` (tested with Node `v22` and `v25`)
- **`pnpm`** (recommended) or **`npm`** (bundled with Node.js)

---

## 7. Installation Instructions

### Windows PowerShell
From the `researchgraph` directory:

```powershell
# 1. Create environment file
Copy-Item .env.example .env

# 2. Install backend dependencies (creates apps/api/.venv with Python 3.12)
Push-Location apps\api
uv sync
Pop-Location

# 3. Install frontend dependencies (with pnpm, or via npx pnpm if pnpm is not global)
Push-Location apps\web
pnpm install
# Or if pnpm is not installed globally:
# npx --yes pnpm install
Pop-Location
```

Or use the PowerShell helper script:
```powershell
powershell -ExecutionPolicy Bypass -File scripts\run.ps1 install
```

### Linux / macOS
```bash
cp .env.example .env
make install
```

---

## 8. Environment Variable Configuration

Configuration is loaded from `researchgraph/.env` by `apps/api/app/config.py` and Next.js. Copy `.env.example` to `.env` before running:

| Variable | Default | Description |
|---|---|---|
| `DEMO_MODE` | `true` | Replays cached structured LLM responses from `LLM_CACHE_DIR` for deterministic offline runs. Set to `false` for live LLM calls. |
| `DATABASE_URL` | `sqlite:///./data/researchgraph.db` | SQLite database path (relative paths resolve from repo root). |
| `CHROMA_PERSIST_DIR` | `./data/chroma` | Local persistence directory for ChromaDB vector embeddings. |
| `EXPERIMENT_RUNS_DIR` | `./experiments/runs` | Working directory for isolated per-run experiment virtual environments and logs. |
| `API_HOST` | `127.0.0.1` | Host interface for FastAPI Uvicorn server. |
| `API_PORT` | `8000` | Port for FastAPI Uvicorn server. |
| `WEB_PORT` | `3000` | Port for Next.js frontend server. |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8000` | Base URL used by the frontend to reach the FastAPI backend. |
| `LLM_PROVIDER` | `openai` | Active provider when `DEMO_MODE=false` (`openai`, `openrouter`, `anthropic`, `gemini`). |
| `LLM_MODEL` | `gpt-4o-mini` | Model identifier for the selected provider. |
| `OPENAI_API_KEY` | *(empty)* | Required if `DEMO_MODE=false` and `LLM_PROVIDER=openai`. |
| `OPENROUTER_API_KEY` | *(empty)* | Required if `DEMO_MODE=false` and `LLM_PROVIDER=openrouter`. |
| `ANTHROPIC_API_KEY` | *(empty)* | Required if `DEMO_MODE=false` and `LLM_PROVIDER=anthropic`. |
| `GEMINI_API_KEY` | *(empty)* | Required if `DEMO_MODE=false` and `LLM_PROVIDER=gemini`. |
| `LLM_CACHE_DIR` | `./fixtures/demo/cached_llm` | Directory for prompt-hash JSON LLM response cache. |

> Never commit `.env` or real API keys to version control.

---

## 9. Running the Application

### Start Both Servers (Recommended)

**Windows PowerShell:**
```powershell
powershell -ExecutionPolicy Bypass -File scripts\run.ps1 dev
```

**Linux / macOS:**
```bash
make dev
```

- **Frontend**: `http://127.0.0.1:3000` (Landing page at `/`, Studio at `/workspace`)
- **Backend API**: `http://127.0.0.1:8000` (Health check at `/health`, Swagger docs at `/docs`)

### Start Backend Only

**Windows PowerShell:**
```powershell
Push-Location apps\api
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
Pop-Location
```

**Linux / macOS:**
```bash
cd apps/api && uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Start Frontend Only

**Windows PowerShell:**
```powershell
Push-Location apps\web
npm run dev -- --port 3000
# Or with pnpm: pnpm dev --port 3000
Pop-Location
```

**Linux / macOS:**
```bash
cd apps/web && pnpm dev --port 3000
```

### Production Mode

**Windows PowerShell:**
```powershell
# Build frontend
Push-Location apps\web
npm run build
Pop-Location

# Start API + built Next.js server
powershell -ExecutionPolicy Bypass -File scripts\run.ps1 prod
```

---

## 10. Database Setup

ResearchGraph uses **SQLite in WAL mode** (`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=15000;`).
- On FastAPI startup (`app/main.py` lifespan), `init_db()` automatically creates all 20 SQLModel tables and `seed_demo_workspace()` seeds the default demo workspace if the database is empty.
- Alembic migrations are also configured in `apps/api/alembic/` (`alembic.ini`) if you want to run schema migrations manually:
  ```powershell
  Push-Location apps\api
  uv run alembic upgrade head
  Pop-Location
  ```
- LangGraph checkpoints are stored separately in `data/langgraph_checkpoints.db`.

---

## 11. AI / API Configuration

- **Demo Mode (`DEMO_MODE=true`)**: Uses `fixtures/demo/cached_llm` for deterministic, zero-cost offline execution of graph extraction, gap analysis, and comparison artifacts. If `BAAI/bge-small-en-v1.5` is not cached locally, `EmbeddingService` falls back to a deterministic 384-dimensional `HashingVectorizer`.
- **Live LLM Mode (`DEMO_MODE=false`)**: Set `LLM_PROVIDER` (`openai`, `openrouter`, `anthropic`, or `gemini`), `LLM_MODEL`, and the corresponding API key in `.env`. `LLMClient` enforces structured JSON outputs with schema validation and repair retries.

---

## 12. Available Scripts & Commands

| Command | Description |
|---|---|
| `powershell -ExecutionPolicy Bypass -File scripts\run.ps1 install` | Install backend (`uv sync`) and frontend dependencies |
| `powershell -ExecutionPolicy Bypass -File scripts\run.ps1 dev` | Run FastAPI backend + Next.js dev server |
| `powershell -ExecutionPolicy Bypass -File scripts\run.ps1 prod` | Build (if needed) and run FastAPI + Next.js production server |
| `powershell -ExecutionPolicy Bypass -File scripts\run.ps1 api` | Run only the FastAPI backend with `--reload` |
| `powershell -ExecutionPolicy Bypass -File scripts\run.ps1 web` | Run only the Next.js frontend dev server |
| `powershell -ExecutionPolicy Bypass -File scripts\run.ps1 test` | Run backend `pytest -q` and frontend Vitest suite |
| `powershell -ExecutionPolicy Bypass -File scripts\run.ps1 demo` | Run deterministic end-to-end demo journey (`app.demo_runner`) |
| `cd apps/web && npm run typecheck` | Run TypeScript typechecking (`tsc --noEmit`) |
| `cd apps/web && npm run build` | Build Next.js production bundle |
| `cd apps/web && npx playwright test` | Run Playwright E2E suite (requires live servers or configured webServer) |

---

## 13. API Endpoints

All endpoints are served from `http://127.0.0.1:8000` (interactive OpenAPI docs at `/docs`):

- **Health**: `GET /health`
- **Workspaces**:
  - `GET /workspaces`, `POST /workspaces`
  - `GET /workspaces/{workspace_id}`, `PATCH /workspaces/{workspace_id}`
- **Sources & Chunks**:
  - `GET /workspaces/{workspace_id}/sources`, `POST /workspaces/{workspace_id}/sources` (PDF upload, demo PDF, URL, or arXiv)
  - `GET /sources/{source_id}/chunks`
- **Knowledge Graph & Provenance**:
  - `GET /workspaces/{workspace_id}/graph` (supports `focus`, `depth`, `types`, `status`, `cluster`, `include_rejected`)
  - `POST /nodes`, `PATCH /nodes/{node_id}`, `DELETE /nodes/{node_id}`, `POST /nodes/merge`
  - `POST /edges`, `PATCH /edges/{edge_id}/status`, `PATCH /edges/{edge_id}`
  - `GET /workspaces/{workspace_id}/duplicates`, `POST /workspaces/{workspace_id}/duplicates/{alias_id}/resolve`
  - `POST /workspaces/{workspace_id}/graph/undo`, `POST /workspaces/{workspace_id}/graph/redo`, `POST /workspaces/{workspace_id}/graph/revert-run/{run_id}`
- **Chat & Artifacts**:
  - `GET /workspaces/{workspace_id}/messages`
  - `POST /workspaces/{workspace_id}/chat`, `POST /workspaces/{workspace_id}/chat/stream`
  - `GET /workspaces/{workspace_id}/artifacts`
- **Agents, Approvals & SSE**:
  - `GET /workspaces/{workspace_id}/events` (SSE stream)
  - `GET /workspaces/{workspace_id}/agent-runs`, `GET /workspaces/{workspace_id}/agent-events`
  - `GET /workspaces/{workspace_id}/approvals`, `POST /approvals/{approval_id}/decide`
  - `POST /runs/{run_id}/pause`, `POST /runs/{run_id}/resume`, `POST /runs/{run_id}/redirect`
  - `GET /workspaces/{workspace_id}/agent-performance`
- **Experiments**:
  - `GET /workspaces/{workspace_id}/experiments`
  - `POST /workspaces/{workspace_id}/experiments/run`
  - `POST /workspaces/{workspace_id}/experiments/{experiment_id}/what-if`
  - `GET /experiments/runs/{exp_run_id}/logs`
- **Export, Import & Timeline**:
  - `POST /workspaces/{workspace_id}/export`, `GET /workspaces/{workspace_id}/exports`, `GET /exports/{export_id}/download`
  - `POST /workspaces/import`
  - `GET /workspaces/{workspace_id}/timeline`

---

## 14. Screenshots

UI verification screenshots from the repository:
- Landing Page (`1280×720`): [`docs/ui-fix/landing-1280x720.png`](docs/ui-fix/landing-1280x720.png)
- Studio Workspace (`1280×720`): [`docs/ui-fix/after-1280x720.png`](docs/ui-fix/after-1280x720.png)

*(Add updated screenshots here as new features are added.)*

---

## 15. Current Limitations

- **WeasyPrint on Windows**: Without GTK3 native libraries (`libgobject-2.0-0`), PDF export automatically falls back to PyMuPDF plain-PDF generation instead of CSS-styled HTML-to-PDF.
- **Offline Embeddings**: When `DEMO_MODE=true` and `BAAI/bge-small-en-v1.5` is not in the local HuggingFace cache, `EmbeddingService` uses a deterministic 384-d `HashingVectorizer` fallback.
- **Demo Dataset**: The bundled `crop_disease_cnn.py` template uses a deterministic synthetic 240-sample 32×32 RGB leaf-patch dataset (`AppleLeafSubset-240`) for fast CPU execution rather than downloading external datasets.
- **ESLint CLI Setup**: `apps/web` does not yet include an ESLint config file, so `npm run lint` (`next lint`) prompts interactively on first run; use `npm run typecheck` (`tsc --noEmit`) or `npm run build` for non-interactive checks.

---

## 16. Future Improvements

- Non-interactive ESLint 9 flat config in `apps/web`.
- Optional PostgreSQL / pgvector backend adapter for multi-user deployments.
- Expanded experiment templates and GPU scheduling support.
- Live streaming token-by-token UI controls for custom multi-provider model switching from the Settings modal.

---

## 17. Troubleshooting Guide

- **`pnpm` not found on Windows**: Either install `pnpm` (`npm install -g pnpm`) or use `npm` / `npx --yes pnpm`. `scripts/run.ps1` automatically falls back to `npm` if `pnpm.cmd` is absent.
- **`uv` or Python `<3.13` missing**: Install `uv` and run `uv sync` inside `apps/api`; `uv` will automatically download Python 3.12 into `.venv`.
- **`next build` fails fetching Google Fonts (`Fraunces`, `Inter`, `JetBrains Mono`)**: `next/font/google` requires outbound HTTPS access to `fonts.googleapis.com` during production builds. Ensure network access is available when running `npm run build`.
- **SQLite `database is locked` errors**: Ensure only one backend instance is writing to `data/researchgraph.db` at a time. WAL mode and `busy_timeout=15000` are enabled by default.
- **Port `8000` or `3000` already in use**: Stop any existing `uvicorn` or `next` processes, or change `API_PORT` / `WEB_PORT` in `.env`.

---

## 18. Contribution Guidelines

1. Fork the repository and create a feature branch from `main`.
2. Keep backend changes covered by `pytest` in `apps/api/tests/` and frontend changes covered by Vitest/Playwright in `apps/web/`.
3. Run `powershell -ExecutionPolicy Bypass -File scripts\run.ps1 test` and `npm run typecheck` before opening a pull request.
4. Never commit `.env`, API keys, or generated `data/` artifacts.

---

## 19. License

No license file (`LICENSE`) is currently established in this repository. Contact the repository owner before redistributing or using this code in production.

