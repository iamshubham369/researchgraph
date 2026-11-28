from __future__ import annotations

import json
from pathlib import Path

from rapidfuzz import fuzz
from sqlmodel import Session, select

from app.config import REPO_ROOT
from app.db.session import init_db, make_engine
from app.graph.pipeline import process_source_into_graph
from app.models.schema import Chunk, Edge, Node, Workspace
from app.resolve.resolver import normalize_entity_name, resolve_and_upsert_entity


def test_quality_harness_and_idempotency(tmp_path) -> None:
    eng = make_engine(f"sqlite:///{(tmp_path / 'quality_harness.db').as_posix()}")
    init_db(eng)

    labelled = json.loads((REPO_ROOT / "fixtures" / "demo" / "labelled_graph.json").read_text(encoding="utf-8"))
    pdf_path = REPO_ROOT / "fixtures" / "demo" / labelled["paper_file"]

    with Session(eng) as session:
        ws = Workspace(title="Quality Harness WS")
        session.add(ws)
        session.flush()

        # Run 1
        summary1 = process_source_into_graph(
            session=session,
            workspace_id=ws.id,
            source_type="pdf",
            file_path=pdf_path,
            actor="user",
            allow_remote_enrichment=False,
        )
        session.commit()

        nodes_r1 = session.exec(
            select(Node).where(Node.workspace_id == ws.id, Node.deleted_at == None)  # noqa: E711
        ).all()
        edges_r1 = session.exec(select(Edge).where(Edge.workspace_id == ws.id)).all()
        chunks = {c.chunk_id: c for c in session.exec(select(Chunk).where(Chunk.workspace_id == ws.id)).all()}

        # Verify Hard Rule 1 on AI-created nodes & edges
        ai_nodes = [n for n in nodes_r1 if n.type != "paper"]
        assert all(n.trust_level == "ai_hypothesis" for n in ai_nodes)
        assert all(e.status == "suggested" for e in edges_r1 if e.origin == "ai")

        # Run 2 (idempotency test)
        summary2 = process_source_into_graph(
            session=session,
            workspace_id=ws.id,
            source_type="pdf",
            file_path=pdf_path,
            actor="user",
            allow_remote_enrichment=False,
        )
        session.commit()
        assert summary2["source"]["deduplicated"] is True

        nodes_r2 = session.exec(
            select(Node).where(Node.workspace_id == ws.id, Node.deleted_at == None)  # noqa: E711
        ).all()
        edges_r2 = session.exec(select(Edge).where(Edge.workspace_id == ws.id)).all()
        assert {n.id for n in nodes_r1} == {n.id for n in nodes_r2}
        assert {e.id for e in edges_r1} == {e.id for e in edges_r2}

        # Precision & Recall against labelled_graph.json (excluding Paper node)
        expected_nodes = {(item["type"], item["canonical_name"]) for item in labelled["expected_nodes"]}
        predicted_nodes = {(n.type, n.canonical_name) for n in ai_nodes}
        tp_nodes = len(expected_nodes & predicted_nodes)
        node_precision = tp_nodes / len(predicted_nodes) if predicted_nodes else 0.0
        node_recall = tp_nodes / len(expected_nodes) if expected_nodes else 0.0

        node_by_id = {n.id: n for n in nodes_r1}
        expected_edges = {
            (item["source_type"], item["relation"], item["target_name"])
            for item in labelled["expected_edges"]
        }
        predicted_edges = {
            (node_by_id[e.source_id].type, e.type, node_by_id[e.target_id].canonical_name)
            for e in edges_r1
            if e.source_id in node_by_id and e.target_id in node_by_id
        }
        tp_edges = len(expected_edges & predicted_edges)
        edge_precision = tp_edges / len(predicted_edges) if predicted_edges else 0.0
        edge_recall = tp_edges / len(expected_edges) if expected_edges else 0.0

        # Evidence-validity rate (rapidfuzz partial_ratio >= 90)
        total_ev = 0
        valid_ev = 0
        for item in [*ai_nodes, *edges_r1]:
            for ev in item.evidence or []:
                total_ev += 1
                ch = chunks.get(ev.get("chunk_id", ""))
                if ch is not None:
                    score = fuzz.partial_ratio(
                        " ".join(ev.get("quote", "").split()).lower(),
                        " ".join(ch.text.split()).lower(),
                    )
                    if score >= 90:
                        valid_ev += 1
        evidence_validity_rate = valid_ev / total_ev if total_ev else 0.0

        # Duplicate-merge rate on duplicate_pairs fixture
        merged_ok = 0
        dup_pairs = labelled["duplicate_pairs"]
        for idx, pair in enumerate(dup_pairs):
            n_a, _ = resolve_and_upsert_entity(
                session,
                ws.id,
                f"dup_src_{idx}",
                {
                    "name": pair["a"],
                    "type": pair["type"],
                    "aliases": [],
                    "description": pair["a"],
                    "evidence": [{"source_id": f"dup_src_{idx}", "chunk_id": "dup", "page": 1, "quote": pair["a"]}],
                },
            )
            n_b, _ = resolve_and_upsert_entity(
                session,
                ws.id,
                f"dup_src_{idx}_b",
                {
                    "name": pair["b"],
                    "type": pair["type"],
                    "aliases": [],
                    "description": pair["a"],
                    "evidence": [{"source_id": f"dup_src_{idx}_b", "chunk_id": "dup", "page": 1, "quote": pair["b"]}],
                },
            )
            if (n_a["id"] == n_b["id"]) == pair["should_merge"]:
                merged_ok += 1
        duplicate_merge_rate = merged_ok / len(dup_pairs) if dup_pairs else 0.0

        # Write real measured metrics to /docs/metrics.md
        metrics_md = (
            "# Graph Pipeline Quality Metrics\n\n"
            f"Fixture: `{labelled['paper_file']}` (`DEMO_MODE=true`)\n\n"
            "| Metric | Measured Value | Details |\n"
            "|---|---|---|\n"
            f"| Node Precision | {node_precision:.3f} | {tp_nodes}/{len(predicted_nodes)} |\n"
            f"| Node Recall | {node_recall:.3f} | {tp_nodes}/{len(expected_nodes)} |\n"
            f"| Edge Precision | {edge_precision:.3f} | {tp_edges}/{len(predicted_edges)} |\n"
            f"| Edge Recall | {edge_recall:.3f} | {tp_edges}/{len(expected_edges)} |\n"
            f"| Evidence-Validity Rate | {evidence_validity_rate:.3f} | {valid_ev}/{total_ev} quotes >= 90 partial_ratio |\n"
            f"| Duplicate-Merge Rate | {duplicate_merge_rate:.3f} | {merged_ok}/{len(dup_pairs)} pairs |\n"
            f"| Clusters Created | {len(summary1['clusters'])} | Leiden/Louvain |\n"
        )
        docs_metrics = REPO_ROOT / "docs" / "metrics.md"
        docs_metrics.parent.mkdir(parents=True, exist_ok=True)
        docs_metrics.write_text(metrics_md, encoding="utf-8")

        print(
            f"\n[Quality Harness] node_P={node_precision:.3f} node_R={node_recall:.3f} "
            f"edge_P={edge_precision:.3f} edge_R={edge_recall:.3f} "
            f"evidence_validity={evidence_validity_rate:.3f} dup_merge={duplicate_merge_rate:.3f}"
        )

        assert evidence_validity_rate == 1.0
        assert node_precision >= 0.85
        assert node_recall >= 0.85
        assert duplicate_merge_rate >= 0.66

