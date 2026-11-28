from __future__ import annotations

import re
import string
from typing import Any

from sqlmodel import Session, select

from app.graph.events import apply_mutation
from app.ingest.embeddings import cosine_similarity, embedder
from app.models.schema import EntityAlias, GraphOp, Node, TrustLevel, deterministic_node_id

ACRONYM_MAP: dict[str, str] = {
    "cnn": "convolutional neural network",
    "cnns": "convolutional neural networks",
    "dl": "deep learning",
    "ml": "machine learning",
    "dsc": "depthwise separable convolution",
    "kd": "knowledge distillation",
    "vit": "vision transformer",
    "sgd": "stochastic gradient descent",
    "iot": "internet of things",
    "uav": "unmanned aerial vehicle",
    "roi": "region of interest",
    "flops": "floating point operations",
}


def normalize_entity_name(name: str) -> str:
    cleaned = name.lower().strip()
    cleaned = cleaned.translate(str.maketrans({ch: " " for ch in string.punctuation}))
    tokens = [ACRONYM_MAP.get(tok, tok) for tok in cleaned.split()]
    return " ".join(tokens)


def resolve_and_upsert_entity(
    session: Session,
    workspace_id: str,
    source_id: str,
    entity: dict[str, Any],
    actor: str = "evidence_agent",
    run_id: str | None = None,
) -> tuple[dict[str, Any], str]:
    """
    Resolve an extracted entity against existing nodes in workspace.
    Returns (node_dict, resolution_outcome) where outcome in:
      'idempotent_upsert' | 'alias_merged' | 'embedding_merged' | 'possible_duplicate' | 'new_node'
    """
    ent_type = entity["type"]
    raw_name = entity["name"].strip()
    norm_name = normalize_entity_name(raw_name)
    aliases = [raw_name, *(entity.get("aliases") or [])]

    # 1. Exact deterministic ID match (idempotent rerun check)
    det_id = deterministic_node_id(workspace_id, ent_type, norm_name)
    exact_node = session.get(Node, det_id)
    if exact_node is not None and exact_node.deleted_at is None:
        node_dict, _ = apply_mutation(
            session,
            workspace_id,
            GraphOp.add_node.value,
            {
                "id": det_id,
                "type": ent_type,
                "canonical_name": norm_name,
                "title": exact_node.title,
                "summary": entity.get("description", ""),
                "source_refs": [source_id],
                "evidence": entity.get("evidence") or [],
            },
            actor=actor,
            run_id=run_id,
        )
        return node_dict, "idempotent_upsert"

    # 2. Alias table match
    alias_norms = [normalize_entity_name(a) for a in aliases if a.strip()]
    existing_aliases = session.exec(
        select(EntityAlias).where(
            EntityAlias.workspace_id == workspace_id,
            EntityAlias.status == "merged",
            EntityAlias.normalized_alias.in_(alias_norms),
        )
    ).all()
    for al in existing_aliases:
        target = session.get(Node, al.node_id)
        if target is not None and target.deleted_at is None and target.type == ent_type:
            node_dict, _ = apply_mutation(
                session,
                workspace_id,
                GraphOp.add_node.value,
                {
                    "id": target.id,
                    "type": target.type,
                    "canonical_name": target.canonical_name,
                    "title": target.title,
                    "summary": entity.get("description", ""),
                    "source_refs": [source_id],
                    "evidence": entity.get("evidence") or [],
                },
                actor=actor,
                run_id=run_id,
            )
            return node_dict, "alias_merged"

    # 3. Embedding cosine similarity against active nodes of same type
    candidates = session.exec(
        select(Node).where(
            Node.workspace_id == workspace_id,
            Node.type == ent_type,
            Node.deleted_at == None,  # noqa: E711
        )
    ).all()

    best_node: Node | None = None
    best_sim = 0.0
    if candidates:
        query_vec = embedder.embed_one(f"{norm_name} {entity.get('description', '')}")
        cand_texts = [f"{c.canonical_name} {c.summary}" for c in candidates]
        cand_vecs = embedder.embed_texts(cand_texts)
        for c_node, c_vec in zip(candidates, cand_vecs):
            # Also check exact normalized alias overlap
            if normalize_entity_name(c_node.title) == norm_name:
                best_node, best_sim = c_node, 1.0
                break
            sim = cosine_similarity(query_vec, c_vec)
            if sim > best_sim:
                best_sim = sim
                best_node = c_node

    if best_node is not None and best_sim >= 0.88:
        node_dict, _ = apply_mutation(
            session,
            workspace_id,
            GraphOp.add_node.value,
            {
                "id": best_node.id,
                "type": best_node.type,
                "canonical_name": best_node.canonical_name,
                "title": best_node.title,
                "summary": entity.get("description", ""),
                "source_refs": [source_id],
                "evidence": entity.get("evidence") or [],
            },
            actor=actor,
            run_id=run_id,
        )
        # Store alias for future deterministic lookup
        if not session.exec(
            select(EntityAlias).where(
                EntityAlias.workspace_id == workspace_id,
                EntityAlias.node_id == best_node.id,
                EntityAlias.normalized_alias == norm_name,
            )
        ).first():
            session.add(
                EntityAlias(
                    workspace_id=workspace_id,
                    node_id=best_node.id,
                    alias=raw_name,
                    normalized_alias=norm_name,
                    similarity=best_sim,
                    status="merged",
                )
            )
            session.flush()
        return node_dict, "embedding_merged"

    # 4. Create new node (always defaulting to ai_hypothesis per Hard Rule 1)
    node_dict, _ = apply_mutation(
        session,
        workspace_id,
        GraphOp.add_node.value,
        {
            "id": det_id,
            "type": ent_type,
            "canonical_name": norm_name,
            "title": raw_name,
            "summary": entity.get("description", ""),
            "trust_level": TrustLevel.ai_hypothesis.value,
            "source_refs": [source_id],
            "evidence": entity.get("evidence") or [],
            "created_by": actor,
        },
        actor=actor,
        run_id=run_id,
    )

    # Record declared aliases as merged aliases pointing to this node
    for a in entity.get("aliases") or []:
        na = normalize_entity_name(a)
        if na and na != norm_name:
            exists = session.exec(
                select(EntityAlias).where(
                    EntityAlias.workspace_id == workspace_id,
                    EntityAlias.node_id == det_id,
                    EntityAlias.normalized_alias == na,
                )
            ).first()
            if not exists:
                session.add(
                    EntityAlias(
                        workspace_id=workspace_id,
                        node_id=det_id,
                        alias=a,
                        normalized_alias=na,
                        similarity=1.0,
                        status="merged",
                    )
                )

    outcome = "new_node"
    if best_node is not None and 0.75 <= best_sim < 0.88:
        outcome = "possible_duplicate"
        exists_dup = session.exec(
            select(EntityAlias).where(
                EntityAlias.workspace_id == workspace_id,
                EntityAlias.node_id == det_id,
                EntityAlias.candidate_node_id == best_node.id,
                EntityAlias.status == "possible_duplicate",
            )
        ).first()
        if not exists_dup:
            session.add(
                EntityAlias(
                    workspace_id=workspace_id,
                    node_id=det_id,
                    candidate_node_id=best_node.id,
                    alias=best_node.title,
                    normalized_alias=best_node.canonical_name,
                    similarity=best_sim,
                    status="possible_duplicate",
                )
            )
    session.flush()
    return node_dict, outcome

