from __future__ import annotations

from typing import Any

from sqlmodel import Session, select

from app.config import REPO_ROOT
from app.graph.events import apply_mutation
from app.graph.pipeline import process_source_into_graph
from app.graph.relationships import create_validated_edge
from app.memory.store import read_knowledge_memory, write_knowledge_memory
from app.models.schema import (
    Artifact,
    Chunk,
    Edge,
    EdgeOrigin,
    GraphOp,
    Node,
    NodeType,
    Source,
    TrustLevel,
)


def tool_read_summarize(session: Session, workspace_id: str, query: str) -> dict[str, Any]:
    sources = session.exec(select(Source).where(Source.workspace_id == workspace_id)).all()
    if not sources:
        # Auto-ingest primary demo paper if workspace has no sources yet and user asks about crop disease
        demo_pdf = REPO_ROOT / "fixtures" / "demo" / "crop_disease_lightweight_cnn.pdf"
        if demo_pdf.exists():
            process_source_into_graph(
                session,
                workspace_id,
                source_type="pdf",
                file_path=demo_pdf,
                actor="literature_agent",
                allow_remote_enrichment=False,
            )
            sources = session.exec(select(Source).where(Source.workspace_id == workspace_id)).all()

    chunks = session.exec(select(Chunk).where(Chunk.workspace_id == workspace_id)).all()
    citations: list[dict[str, Any]] = []
    summaries: list[str] = []

    q_words = {w.lower() for w in query.split() if len(w) > 3}
    for s in sources:
        s_chunks = [c for c in chunks if c.source_id == s.id]
        best = s_chunks[0] if s_chunks else None
        best_score = -1
        for ch in s_chunks:
            score = sum(1 for w in q_words if w in ch.text.lower())
            if score > best_score:
                best_score = score
                best = ch
        quote = ""
        page = 1
        chunk_id = ""
        if best is not None:
            sentences = [seg.strip() for seg in best.text.split(".") if len(seg.strip()) > 20]
            quote = (sentences[0] + ".") if sentences else best.text[:160]
            page = best.page
            chunk_id = best.chunk_id
            citations.append(
                {
                    "source_id": s.id,
                    "source_title": s.title,
                    "chunk_id": chunk_id,
                    "page": page,
                    "quote": quote,
                }
            )
        summaries.append(f"**{s.title}** ({s.year or 'n.d.'}): {s.abstract[:280] or quote}")

    return {
        "summary": "\n\n".join(summaries) if summaries else "No sources loaded yet.",
        "citations": citations,
        "source_ids": [s.id for s in sources],
    }


def tool_compare_papers(session: Session, workspace_id: str, run_id: str | None = None) -> dict[str, Any]:
    sources = session.exec(select(Source).where(Source.workspace_id == workspace_id)).all()
    if len(sources) < 2:
        # Ensure second comparison paper is ingested if only 0 or 1 source exists
        for fname in ("crop_disease_lightweight_cnn.pdf", "plant_leaf_efficientnet_paper.pdf"):
            fpath = REPO_ROOT / "fixtures" / "demo" / fname
            if fpath.exists():
                process_source_into_graph(
                    session,
                    workspace_id,
                    source_type="pdf",
                    file_path=fpath,
                    actor="literature_agent",
                    run_id=run_id,
                    allow_remote_enrichment=False,
                )
        sources = session.exec(select(Source).where(Source.workspace_id == workspace_id)).all()

    nodes = session.exec(
        select(Node).where(Node.workspace_id == workspace_id, Node.deleted_at == None)  # noqa: E711
    ).all()
    edges = session.exec(select(Edge).where(Edge.workspace_id == workspace_id)).all()

    rows: list[dict[str, Any]] = []
    citations: list[dict[str, Any]] = []
    node_refs: list[str] = []

    for src in sources:
        src_nodes = [n for n in nodes if src.id in (n.source_refs or [])]
        methods = [n for n in src_nodes if n.type == "method"]
        datasets = [n for n in src_nodes if n.type == "dataset"]
        findings = [n for n in src_nodes if n.type == "finding"]
        limitations = [n for n in src_nodes if n.type == "limitation"]

        def _cell(items: list[Node], fallback: str) -> dict[str, Any]:
            if not items:
                return {"text": fallback, "evidence": None}
            first = items[0]
            ev = first.evidence[0] if first.evidence else None
            if ev:
                citations.append(
                    {
                        "source_id": src.id,
                        "source_title": src.title,
                        "chunk_id": ev.get("chunk_id", ""),
                        "page": ev.get("page", 1),
                        "quote": ev.get("quote", ""),
                    }
                )
            node_refs.append(first.id)
            return {"text": ", ".join(n.title for n in items), "evidence": ev}

        rows.append(
            {
                "paper_title": src.title,
                "year": src.year or 2024,
                "source_id": src.id,
                "methods": _cell(methods, "N/A"),
                "datasets": _cell(datasets, "N/A"),
                "key_findings": _cell(findings, "See abstract"),
                "limitations": _cell(limitations, "None noted"),
            }
        )

    artifact = Artifact(
        workspace_id=workspace_id,
        run_id=run_id,
        type="comparison_table",
        title="Paper Comparison Matrix",
        data={"columns": ["Paper", "Year", "Methods", "Datasets", "Key Findings", "Limitations"], "rows": rows},
        node_refs=list(dict.fromkeys(node_refs)),
        source_refs=[s.id for s in sources],
    )
    session.add(artifact)
    session.flush()

    return {
        "artifact": artifact.model_dump(mode="json"),
        "citations": citations,
        "source_ids": [s.id for s in sources],
        "summary": f"Compared {len(sources)} papers across {len(edges)} graph relationships.",
    }


def tool_find_gaps(session: Session, workspace_id: str, run_id: str | None = None) -> dict[str, Any]:
    nodes = session.exec(
        select(Node).where(Node.workspace_id == workspace_id, Node.deleted_at == None)  # noqa: E711
    ).all()
    limitations = [n for n in nodes if n.type == "limitation"]
    datasets = [n for n in nodes if n.type == "dataset"]
    methods = [n for n in nodes if n.type == "method"]

    gaps = [
        {
            "id": f"gap_{i+1}",
            "title": lim.title,
            "severity": "high" if "field" in lim.title.lower() or "cpu" in lim.title.lower() else "medium",
            "description": lim.summary,
            "evidence": lim.evidence[:1],
        }
        for i, lim in enumerate(limitations)
    ]
    if not gaps:
        gaps.append(
            {
                "id": "gap_1",
                "title": "Reproducibility on small CPU crop-leaf subsets",
                "severity": "high",
                "description": "Published baselines focus on full PlantVillage; compact CPU benchmarks need local verification.",
                "evidence": [],
            }
        )

    artifact = Artifact(
        workspace_id=workspace_id,
        run_id=run_id,
        type="research_gap_map",
        title="Research Gap Map",
        data={
            "gaps": gaps,
            "covered_methods": [m.title for m in methods],
            "covered_datasets": [d.title for d in datasets],
        },
        node_refs=[n.id for n in limitations],
        source_refs=list({ref for n in limitations for ref in (n.source_refs or [])}),
    )
    session.add(artifact)
    session.flush()

    return {
        "artifact": artifact.model_dump(mode="json"),
        "citations": [ev for n in limitations for ev in (n.evidence or [])],
        "source_ids": artifact.source_refs,
        "summary": f"Identified {len(gaps)} research gaps across {len(methods)} methods and {len(datasets)} datasets.",
    }


def tool_methodology_breakdown(session: Session, workspace_id: str, run_id: str | None = None) -> dict[str, Any]:
    nodes = session.exec(
        select(Node).where(Node.workspace_id == workspace_id, Node.deleted_at == None)  # noqa: E711
    ).all()
    methods = [n for n in nodes if n.type == "method"]
    datasets = [n for n in nodes if n.type == "dataset"]
    steps = [
        {
            "stage": f"Method {i+1}: {m.title}",
            "detail": m.summary,
            "trust_level": m.trust_level,
            "evidence": m.evidence[:1],
        }
        for i, m in enumerate(methods)
    ]
    artifact = Artifact(
        workspace_id=workspace_id,
        run_id=run_id,
        type="methodology_breakdown",
        title="Methodology Breakdown",
        data={"stages": steps, "datasets": [d.title for d in datasets]},
        node_refs=[m.id for m in methods],
        source_refs=list({ref for m in methods for ref in (m.source_refs or [])}),
    )
    session.add(artifact)
    session.flush()
    return {
        "artifact": artifact.model_dump(mode="json"),
        "citations": [ev for m in methods for ev in (m.evidence or [])],
        "source_ids": artifact.source_refs,
        "summary": f"Broken down {len(steps)} methodology stages.",
    }


def tool_plan_experiment(
    session: Session,
    workspace_id: str,
    prompt: str,
    run_id: str | None = None,
) -> dict[str, Any]:
    is_what_if = "what if" in prompt.lower() or "architecture" in prompt.lower() or "distillation" in prompt.lower() or "lr" in prompt.lower()
    plan_data = {
        "objective": "Evaluate lightweight crop disease classification on a compact CPU leaf dataset",
        "dataset": "AppleLeafSubset (synthetic/public 240-image 3-class crop leaf benchmark, CPU < 30s)",
        "model": "Compact Depthwise-Separable CNN (with Knowledge Distillation / Regularization)" if is_what_if else "Lightweight MobileNet-style Depthwise Separable CNN",
        "config": {
            "architecture": "depthwise_cnn_v2" if is_what_if else "mobilenet_tiny",
            "epochs": 8 if is_what_if else 5,
            "learning_rate": 0.002 if is_what_if else 0.005,
            "image_size": 32,
            "max_samples": 240,
        },
        "metrics": ["accuracy", "macro_f1", "cpu_latency_ms", "param_count"],
        "baseline_paper_metric": {"name": "MobileNetV2 (AppleLeafSubset)", "accuracy": 0.915},
        "resource_limits": {"timeout_s": 180, "memory_mb": 1024, "network": "disabled"},
    }
    artifact = Artifact(
        workspace_id=workspace_id,
        run_id=run_id,
        type="experiment_plan",
        title="Experiment Reproduction Plan" if not is_what_if else "What-If Experiment Plan",
        data=plan_data,
        node_refs=[],
        source_refs=[],
    )
    session.add(artifact)
    session.flush()

    write_knowledge_memory(
        session,
        workspace_id,
        title=artifact.title,
        content=f"Planned {plan_data['model']} on {plan_data['dataset']}",
        trust_level=TrustLevel.ai_hypothesis.value,
    )
    return {
        "artifact": artifact.model_dump(mode="json"),
        "plan": plan_data,
        "summary": f"Prepared {artifact.title} using {plan_data['model']}.",
        "source_ids": [],
        "citations": [],
    }

