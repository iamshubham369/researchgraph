"""Scripted end-to-end demo runner verifying deterministic full-journey replay."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from sqlmodel import Session, select

from app.config import REPO_ROOT, settings
from app.db.session import engine, init_db
from app.events.bus import event_bus
from app.experiments.runner import apply_fix_and_rerun, start_experiment_with_debug
from app.export.exporter import export_workspace
from app.graph.pipeline import process_source_into_graph
from app.models.schema import Conversation, Edge, Node, Workspace
from app.agents.orchestrator import start_chat_run


def _canonical_graph_signature(session: Session, workspace_id: str) -> tuple[set, set]:
    nodes = session.exec(
        select(Node).where(Node.workspace_id == workspace_id, Node.deleted_at == None)  # noqa: E711
    ).all()
    edges = session.exec(select(Edge).where(Edge.workspace_id == workspace_id)).all()
    by_id = {n.id: (n.type, n.canonical_name) for n in nodes}
    node_sig = {(n.type, n.canonical_name, n.trust_level) for n in nodes}
    edge_sig = {
        (by_id[e.source_id], e.type, by_id[e.target_id], e.status, e.origin)
        for e in edges
        if e.source_id in by_id and e.target_id in by_id
    }
    return node_sig, edge_sig


def run_full_journey(session: Session, label: str) -> dict[str, Any]:
    ws = Workspace(
        title=f"Crop Disease Detection ({label})",
        research_question="Can lightweight deep-learning models improve crop disease detection?",
        adaptive_mode="explore",
        saved=True,
    )
    session.add(ws)
    session.flush()
    conv = Conversation(workspace_id=ws.id, title=ws.title)
    session.add(conv)
    session.commit()

    # Step 1 & 2: Ingest primary & comparison papers -> graph + clusters
    for fname in ("crop_disease_lightweight_cnn.pdf", "plant_leaf_efficientnet_paper.pdf"):
        process_source_into_graph(
            session=session,
            workspace_id=ws.id,
            source_type="pdf",
            file_path=REPO_ROOT / "fixtures" / "demo" / fname,
            actor="user",
            allow_remote_enrichment=False,
        )
    session.commit()

    # Step 3: Comparison artifact + gap map via LangGraph orchestrator
    cmp_out = start_chat_run(session, ws.id, conv.id, "Compare these papers on crop disease detection")
    gap_out = start_chat_run(session, ws.id, conv.id, "Find the research gaps")

    # Step 4: Baseline reproduction experiment -> deliberate MISSING_DEP failure -> approve fix -> reproduced Result
    exp1_pending = start_experiment_with_debug(
        session,
        ws.id,
        name="MobileNet Tiny Baseline",
        config={"architecture": "mobilenet_tiny", "epochs": 4, "learning_rate": 0.005, "image_size": 32, "max_samples": 240},
    )
    assert exp1_pending["status"] == "awaiting_fix_approval"
    exp1_done = apply_fix_and_rerun(session, exp1_pending["experiment_run"]["id"], "install_ml_deps_offline")
    assert exp1_done["status"] == "completed"

    # Step 5: What-If rerun -> reuses stored fix from experiment_memory -> extends parent Experiment
    exp2_pending = start_experiment_with_debug(
        session,
        ws.id,
        name="What-If: depthwise_cnn_v2",
        config={"architecture": "depthwise_cnn_v2", "epochs": 6, "learning_rate": 0.002, "image_size": 32, "max_samples": 240},
        parent_experiment_id=exp1_pending["experiment"]["id"],
    )
    assert exp2_pending["status"] == "awaiting_fix_approval"
    assert exp2_pending["reused_memory_id"] is not None
    exp2_done = apply_fix_and_rerun(session, exp2_pending["experiment_run"]["id"], "install_ml_deps_offline")
    assert exp2_done["status"] == "completed"

    # Step 6: Export Markdown, PDF, project.json
    exp_md = export_workspace(session, ws.id, "markdown")
    exp_pdf = export_workspace(session, ws.id, "pdf")
    exp_json = export_workspace(session, ws.id, "json")
    session.commit()

    node_sig, edge_sig = _canonical_graph_signature(session, ws.id)
    recorded = event_bus.recent(ws.id)
    return {
        "workspace_id": ws.id,
        "nodes": len(node_sig),
        "edges": len(edge_sig),
        "node_sig": node_sig,
        "edge_sig": edge_sig,
        "comparison_artifact_id": cmp_out["artifact"]["id"],
        "gap_artifact_id": gap_out["artifact"]["id"],
        "baseline_metrics": exp1_done["experiment_run"]["metrics"],
        "whatif_metrics": exp2_done["experiment_run"]["metrics"],
        "whatif_reused_memory_id": exp2_pending["reused_memory_id"],
        "exports": [exp_md.file_path, exp_pdf.file_path, exp_json.file_path],
        "events": recorded,
    }


def main() -> None:
    if not settings.demo_mode:
        print("Warning: forcing DEMO_MODE=true semantics via cached LLM path", file=sys.stderr)
    init_db(engine)

    with Session(engine) as s1:
        r1 = run_full_journey(s1, "Run 1")
    with Session(engine) as s2:
        r2 = run_full_journey(s2, "Run 2")

    assert r1["node_sig"] == r2["node_sig"], (
        f"Graph nodes differ across demo runs! diff={r1['node_sig'] ^ r2['node_sig']}"
    )
    assert r1["edge_sig"] == r2["edge_sig"], (
        f"Graph edges differ across demo runs! diff={r1['edge_sig'] ^ r2['edge_sig']}"
    )

    recorded_path = REPO_ROOT / "fixtures" / "demo" / "recorded_events.jsonl"
    recorded_path.parent.mkdir(parents=True, exist_ok=True)
    with recorded_path.open("w", encoding="utf-8") as fh:
        for ev in r1["events"]:
            fh.write(json.dumps(ev, default=str) + "\n")

    print(
        json.dumps(
            {
                "demo_status": "PASS",
                "identical_graphs": True,
                "run1_nodes": r1["nodes"],
                "run1_edges": r1["edges"],
                "run2_nodes": r2["nodes"],
                "run2_edges": r2["edges"],
                "baseline_metrics": r1["baseline_metrics"],
                "whatif_metrics": r1["whatif_metrics"],
                "whatif_reused_memory_id": r1["whatif_reused_memory_id"],
                "recorded_events": len(r1["events"]),
                "exports": r1["exports"],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
