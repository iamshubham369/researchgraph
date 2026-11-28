from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from sqlmodel import Session, select

from app.extract.extractor import extract_from_chunks
from app.graph.clustering import cluster_workspace_graph
from app.graph.relationships import create_validated_edge, discover_cross_paper_edges
from app.ingest.metadata import enrich_and_create_paper_node
from app.ingest.pipeline import extract_pdf_pages, ingest_source
from app.llm.client import LLMClient
from app.models.schema import EdgeOrigin, Node
from app.resolve.resolver import normalize_entity_name, resolve_and_upsert_entity

logger = logging.getLogger(__name__)


def process_source_into_graph(
    session: Session,
    workspace_id: str,
    source_type: str = "pdf",
    file_path: str | Path | None = None,
    url: str | None = None,
    arxiv_id: str | None = None,
    title_override: str | None = None,
    actor: str = "user",
    run_id: str | None = None,
    llm: LLMClient | None = None,
    allow_remote_enrichment: bool | None = None,
) -> dict[str, Any]:
    """Full end-to-end M2 graph pipeline for a source."""
    source, chunks, pages, deduplicated = ingest_source(
        session=session,
        workspace_id=workspace_id,
        source_type=source_type,
        file_path=file_path,
        url=url,
        arxiv_id=arxiv_id,
        title_override=title_override,
    )
    if not pages and source.raw_path:
        pages, _ = extract_pdf_pages(source.raw_path)

    paper_node_dict = enrich_and_create_paper_node(
        session=session,
        workspace_id=workspace_id,
        source=source,
        pages=pages,
        actor=actor,
        run_id=run_id,
        allow_remote_enrichment=allow_remote_enrichment,
    )
    paper_node = session.get(Node, paper_node_dict["id"])

    client = llm or LLMClient()
    entities, relations, extract_stats = extract_from_chunks(
        source_id=source.id,
        paper_title=source.title,
        chunks=chunks,
        llm=client,
    )

    resolved_by_norm: dict[str, Node] = {}
    if paper_node is not None:
        resolved_by_norm[normalize_entity_name(paper_node.title)] = paper_node
        resolved_by_norm["paper"] = paper_node
        resolved_by_norm["this paper"] = paper_node

    resolution_counts: dict[str, int] = {}
    created_nodes: list[dict[str, Any]] = [paper_node_dict]

    for ent in entities:
        node_dict, outcome = resolve_and_upsert_entity(
            session=session,
            workspace_id=workspace_id,
            source_id=source.id,
            entity=ent,
            actor="evidence_agent",
            run_id=run_id,
        )
        resolution_counts[outcome] = resolution_counts.get(outcome, 0) + 1
        node_obj = session.get(Node, node_dict["id"])
        if node_obj is not None:
            resolved_by_norm[normalize_entity_name(ent["name"])] = node_obj
            resolved_by_norm[node_obj.canonical_name] = node_obj
            created_nodes.append(node_dict)

            # Default paper -> entity structural edge if valid in ontology and supported by entity evidence
            if paper_node is not None and ent.get("evidence"):
                default_rel = None
                if node_obj.type in {"concept", "method"}:
                    default_rel = "discusses"
                elif node_obj.type == "dataset":
                    default_rel = "uses"
                elif node_obj.type == "limitation":
                    default_rel = "has_limitation"
                if default_rel:
                    create_validated_edge(
                        session=session,
                        workspace_id=workspace_id,
                        source_node=paper_node,
                        target_node=node_obj,
                        edge_type=default_rel,
                        evidence=ent["evidence"],
                        origin=EdgeOrigin.ai.value,
                        confidence=ent.get("confidence", 0.8),
                        actor="graph_agent",
                        run_id=run_id,
                    )

    created_edges: list[dict[str, Any]] = []
    for rel in relations:
        src_key = normalize_entity_name(rel["source_name"])
        tgt_key = normalize_entity_name(rel["target_name"])
        src_node = resolved_by_norm.get(src_key)
        tgt_node = resolved_by_norm.get(tgt_key)
        if src_node is None or tgt_node is None:
            continue
        ed = create_validated_edge(
            session=session,
            workspace_id=workspace_id,
            source_node=src_node,
            target_node=tgt_node,
            edge_type=rel["relation"],
            evidence=rel["evidence"],
            origin=EdgeOrigin.ai.value,
            confidence=rel["confidence"],
            actor="graph_agent",
            run_id=run_id,
        )
        if ed:
            created_edges.append(ed)

    cross_edges = discover_cross_paper_edges(
        session=session,
        workspace_id=workspace_id,
        new_source_id=source.id,
        llm=client,
        run_id=run_id,
    )
    created_edges.extend(cross_edges)

    clusters = cluster_workspace_graph(session, workspace_id, llm=client)
    session.flush()

    return {
        "source": {"id": source.id, "title": source.title, "deduplicated": deduplicated, "chunks": len(chunks)},
        "extract_stats": extract_stats,
        "resolution_counts": resolution_counts,
        "nodes_processed": len(created_nodes),
        "edges_created": len(created_edges),
        "clusters": [{"id": c.id, "label": c.label, "count": len(c.node_ids)} for c in clusters],
    }

