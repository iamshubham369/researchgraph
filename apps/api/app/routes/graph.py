from __future__ import annotations

from collections import deque
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlmodel import Session, select

from app.db.session import get_session
from app.graph.events import apply_mutation, redo_last_event, revert_run, undo_last_event
from app.graph.relationships import is_valid_ontology_edge
from app.models.schema import (
    Cluster,
    Edge,
    EdgeOrigin,
    EdgeStatus,
    EntityAlias,
    GraphOp,
    Node,
    TrustLevel,
    Workspace,
)

router = APIRouter(tags=["graph"])


class CreateNodeRequest(BaseModel):
    workspace_id: str
    type: str
    title: str
    summary: str = ""
    trust_level: str = TrustLevel.user_confirmed.value
    x: float = 0.0
    y: float = 0.0
    pinned: bool = False


class UpdateNodeRequest(BaseModel):
    title: Optional[str] = None
    summary: Optional[str] = None
    trust_level: Optional[str] = None
    x: Optional[float] = None
    y: Optional[float] = None
    pinned: Optional[bool] = None
    cluster_id: Optional[str] = None


class MergeNodesRequest(BaseModel):
    workspace_id: str
    keep_id: str
    merge_id: str
    similarity: float = 1.0


class CreateEdgeRequest(BaseModel):
    workspace_id: str
    source_id: str
    target_id: str
    type: str
    origin: str = EdgeOrigin.user.value
    status: str = EdgeStatus.accepted.value
    confidence: float = 1.0
    evidence: list[dict[str, Any]] = []


class UpdateEdgeStatusRequest(BaseModel):
    status: str


class UpdateEdgeRequest(BaseModel):
    type: Optional[str] = None
    status: Optional[str] = None
    evidence: Optional[list[dict[str, Any]]] = None


class ResolveDuplicateRequest(BaseModel):
    action: str  # merge | dismiss


@router.get("/workspaces/{workspace_id}/graph")
def get_workspace_graph(
    workspace_id: str,
    focus: Optional[str] = Query(default=None),
    depth: int = Query(default=2, ge=1, le=5),
    types: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    cluster: Optional[str] = Query(default=None),
    include_rejected: bool = Query(default=False),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    if session.get(Workspace, workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found")

    all_nodes = session.exec(
        select(Node).where(Node.workspace_id == workspace_id, Node.deleted_at == None)  # noqa: E711
    ).all()
    all_edges = session.exec(select(Edge).where(Edge.workspace_id == workspace_id)).all()
    clusters = session.exec(select(Cluster).where(Cluster.workspace_id == workspace_id)).all()
    duplicates = session.exec(
        select(EntityAlias).where(
            EntityAlias.workspace_id == workspace_id,
            EntityAlias.status == "possible_duplicate",
        )
    ).all()

    node_ids = {n.id for n in all_nodes}

    if focus and focus in node_ids:
        adj: dict[str, set[str]] = {nid: set() for nid in node_ids}
        for e in all_edges:
            if e.source_id in adj and e.target_id in adj:
                adj[e.source_id].add(e.target_id)
                adj[e.target_id].add(e.source_id)
        visited = {focus}
        q: deque[tuple[str, int]] = deque([(focus, 0)])
        while q:
            curr, d = q.popleft()
            if d >= depth:
                continue
            for nxt in adj.get(curr, set()):
                if nxt not in visited:
                    visited.add(nxt)
                    q.append((nxt, d + 1))
        node_ids = visited

    type_filter = {t.strip() for t in types.split(",") if t.strip()} if types else None
    status_filter = {s.strip() for s in status.split(",") if s.strip()} if status else None

    filtered_nodes = [
        n
        for n in all_nodes
        if n.id in node_ids
        and (type_filter is None or n.type in type_filter)
        and (cluster is None or n.cluster_id == cluster)
    ]
    visible_ids = {n.id for n in filtered_nodes}

    filtered_edges = [
        e
        for e in all_edges
        if e.source_id in visible_ids
        and e.target_id in visible_ids
        and (include_rejected or e.status != "rejected")
        and (status_filter is None or e.status in status_filter)
    ]

    return {
        "nodes": [n.model_dump(mode="json") for n in filtered_nodes],
        "edges": [e.model_dump(mode="json") for e in filtered_edges],
        "clusters": [c.model_dump(mode="json") for c in clusters],
        "duplicates": [d.model_dump(mode="json") for d in duplicates],
    }


@router.post("/nodes")
def create_node(body: CreateNodeRequest, session: Session = Depends(get_session)) -> dict[str, Any]:
    result, _ = apply_mutation(
        session,
        body.workspace_id,
        GraphOp.add_node.value,
        {
            "type": body.type,
            "canonical_name": body.title.strip().lower(),
            "title": body.title.strip(),
            "summary": body.summary,
            "trust_level": body.trust_level,
            "x": body.x,
            "y": body.y,
            "pinned": body.pinned,
            "created_by": "user",
        },
        actor="user",
    )
    session.commit()
    return result


@router.patch("/nodes/{node_id}")
def patch_node(node_id: str, body: UpdateNodeRequest, session: Session = Depends(get_session)) -> dict[str, Any]:
    node = session.get(Node, node_id)
    if node is None or node.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Node not found")
    fields = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    if not fields:
        return node.model_dump(mode="json")
    result, _ = apply_mutation(
        session,
        node.workspace_id,
        GraphOp.update_node.value,
        {"id": node_id, "fields": fields},
        actor="user",
    )
    session.commit()
    return result


@router.delete("/nodes/{node_id}")
def delete_node(node_id: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    node = session.get(Node, node_id)
    if node is None or node.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Node not found")
    result, _ = apply_mutation(
        session,
        node.workspace_id,
        GraphOp.delete_node.value,
        {"id": node_id},
        actor="user",
    )
    session.commit()
    return result


@router.post("/nodes/merge")
def merge_nodes(body: MergeNodesRequest, session: Session = Depends(get_session)) -> dict[str, Any]:
    result, _ = apply_mutation(
        session,
        body.workspace_id,
        GraphOp.merge_nodes.value,
        {"keep_id": body.keep_id, "merge_id": body.merge_id, "similarity": body.similarity},
        actor="user",
    )
    session.commit()
    return result


@router.post("/edges")
def create_edge(body: CreateEdgeRequest, session: Session = Depends(get_session)) -> dict[str, Any]:
    src = session.get(Node, body.source_id)
    tgt = session.get(Node, body.target_id)
    if src is None or tgt is None:
        raise HTTPException(status_code=404, detail="Source or target node not found")
    if body.origin == EdgeOrigin.ai.value and not is_valid_ontology_edge(body.type, src.type, tgt.type):
        raise HTTPException(status_code=422, detail=f"Invalid ontology relation {src.type} -[{body.type}]-> {tgt.type}")
    result, _ = apply_mutation(
        session,
        body.workspace_id,
        GraphOp.add_edge.value,
        body.model_dump(),
        actor="user" if body.origin == EdgeOrigin.user.value else "system",
    )
    session.commit()
    return result


@router.patch("/edges/{edge_id}/status")
def patch_edge_status(
    edge_id: str,
    body: UpdateEdgeStatusRequest,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    edge = session.get(Edge, edge_id)
    if edge is None:
        raise HTTPException(status_code=404, detail="Edge not found")
    if body.status not in {s.value for s in EdgeStatus}:
        raise HTTPException(status_code=422, detail=f"Invalid status: {body.status}")
    result, _ = apply_mutation(
        session,
        edge.workspace_id,
        GraphOp.update_edge_status.value,
        {"id": edge_id, "status": body.status},
        actor="user",
    )
    session.commit()
    return result


@router.patch("/edges/{edge_id}")
def patch_edge(
    edge_id: str,
    body: UpdateEdgeRequest,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    edge = session.get(Edge, edge_id)
    if edge is None:
        raise HTTPException(status_code=404, detail="Edge not found")
    if body.status is not None:
        apply_mutation(
            session,
            edge.workspace_id,
            GraphOp.update_edge_status.value,
            {"id": edge_id, "status": body.status},
            actor="user",
        )
    if body.type is not None:
        edge.type = body.type
    if body.evidence is not None:
        edge.evidence = body.evidence
    session.add(edge)
    session.commit()
    session.refresh(edge)
    return edge.model_dump(mode="json")


@router.get("/workspaces/{workspace_id}/duplicates")
def list_duplicates(workspace_id: str, session: Session = Depends(get_session)) -> list[dict[str, Any]]:
    items = session.exec(
        select(EntityAlias).where(
            EntityAlias.workspace_id == workspace_id,
            EntityAlias.status == "possible_duplicate",
        )
    ).all()
    out = []
    for item in items:
        n1 = session.get(Node, item.node_id)
        n2 = session.get(Node, item.candidate_node_id) if item.candidate_node_id else None
        if n1 and n2 and n1.deleted_at is None and n2.deleted_at is None:
            out.append(
                {
                    "id": item.id,
                    "similarity": item.similarity,
                    "node": n1.model_dump(mode="json"),
                    "candidate": n2.model_dump(mode="json"),
                }
            )
    return out


@router.post("/workspaces/{workspace_id}/duplicates/{alias_id}/resolve")
def resolve_duplicate(
    workspace_id: str,
    alias_id: str,
    body: ResolveDuplicateRequest,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    item = session.get(EntityAlias, alias_id)
    if item is None or item.workspace_id != workspace_id:
        raise HTTPException(status_code=404, detail="Duplicate item not found")
    if body.action == "merge" and item.candidate_node_id:
        apply_mutation(
            session,
            workspace_id,
            GraphOp.merge_nodes.value,
            {"keep_id": item.candidate_node_id, "merge_id": item.node_id, "similarity": item.similarity},
            actor="user",
        )
        item.status = "merged"
    else:
        item.status = "dismissed"
    session.add(item)
    session.commit()
    return {"status": item.status, "alias_id": alias_id}


@router.post("/graph/undo")
@router.post("/workspaces/{workspace_id}/graph/undo")
def undo_graph(workspace_id: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    ev = undo_last_event(session, workspace_id)
    session.commit()
    return {"undone": ev is not None, "seq": ev.seq if ev else None}


@router.post("/graph/redo")
@router.post("/workspaces/{workspace_id}/graph/redo")
def redo_graph(workspace_id: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    ev = redo_last_event(session, workspace_id)
    session.commit()
    return {"redone": ev is not None, "seq": ev.seq if ev else None}


@router.post("/graph/revert-run/{run_id}")
@router.post("/workspaces/{workspace_id}/graph/revert-run/{run_id}")
def revert_agent_run(
    run_id: str,
    workspace_id: str,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    count = revert_run(session, workspace_id, run_id)
    session.commit()
    return {"run_id": run_id, "reverted_events": count}

