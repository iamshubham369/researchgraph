from __future__ import annotations

import logging
from typing import Any, Literal

from pydantic import BaseModel, Field
from sqlmodel import Session, select

from app.extract.extractor import EvidenceSpan, validate_evidence_list
from app.graph.events import apply_mutation
from app.ingest.embeddings import cosine_similarity, embedder
from app.llm.client import LLMClient
from app.models.schema import Chunk, EdgeOrigin, EdgeStatus, GraphOp, Node

logger = logging.getLogger(__name__)

# Fixed ontology: relation -> list of (allowed_source_types, allowed_target_types)
ONTOLOGY: dict[str, list[tuple[set[str], set[str]]]] = {
    "discusses": [({"paper"}, {"concept", "method"})],
    "uses": [({"paper", "experiment"}, {"dataset", "method"})],
    "references": [({"paper"}, {"paper"})],
    "implements": [({"code", "experiment"}, {"method"})],
    "evaluated_on": [({"method"}, {"dataset"})],
    "produces": [({"experiment"}, {"result"})],
    "supports": [({"result", "finding"}, {"finding"})],
    "contradicts": [({"finding"}, {"finding"})],
    "motivates": [({"question"}, {"experiment"})],
    "extends": [({"paper"}, {"paper"}), ({"experiment"}, {"experiment"})],
    "has_limitation": [({"paper"}, {"limitation"})],
}


def is_valid_ontology_edge(edge_type: str, source_type: str, target_type: str) -> bool:
    rules = ONTOLOGY.get(edge_type)
    if not rules:
        return False
    return any(source_type in src_set and target_type in tgt_set for src_set, tgt_set in rules)


class CrossPaperVerification(BaseModel):
    relation: Literal[
        "none",
        "discusses",
        "uses",
        "references",
        "implements",
        "evaluated_on",
        "produces",
        "supports",
        "contradicts",
        "motivates",
        "extends",
        "has_limitation",
    ]
    evidence: list[EvidenceSpan] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)


CROSS_PAPER_SYSTEM_PROMPT = (
    "You verify whether two nodes from different sources have a valid scientific relationship "
    "supported strictly by the provided text chunks. Return relation='none' if not clearly supported."
)


def create_validated_edge(
    session: Session,
    workspace_id: str,
    source_node: Node,
    target_node: Node,
    edge_type: str,
    evidence: list[dict[str, Any]],
    origin: str = EdgeOrigin.ai.value,
    confidence: float = 0.7,
    status: str = EdgeStatus.suggested.value,
    actor: str = "graph_agent",
    run_id: str | None = None,
) -> dict[str, Any] | None:
    if source_node.id == target_node.id:
        return None
    if not is_valid_ontology_edge(edge_type, source_node.type, target_node.type):
        logger.warning(
            "Rejected ontology violation: %s (%s) -[%s]-> %s (%s)",
            source_node.title,
            source_node.type,
            edge_type,
            target_node.title,
            target_node.type,
        )
        return None
    if origin == EdgeOrigin.ai.value and not evidence:
        logger.warning(
            "Rejected AI edge %s -[%s]-> %s without evidence",
            source_node.title,
            edge_type,
            target_node.title,
        )
        return None

    # Enforce Hard Rule 1: AI edges default to suggested
    final_status = EdgeStatus.suggested.value if origin == EdgeOrigin.ai.value else status
    edge_dict, _ = apply_mutation(
        session,
        workspace_id,
        GraphOp.add_edge.value,
        {
            "source_id": source_node.id,
            "target_id": target_node.id,
            "type": edge_type,
            "evidence": evidence,
            "origin": origin,
            "confidence": confidence,
            "status": final_status,
            "created_by_agent": actor,
        },
        actor=actor,
        run_id=run_id,
    )
    return edge_dict


def discover_cross_paper_edges(
    session: Session,
    workspace_id: str,
    new_source_id: str,
    llm: LLMClient | None = None,
    top_k: int = 3,
    run_id: str | None = None,
) -> list[dict[str, Any]]:
    """Find top-k embedding neighbours across different sources and verify via LLM."""
    all_nodes = session.exec(
        select(Node).where(Node.workspace_id == workspace_id, Node.deleted_at == None)  # noqa: E711
    ).all()
    new_nodes = [n for n in all_nodes if new_source_id in (n.source_refs or []) and n.type in {"finding", "method", "paper"}]
    other_nodes = [n for n in all_nodes if new_source_id not in (n.source_refs or []) and n.type in {"finding", "method", "paper", "dataset"}]

    if not new_nodes or not other_nodes:
        return []

    client = llm or LLMClient()
    chunks = session.exec(select(Chunk).where(Chunk.workspace_id == workspace_id)).all()
    chunk_map = {c.chunk_id: c for c in chunks}

    new_vecs = embedder.embed_texts([f"{n.title} {n.summary}" for n in new_nodes])
    other_vecs = embedder.embed_texts([f"{n.title} {n.summary}" for n in other_nodes])

    pairs: list[tuple[float, Node, Node]] = []
    for n_node, n_vec in zip(new_nodes, new_vecs):
        for o_node, o_vec in zip(other_nodes, other_vecs):
            # Only consider pairs where at least one valid ontology relation exists
            if any(
                is_valid_ontology_edge(rel, n_node.type, o_node.type)
                for rel in ("supports", "contradicts", "extends", "uses", "evaluated_on")
            ):
                sim = cosine_similarity(n_vec, o_vec)
                if sim >= 0.45:
                    pairs.append((sim, n_node, o_node))

    pairs.sort(key=lambda item: item[0], reverse=True)
    created: list[dict[str, Any]] = []
    for _sim, src_n, tgt_n in pairs[:top_k]:
        ev_snippets = [*(src_n.evidence or [])[:2], *(tgt_n.evidence or [])[:2]]
        chunk_ids = [ev.get("chunk_id") for ev in ev_snippets if ev.get("chunk_id") in chunk_map]
        context_text = "\n".join(
            f"[chunk_id={cid} page={chunk_map[cid].page}] {chunk_map[cid].text[:600]}"
            for cid in dict.fromkeys(chunk_ids)
        )
        if not context_text:
            continue
        prompt = (
            f"Source node ({src_n.type}): {src_n.title} — {src_n.summary}\n"
            f"Target node ({tgt_n.type}): {tgt_n.title} — {tgt_n.summary}\n"
            f"Chunks:\n{context_text}"
        )
        try:
            verdict = client.generate_structured(CrossPaperVerification, CROSS_PAPER_SYSTEM_PROMPT, prompt)
        except FileNotFoundError:
            # In DEMO_MODE without a cached cross-paper entry, skip gracefully
            continue

        if verdict.relation == "none" or verdict.confidence < 0.6:
            continue
        valid_ev = validate_evidence_list(new_source_id, verdict.evidence, chunk_map, f"cross:{src_n.title}")
        if not valid_ev:
            continue
        edge = create_validated_edge(
            session,
            workspace_id,
            src_n,
            tgt_n,
            verdict.relation,
            valid_ev,
            origin=EdgeOrigin.ai.value,
            confidence=verdict.confidence,
            actor="graph_agent",
            run_id=run_id,
        )
        if edge:
            created.append(edge)
    return created

