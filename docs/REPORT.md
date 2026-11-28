# ResearchGraph — Implementation & Verification Report (NavUtkarsh × Leo 2026, PS03)

## 1. Executive Summary

ResearchGraph is built end-to-end as a conversation-first AI research workspace combining a living knowledge graph, a single LangGraph orchestrator coordinating specialist tool roles, interactive generative artifacts, persistent knowledge/experiment/performance memory, human approval gates, and portable Markdown/PDF/`project.json` export.

All core milestones (**M0–M8**) and **P0 items (1–15)** are implemented and verified on local laptop CPU (`Windows`, Python `3.12.4` via `uv`, Node `v22.17.1`, `DEMO_MODE=true`).

---

## 2. What Was Built

### Backend (`apps/api`)
- **Database & Event-Sourced Graph (`app/models/schema.py`, `app/db/session.py`, `alembic/versions/001_initial_schema.py`, `app/graph/events.py`)**:
  - All 20 SQLModel tables persisted in SQLite WAL (`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=15000;`).
  - Deterministic node & edge IDs (`sha256(workspace + type + canonical_name)`), append-only `graph_events` with exact `inverse_payload` for `undo`, `redo`, `merge_nodes`, and `revert-run/{run_id}`.
- **Graph Generation Pipeline (`app/ingest/`, `app/extract/`, `app/resolve/`, `app/graph/`)**:
  - `ingest/pipeline.py`: PyMuPDF PDF extraction with page numbers and font-size/heading section detection, `trafilatura` URL extraction, arXiv fetch, ~800-token chunks with 100-token overlap, content-hash deduplication, ChromaDB vector persistence (with SQLite fallback) and `bge-small-en-v1.5` / deterministic 384-d hashing embedder.
  - `ingest/metadata.py`: Page 1 metadata extraction + OpenAlex → Semantic Scholar → arXiv enrichment + deterministic `references` edges (`origin=system`).
  - `extract/extractor.py`: Structured Pydantic extraction via `LLMClient` (`app/llm/client.py`, prompt-hash disk cache replayed through the identical code path in `DEMO_MODE=true`) + Hard Rule 2 quote verification (`rapidfuzz.fuzz.partial_ratio >= 90`; ungrounded items dropped and logged).
  - `resolve/resolver.py`: Normalization, acronym expansion, alias lookup, cosine `>= 0.88` merge, `0.75–0.88` `possible_duplicate` queue items, idempotent upsert.
  - `graph/relationships.py` & `graph/clustering.py`: Strict ontology domain/range validation, cross-paper neighbor verification (`confidence >= 0.6`), Leiden clustering (`igraph` + `leidenalg`, NetworkX Louvain fallback) with `<= 4` word cluster labels.
- **LangGraph Orchestrator, Tools, Memory & Approvals (`app/agents/orchestrator.py`, `app/tools/research_tools.py`, `app/memory/store.py`)**:
  - Single LangGraph `StateGraph` (`classify_intent → plan → route → execute_tool → [create_approval → wait_approval] → evaluate → update_memory → respond`) backed by SQLite `SqliteSaver` checkpointer (`data/langgraph_checkpoints.db`).
  - Emits persistent `agent_events` streamed over SSE (`/workspaces/{id}/events`), tracks `agent_performance` routing hints, and interrupts before dependency installation or code execution (`Approval` payload with command preview, working dir, resource limits, risk note).
- **Sandboxed Experiment Runner (`app/experiments/runner.py`, `experiments/templates/crop_disease_cnn.py`)**:
  - Creates isolated per-run `uv venv`, enforces 180s wall-clock timeout, Windows Job Object / POSIX `RLIMIT_AS` memory cap, and offline proxy isolation (`HTTP_PROXY`/`HTTPS_PROXY` disabled).
  - Streams live `stdout`/`stderr` over SSE (`experiment_log`), captures `MISSING_DEP:yaml` on first bare-venv run, pauses for explicit user approval, installs/links dependencies, records `Result` (`trust_level="reproduced"`), `Error`/`Fix` nodes, `experiment_memory`, and reuses the stored fix on subsequent what-if runs.
- **Export & Re-import (`app/export/exporter.py`, `app/routes/export.py`)**:
  - Exports Markdown (with embedded SVG graph snapshot), PDF (WeasyPrint with PyMuPDF fallback when Windows GTK3 DLLs are absent), and full re-importable `project.json` (`/workspaces/import`).

### Frontend (`apps/web`)
- **Design System & Shell (`src/app/globals.css`, `src/components/shell/AppShell.tsx`, `src/components/workspace/WorkspaceClient.tsx`)**:
  - Pale Sage (`#E8EEE5`), Ivory (`#F7F5ED`), Muted Forest Sage (`#526B58`), Supporting Sage (`#D7DFD2`), Deep Forest (`#29372E`), Fraunces + Inter + JetBrains Mono typography, adaptive modes (`Explore`, `Investigate`, `Execute`, `Review`), `Cmd/Ctrl+K` command palette (`cmdk`), left navigation with Recent & Saved workspaces.
- **Living Knowledge Graph (`src/components/graph/`)**:
  - Custom React Flow nodes per type, status-styled edges (`suggested` dashed, `accepted` solid, `verified` solid + check, `rejected` toggleable), `d3-force` organic & `elkjs` layered layouts preserving `pinned` positions, hover neighborhood highlighting, node inspector with Tiptap notes & evidence page links, edge provenance popover (`Accept`/`Verify`/`Reject`), duplicate-review queue, List & Grid views, and live SSE updates.
- **Conversation, Artifacts, Experiments & Timeline (`src/components/chat/`, `src/components/artifacts/`, `src/components/experiments/`, `src/components/timeline/`)**:
  - Streaming chat tokens, clickable inline citation chips, TanStack Table sortable comparison artifact, Recharts result comparison charts, inline Approval Cards (`Approve`/`Edit`/`Reject`), expandable Agent Activity Strip (`Pause`/`Redirect`), live experiment log terminal, and provenance timeline + export/import controls.

---

## 3. Commands Run & Observed Outputs

### Backend & Frontend Test Suite (`scripts/run.ps1 test`)
- Command: `powershell -ExecutionPolicy Bypass -File scripts/run.ps1 test`
- Backend (`pytest -q`): **`14 passed, 1 warning in 98.77s`**
  - `tests/test_health.py` (1 test)
  - `tests/test_graph_events.py` (3 tests: WAL + seed, event/inverse round-trip, merge + revert run)
  - `tests/test_m2_pipeline.py` (5 tests: ingest/dedup, Hard Rule 2 quote dropping, entity resolution, ontology rejection, clustering)
  - `tests/test_quality_harness.py` (1 test: precision/recall/evidence-validity/duplicate-merge + idempotency)
  - `tests/test_m3_api.py` (1 test: workspace, sources, graph filters, undo)
  - `tests/test_m4_orchestrator.py` (1 test: comparison artifact + LangGraph interrupt/resume)
  - `tests/test_m5_experiments.py` (1 test: failure -> fix approval -> `experiment_memory` reuse on second run)
  - `tests/test_m6_export.py` (1 test: Markdown, PDF, `project.json` export & identical-graph re-import)
- Frontend (`pnpm test` / Vitest): **`1 passed (1)`** (`src/components/shell/AppShell.test.tsx`)

### Playwright End-to-End Suite (`pnpm exec playwright test`)
- Command: `pnpm exec playwright test` (against live `uvicorn` on `127.0.0.1:8000` and `next dev` on `127.0.0.1:3000`)
- Result: **`3 passed (1.8m)`**
  - `tests/m3_graph.spec.ts` — adds demo paper and verifies extracted nodes & inspector evidence quotes appear in Graph UI
  - `tests/m4_chat_approval.spec.ts` — asks to compare papers, renders inline `comparison_table`, triggers approval card, approves and resumes run
  - `tests/m7_full_journey_a11y.spec.ts` — 1024×768 viewport, workspace save toggle, `Ctrl+K` command palette, demo paper ingestion, comparison artifact, baseline experiment failure + fix approval, what-if rerun, and Timeline export controls

### Next.js Production Build (`pnpm build`)
- Command: `Push-Location apps/web; pnpm build; Pop-Location`
- Result: **`Compiled successfully in 76s`**, `Generating static pages (4/4)`, Route `/` (`794 kB`, First Load JS `912 kB`), 0 TypeScript or lint errors.

### Deterministic Full-Journey Demo (`scripts/run.ps1 demo`)
- Command: `powershell -ExecutionPolicy Bypass -File scripts/run.ps1 demo` (`DEMO_MODE=true`)
- Observed JSON output:
  - `demo_status`: `"PASS"`
  - `identical_graphs`: `true` (`run1_nodes: 26`, `run1_edges: 31`, `run2_nodes: 26`, `run2_edges: 31`)
  - `baseline_metrics` (`mobilenet_tiny`, 4 epochs, PyTorch CPU): `accuracy: 0.6167`, `macro_f1: 0.5273`, `cpu_latency_ms: 0.196 ms`, `param_count: 2659`
  - `whatif_metrics` (`depthwise_cnn_v2`, 6 epochs, PyTorch CPU): `accuracy: 1.000`, `macro_f1: 1.000`, `cpu_latency_ms: 0.816 ms`, `param_count: 5139`
  - `whatif_reused_memory_id`: `"expmem_5ebb1f390a994def"`
  - `recorded_events`: `102` (saved to `fixtures/demo/recorded_events.jsonl`)

---

## 4. Measured Graph Quality Metrics (from `docs/metrics.md`)

Fixture: `fixtures/demo/crop_disease_lightweight_cnn.pdf` (`DEMO_MODE=true`)

| Metric | Measured Value | Details |
|---|---|---|
| Node Precision | 1.000 | 11/11 |
| Node Recall | 1.000 | 11/11 |
| Edge Precision | 0.800 | 8/10 |
| Edge Recall | 1.000 | 8/8 |
| Evidence-Validity Rate | 1.000 | 23/23 quotes >= 90 `partial_ratio` |
| Duplicate-Merge Rate | 1.000 | 3/3 pairs |
| Clusters Created | 4 | Leiden/Louvain |

---

## 5. Known Gaps & Environment Notes

1. **Windows Toolchain (`uv` & `make`)**: Installed `uv` inside `/researchgraph/.venv` instead of globally; `scripts/run.ps1` mirrors `Makefile` (`install`, `dev`, `test`, `demo`) for Windows PowerShell without requiring GNU `make`.
2. **WeasyPrint GTK3 Runtime on Windows**: `libgobject-2.0-0` is not installed on this Windows host, so PDF export automatically falls back to PyMuPDF (`pymupdf`) text/PDF rendering rather than full CSS-styled HTML-to-PDF via WeasyPrint.
3. **Offline Embedding Cache**: When `DEMO_MODE=true` and `BAAI/bge-small-en-v1.5` is not present in the local HuggingFace cache, `EmbeddingService` uses a deterministic 384-d `HashingVectorizer` fallback instead of downloading weights from HuggingFace.
4. **Live LLM Mode**: No live `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GEMINI_API_KEY` was configured in the local environment, so all end-to-end runs exercised the cached `DEMO_MODE=true` path through `LLMClient.generate_structured`. Live provider calls via `httpx` are implemented but untested against external APIs without user credentials.
5. **Demo Crop Dataset**: To guarantee offline CPU reproducibility in `< 30 s`, `crop_disease_cnn.py` generates a deterministic 240-sample 32×32 RGB 3-class synthetic leaf patch dataset (`AppleLeafSubset-240`) rather than downloading multi-GB PlantVillage archives.
