from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import pymupdf
from sqlmodel import Session, select

from app.config import REPO_ROOT
from app.models.schema import (
    AgentEvent,
    AgentPerformance,
    AgentRun,
    Artifact,
    Chunk,
    Cluster,
    Edge,
    EntityAlias,
    Experiment,
    ExperimentMemory,
    ExperimentRun,
    ExportRecord,
    KnowledgeMemory,
    Node,
    Source,
    Workspace,
    deterministic_edge_id,
    deterministic_node_id,
    new_id,
)

logger = logging.getLogger(__name__)


def render_graph_svg(nodes: list[Node], edges: list[Edge]) -> str:
    """Render a deterministic SVG graph snapshot for Markdown/HTML/PDF export."""
    if not nodes:
        return '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="120"><text x="20" y="60" fill="#29372E">Empty graph</text></svg>'

    width, height = 760, 420
    xs = [n.x for n in nodes]
    ys = [n.y for n in nodes]
    has_spread = (max(xs) - min(xs) > 20) or (max(ys) - min(ys) > 20)

    coords: dict[str, tuple[float, float]] = {}
    if has_spread:
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        span_x = max(1.0, max_x - min_x)
        span_y = max(1.0, max_y - min_y)
        for n in nodes:
            px = 70 + ((n.x - min_x) / span_x) * (width - 140)
            py = 60 + ((n.y - min_y) / span_y) * (height - 120)
            coords[n.id] = (px, py)
    else:
        import math

        for idx, n in enumerate(nodes):
            ang = (idx / max(1, len(nodes))) * math.pi * 2
            coords[n.id] = (width / 2 + math.cos(ang) * 260, height / 2 + math.sin(ang) * 150)

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" style="background:#F7F5ED;border:1px solid #D7DFD2;border-radius:10px;">'
    ]
    for e in edges:
        if e.status == "rejected" or e.source_id not in coords or e.target_id not in coords:
            continue
        x1, y1 = coords[e.source_id]
        x2, y2 = coords[e.target_id]
        dash = ' stroke-dasharray="5,4"' if e.status == "suggested" else ""
        lines.append(
            f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="#526B58" stroke-width="1.3"{dash} opacity="0.75"/>'
        )
    for n in nodes:
        px, py = coords[n.id]
        fill = "#526B58" if n.type in {"paper", "experiment", "result"} else "#E8EEE5"
        text_fill = "#F7F5ED" if fill == "#526B58" else "#29372E"
        label = (n.title[:20] + "...") if len(n.title) > 20 else n.title
        label = label.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        lines.append(
            f'<rect x="{px - 68:.1f}" y="{py - 16:.1f}" width="136" height="32" rx="8" fill="{fill}" stroke="#526B58" stroke-width="1"/>'
        )
        lines.append(
            f'<text x="{px:.1f}" y="{py + 4:.1f}" text-anchor="middle" font-family="sans-serif" font-size="10" fill="{text_fill}">{label}</text>'
        )
    lines.append("</svg>")
    return "\n".join(lines)


def build_markdown_report(session: Session, workspace_id: str) -> tuple[str, str]:
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        raise ValueError("Workspace not found")

    sources = session.exec(select(Source).where(Source.workspace_id == workspace_id)).all()
    nodes = session.exec(
        select(Node).where(Node.workspace_id == workspace_id, Node.deleted_at == None)  # noqa: E711
    ).all()
    edges = session.exec(select(Edge).where(Edge.workspace_id == workspace_id)).all()
    exps = session.exec(select(Experiment).where(Experiment.workspace_id == workspace_id)).all()
    exp_runs = session.exec(select(ExperimentRun).where(ExperimentRun.workspace_id == workspace_id)).all()
    exp_mem = session.exec(select(ExperimentMemory).where(ExperimentMemory.workspace_id == workspace_id)).all()
    agent_events = session.exec(select(AgentEvent).where(AgentEvent.workspace_id == workspace_id)).all()
    perf = session.exec(select(AgentPerformance).where(AgentPerformance.workspace_id == workspace_id)).all()

    svg = render_graph_svg(list(nodes), list(edges))
    export_dir = REPO_ROOT / "data" / "exports" / workspace_id
    export_dir.mkdir(parents=True, exist_ok=True)
    svg_path = export_dir / "graph_snapshot.svg"
    svg_path.write_text(svg, encoding="utf-8")

    md = [
        f"# {ws.title}",
        "",
        f"**Research Question:** {ws.research_question or 'N/A'}",
        f"**Workspace ID:** `{ws.id}`",
        "",
        "## 1. Sources",
    ]
    for s in sources:
        md.append(f"- **{s.title}** ({s.year or 'n.d.'}) — {', '.join(s.authors or [])} {f'DOI: {s.doi}' if s.doi else ''}")

    md.extend(["", "## 2. Knowledge Graph Snapshot", f"Nodes: {len(nodes)} · Edges: {len(edges)}", "", svg, ""])
    md.append("## 3. Concepts, Methods & Findings (with Trust Levels)")
    for n in nodes:
        if n.type in {"concept", "method", "dataset", "finding", "limitation", "result"}:
            md.append(f"- **[{n.type.upper()} · {n.trust_level}] {n.title}**: {n.summary}")

    md.extend(["", "## 4. Experiments, Results, Errors & Fixes"])
    for e in exps:
        md.append(f"### {e.name} (`{e.model_name}` on `{e.dataset_name}`)")
        runs = [r for r in exp_runs if r.experiment_id == e.id]
        for r in runs:
            md.append(f"- Status: `{r.status}` · Metrics: `{json.dumps(r.metrics)}`")
            if r.error_signature:
                md.append(f"  - Error captured: `{r.error_signature}`")
            if r.fix_applied:
                md.append(f"  - Fix applied: {r.fix_applied}")
            if r.reused_memory_id:
                md.append(f"  - Reused memory fix: `{r.reused_memory_id}`")

    if exp_mem:
        md.extend(["", "### Reusable Experiment Memory", f"Stored fixes: {len(exp_mem)}"])
        for m in exp_mem:
            md.append(f"- Signature `{m.error_signature}` -> `{m.fix}` (reused {m.reused_count}x)")

    md.extend(
        [
            "",
            "## 5. Agent Activity Summary",
            f"- Total agent steps: {len(agent_events)}",
            f"- Performance records: {len(perf)}",
        ]
    )
    if perf:
        avg_score = sum(p.evaluator_score for p in perf) / len(perf)
        md.append(f"- Average evaluator score: {avg_score:.3f}")

    return "\n".join(md), svg


def export_workspace(session: Session, workspace_id: str, fmt: str) -> ExportRecord:
    export_dir = REPO_ROOT / "data" / "exports" / workspace_id
    export_dir.mkdir(parents=True, exist_ok=True)

    if fmt == "markdown":
        md_text, _ = build_markdown_report(session, workspace_id)
        out_path = export_dir / "research_report.md"
        out_path.write_text(md_text, encoding="utf-8")
    elif fmt == "pdf":
        md_text, svg = build_markdown_report(session, workspace_id)
        out_path = export_dir / "research_report.pdf"
        html_body = (
            "<!doctype html><html><head><meta charset='utf-8'>"
            "<style>body{font-family:sans-serif;background:#F7F5ED;color:#29372E;padding:28px;line-height:1.5;}"
            "h1,h2,h3{color:#29372E;}code,pre{background:#E8EEE5;padding:2px 5px;border-radius:4px;font-size:11px;}"
            "</style></head><body>"
            + "".join(
                f"<h1>{ln[2:]}</h1>"
                if ln.startswith("# ")
                else f"<h2>{ln[3:]}</h2>"
                if ln.startswith("## ")
                else f"<h3>{ln[4:]}</h3>"
                if ln.startswith("### ")
                else ln
                if ln.startswith("<svg")
                else f"<p>{ln}</p>"
                for ln in md_text.splitlines()
                if ln.strip()
            )
            + "</body></html>"
        )
        try:
            import weasyprint

            weasyprint.HTML(string=html_body).write_pdf(str(out_path))
        except Exception as exc:
            logger.warning("WeasyPrint native DLL unavailable (%s); using PyMuPDF PDF generator", exc)
            doc = pymupdf.open()
            page = doc.new_page(width=595, height=842)
            y = 48
            for line in md_text.splitlines():
                if line.startswith("<svg") or not line.strip():
                    continue
                if y > 780:
                    page = doc.new_page(width=595, height=842)
                    y = 48
                clean = line.replace("**", "").replace("`", "")
                for i in range(0, len(clean), 88):
                    if y > 780:
                        page = doc.new_page(width=595, height=842)
                        y = 48
                    page.insert_text((44, y), clean[i : i + 88], fontsize=9.5)
                    y += 13
            doc.save(str(out_path))
            doc.close()
    elif fmt == "json":
        bundle = build_project_json(session, workspace_id)
        out_path = export_dir / "project.json"
        out_path.write_text(json.dumps(bundle, indent=2, default=str), encoding="utf-8")
    else:
        raise ValueError(f"Unsupported export format: {fmt}")

    rec = ExportRecord(workspace_id=workspace_id, format=fmt, file_path=str(out_path))
    session.add(rec)
    session.flush()
    return rec


def build_project_json(session: Session, workspace_id: str) -> dict[str, Any]:
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        raise ValueError("Workspace not found")
    return {
        "schema_version": "1.0",
        "workspace": ws.model_dump(mode="json"),
        "sources": [s.model_dump(mode="json") for s in session.exec(select(Source).where(Source.workspace_id == workspace_id)).all()],
        "chunks": [c.model_dump(mode="json") for c in session.exec(select(Chunk).where(Chunk.workspace_id == workspace_id)).all()],
        "nodes": [
            n.model_dump(mode="json")
            for n in session.exec(
                select(Node).where(Node.workspace_id == workspace_id, Node.deleted_at == None)  # noqa: E711
            ).all()
        ],
        "edges": [e.model_dump(mode="json") for e in session.exec(select(Edge).where(Edge.workspace_id == workspace_id)).all()],
        "clusters": [c.model_dump(mode="json") for c in session.exec(select(Cluster).where(Cluster.workspace_id == workspace_id)).all()],
        "entity_aliases": [a.model_dump(mode="json") for a in session.exec(select(EntityAlias).where(EntityAlias.workspace_id == workspace_id)).all()],
        "artifacts": [a.model_dump(mode="json") for a in session.exec(select(Artifact).where(Artifact.workspace_id == workspace_id)).all()],
        "experiments": [e.model_dump(mode="json") for e in session.exec(select(Experiment).where(Experiment.workspace_id == workspace_id)).all()],
        "experiment_runs": [r.model_dump(mode="json") for r in session.exec(select(ExperimentRun).where(ExperimentRun.workspace_id == workspace_id)).all()],
        "experiment_memory": [m.model_dump(mode="json") for m in session.exec(select(ExperimentMemory).where(ExperimentMemory.workspace_id == workspace_id)).all()],
        "knowledge_memory": [k.model_dump(mode="json") for k in session.exec(select(KnowledgeMemory).where(KnowledgeMemory.workspace_id == workspace_id)).all()],
    }


def import_project_json(session: Session, bundle: dict[str, Any]) -> Workspace:
    """Re-import a project.json bundle into a new workspace with an identical graph."""
    ws_data = bundle["workspace"]
    new_ws_id = new_id("ws")
    ws = Workspace(
        id=new_ws_id,
        title=f"{ws_data['title']} (Imported)",
        research_question=ws_data.get("research_question", ""),
        adaptive_mode=ws_data.get("adaptive_mode", "explore"),
        layout_state=ws_data.get("layout_state", {}),
        saved=True,
    )
    session.add(ws)
    session.flush()

    source_map: dict[str, str] = {}
    for s in bundle.get("sources", []):
        new_sid = new_id("src")
        source_map[s["id"]] = new_sid
        session.add(
            Source(
                id=new_sid,
                workspace_id=new_ws_id,
                source_type=s.get("source_type", "pdf"),
                title=s["title"],
                authors=s.get("authors", []),
                year=s.get("year"),
                doi=s.get("doi"),
                arxiv_id=s.get("arxiv_id"),
                url=s.get("url"),
                abstract=s.get("abstract", ""),
                content_hash=s["content_hash"],
                raw_path=s.get("raw_path"),
                metadata_json=s.get("metadata_json", {}),
            )
        )

    node_map: dict[str, str] = {}
    cluster_map: dict[str, str] = {}
    for c in bundle.get("clusters", []):
        new_cid = new_id("cls")
        cluster_map[c["id"]] = new_cid

    for n in bundle.get("nodes", []):
        new_nid = deterministic_node_id(new_ws_id, n["type"], n["canonical_name"])
        node_map[n["id"]] = new_nid
        session.add(
            Node(
                id=new_nid,
                workspace_id=new_ws_id,
                type=n["type"],
                canonical_name=n["canonical_name"],
                title=n["title"],
                summary=n.get("summary", ""),
                trust_level=n.get("trust_level", "ai_hypothesis"),
                source_refs=[source_map.get(sr, sr) for sr in n.get("source_refs", [])],
                evidence=n.get("evidence", []),
                cluster_id=cluster_map.get(n.get("cluster_id")) if n.get("cluster_id") else None,
                x=float(n.get("x", 0.0)),
                y=float(n.get("y", 0.0)),
                pinned=bool(n.get("pinned", False)),
                created_by=n.get("created_by", "import"),
            )
        )

    for c in bundle.get("clusters", []):
        session.add(
            Cluster(
                id=cluster_map[c["id"]],
                workspace_id=new_ws_id,
                label=c["label"],
                node_ids=[node_map[nid] for nid in c.get("node_ids", []) if nid in node_map],
            )
        )

    session.flush()

    for e in bundle.get("edges", []):
        src = node_map.get(e["source_id"])
        tgt = node_map.get(e["target_id"])
        if not src or not tgt:
            continue
        new_eid = deterministic_edge_id(new_ws_id, src, tgt, e["type"])
        if session.get(Edge, new_eid) is None:
            session.add(
                Edge(
                    id=new_eid,
                    workspace_id=new_ws_id,
                    source_id=src,
                    target_id=tgt,
                    type=e["type"],
                    evidence=e.get("evidence", []),
                    origin=e.get("origin", "ai"),
                    confidence=float(e.get("confidence", 0.5)),
                    status=e.get("status", "suggested"),
                    created_by_agent=e.get("created_by_agent", "import"),
                )
            )

    for m in bundle.get("experiment_memory", []):
        session.add(
            ExperimentMemory(
                workspace_id=new_ws_id,
                config=m.get("config", {}),
                code_ref=m.get("code_ref", ""),
                dataset=m.get("dataset", ""),
                logs_excerpt=m.get("logs_excerpt", ""),
                error_signature=m.get("error_signature"),
                fix=m.get("fix"),
                result=m.get("result", {}),
                reused_count=int(m.get("reused_count", 0)),
            )
        )

    session.flush()
    return ws

