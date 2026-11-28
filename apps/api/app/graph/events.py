from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import delete
from sqlmodel import Session, select

from app.events.bus import event_bus
from app.models.schema import (
    Edge,
    EntityAlias,
    GraphEvent,
    GraphOp,
    Node,
    deterministic_edge_id,
    deterministic_node_id,
    utcnow,
)


def _node_to_dict(node: Node) -> dict[str, Any]:
    return {
        "id": node.id,
        "workspace_id": node.workspace_id,
        "type": node.type,
        "canonical_name": node.canonical_name,
        "title": node.title,
        "summary": node.summary,
        "trust_level": node.trust_level,
        "source_refs": list(node.source_refs or []),
        "evidence": list(node.evidence or []),
        "cluster_id": node.cluster_id,
        "x": node.x,
        "y": node.y,
        "pinned": node.pinned,
        "created_by": node.created_by,
        "run_id": node.run_id,
        "deleted_at": node.deleted_at.isoformat() if node.deleted_at else None,
    }


def _edge_to_dict(edge: Edge) -> dict[str, Any]:
    return {
        "id": edge.id,
        "workspace_id": edge.workspace_id,
        "source_id": edge.source_id,
        "target_id": edge.target_id,
        "type": edge.type,
        "evidence": list(edge.evidence or []),
        "origin": edge.origin,
        "confidence": edge.confidence,
        "status": edge.status,
        "created_by_agent": edge.created_by_agent,
        "run_id": edge.run_id,
        "supersedes_id": edge.supersedes_id,
    }


def _normalize_name(name: str) -> str:
    return " ".join(name.strip().lower().split())


def _apply_forward(
    session: Session,
    workspace_id: str,
    op: str,
    payload: dict[str, Any],
    actor: str,
    run_id: str | None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Execute one graph mutation and return (normalized_payload, inverse_payload)."""
    if op == GraphOp.add_node.value:
        node_type = payload["type"]
        canonical = payload.get("canonical_name") or _normalize_name(payload["title"])
        node_id = payload.get("id") or deterministic_node_id(workspace_id, node_type, canonical)
        existing = session.get(Node, node_id)

        if existing is not None and existing.deleted_at is None:
            prev = _node_to_dict(existing)
            # Idempotent upsert: merge source_refs and evidence without losing existing fields
            merged_refs = list(dict.fromkeys([*(existing.source_refs or []), *(payload.get("source_refs") or [])]))
            existing_ev = list(existing.evidence or [])
            for ev in payload.get("evidence") or []:
                if ev not in existing_ev:
                    existing_ev.append(ev)
            existing.source_refs = merged_refs
            existing.evidence = existing_ev
            if payload.get("summary") and len(payload["summary"]) > len(existing.summary or ""):
                existing.summary = payload["summary"]
            if payload.get("cluster_id") is not None:
                existing.cluster_id = payload["cluster_id"]
            existing.updated_at = utcnow()
            session.add(existing)
            session.flush()
            inv = {
                "op": GraphOp.update_node.value,
                "payload": {
                    "id": existing.id,
                    "fields": {
                        "source_refs": prev["source_refs"],
                        "evidence": prev["evidence"],
                        "summary": prev["summary"],
                        "cluster_id": prev["cluster_id"],
                    },
                },
            }
            return _node_to_dict(existing), inv

        if existing is not None and existing.deleted_at is not None:
            existing.deleted_at = None
            existing.title = payload.get("title", existing.title)
            existing.summary = payload.get("summary", existing.summary)
            existing.trust_level = payload.get("trust_level", existing.trust_level)
            existing.source_refs = list(payload.get("source_refs", existing.source_refs))
            existing.evidence = list(payload.get("evidence", existing.evidence))
            existing.cluster_id = payload.get("cluster_id", existing.cluster_id)
            existing.x = float(payload.get("x", existing.x))
            existing.y = float(payload.get("y", existing.y))
            existing.pinned = bool(payload.get("pinned", existing.pinned))
            existing.updated_at = utcnow()
            session.add(existing)
            session.flush()
            inv = {"op": GraphOp.delete_node.value, "payload": {"id": existing.id}}
            return _node_to_dict(existing), inv

        node = Node(
            id=node_id,
            workspace_id=workspace_id,
            type=node_type,
            canonical_name=canonical,
            title=payload["title"],
            summary=payload.get("summary", ""),
            trust_level=payload.get("trust_level", "ai_hypothesis"),
            source_refs=list(payload.get("source_refs") or []),
            evidence=list(payload.get("evidence") or []),
            cluster_id=payload.get("cluster_id"),
            x=float(payload.get("x", 0.0)),
            y=float(payload.get("y", 0.0)),
            pinned=bool(payload.get("pinned", False)),
            created_by=payload.get("created_by", actor),
            run_id=run_id or payload.get("run_id"),
        )
        session.add(node)
        session.flush()
        inv = {"op": GraphOp.delete_node.value, "payload": {"id": node.id}}
        return _node_to_dict(node), inv

    if op == GraphOp.delete_node.value:
        node_id = payload["id"]
        node = session.get(Node, node_id)
        if node is None:
            raise ValueError(f"Node not found: {node_id}")
        snapshot = _node_to_dict(node)
        # Also snapshot incident active edges so undo restores them cleanly
        incident_edges = session.exec(
            select(Edge).where(
                Edge.workspace_id == workspace_id,
                (Edge.source_id == node_id) | (Edge.target_id == node_id),
            )
        ).all()
        edge_snapshots = [_edge_to_dict(e) for e in incident_edges]
        for e in incident_edges:
            session.delete(e)
        node.deleted_at = utcnow()
        node.updated_at = utcnow()
        session.add(node)
        session.flush()
        inv = {
            "op": "restore_node",
            "payload": {"node": snapshot, "edges": edge_snapshots},
        }
        return {"id": node_id, "deleted_edge_ids": [e["id"] for e in edge_snapshots]}, inv

    if op == "restore_node":
        node_data = payload["node"]
        node = session.get(Node, node_data["id"])
        if node is None:
            node = Node(**{k: v for k, v in node_data.items() if k != "deleted_at"})
        node.deleted_at = None
        node.updated_at = utcnow()
        session.add(node)
        session.flush()
        for edge_data in payload.get("edges", []):
            if session.get(Edge, edge_data["id"]) is None:
                session.add(Edge(**edge_data))
        session.flush()
        inv = {"op": GraphOp.delete_node.value, "payload": {"id": node.id}}
        return _node_to_dict(node), inv

    if op == GraphOp.update_node.value:
        node_id = payload["id"]
        fields = payload["fields"]
        node = session.get(Node, node_id)
        if node is None:
            raise ValueError(f"Node not found: {node_id}")
        prev_fields: dict[str, Any] = {}
        for k, v in fields.items():
            if hasattr(node, k):
                prev_fields[k] = getattr(node, k)
                setattr(node, k, v)
        node.updated_at = utcnow()
        session.add(node)
        session.flush()
        inv = {"op": GraphOp.update_node.value, "payload": {"id": node_id, "fields": prev_fields}}
        return _node_to_dict(node), inv

    if op == GraphOp.add_edge.value:
        source_id = payload["source_id"]
        target_id = payload["target_id"]
        edge_type = payload["type"]
        edge_id = payload.get("id") or deterministic_edge_id(workspace_id, source_id, target_id, edge_type)
        existing = session.get(Edge, edge_id)
        if existing is not None:
            prev = _edge_to_dict(existing)
            existing_ev = list(existing.evidence or [])
            for ev in payload.get("evidence") or []:
                if ev not in existing_ev:
                    existing_ev.append(ev)
            existing.evidence = existing_ev
            existing.confidence = max(existing.confidence, float(payload.get("confidence", existing.confidence)))
            session.add(existing)
            session.flush()
            inv = {
                "op": "restore_edge",
                "payload": {"edge": prev},
            }
            return _edge_to_dict(existing), inv

        edge = Edge(
            id=edge_id,
            workspace_id=workspace_id,
            source_id=source_id,
            target_id=target_id,
            type=edge_type,
            evidence=list(payload.get("evidence") or []),
            origin=payload.get("origin", "ai"),
            confidence=float(payload.get("confidence", 0.5)),
            status=payload.get("status", "suggested"),
            created_by_agent=payload.get("created_by_agent", actor),
            run_id=run_id or payload.get("run_id"),
            supersedes_id=payload.get("supersedes_id"),
        )
        session.add(edge)
        session.flush()
        inv = {"op": GraphOp.delete_edge.value, "payload": {"id": edge.id}}
        return _edge_to_dict(edge), inv

    if op == "restore_edge":
        edge_data = payload["edge"]
        existing = session.get(Edge, edge_data["id"])
        if existing is None:
            existing = Edge(**edge_data)
        else:
            for k, v in edge_data.items():
                if hasattr(existing, k):
                    setattr(existing, k, v)
        session.add(existing)
        session.flush()
        inv = {"op": GraphOp.delete_edge.value, "payload": {"id": existing.id}}
        return _edge_to_dict(existing), inv

    if op == GraphOp.delete_edge.value:
        edge_id = payload["id"]
        edge = session.get(Edge, edge_id)
        if edge is None:
            raise ValueError(f"Edge not found: {edge_id}")
        snapshot = _edge_to_dict(edge)
        session.delete(edge)
        session.flush()
        inv = {"op": GraphOp.add_edge.value, "payload": snapshot}
        return {"id": edge_id}, inv

    if op == GraphOp.update_edge_status.value:
        edge_id = payload["id"]
        new_status = payload["status"]
        edge = session.get(Edge, edge_id)
        if edge is None:
            raise ValueError(f"Edge not found: {edge_id}")
        prev_status = edge.status
        edge.status = new_status
        session.add(edge)
        session.flush()
        inv = {
            "op": GraphOp.update_edge_status.value,
            "payload": {"id": edge_id, "status": prev_status},
        }
        return _edge_to_dict(edge), inv

    if op == GraphOp.merge_nodes.value:
        keep_id = payload["keep_id"]
        merge_id = payload["merge_id"]
        keep_node = session.get(Node, keep_id)
        merge_node = session.get(Node, merge_id)
        if keep_node is None or merge_node is None:
            raise ValueError("Both keep_id and merge_id nodes must exist")

        keep_snapshot = _node_to_dict(keep_node)
        merge_snapshot = _node_to_dict(merge_node)

        # Union evidence and source_refs onto keep_node
        keep_node.source_refs = list(dict.fromkeys([*(keep_node.source_refs or []), *(merge_node.source_refs or [])]))
        keep_ev = list(keep_node.evidence or [])
        for ev in merge_node.evidence or []:
            if ev not in keep_ev:
                keep_ev.append(ev)
        keep_node.evidence = keep_ev
        keep_node.updated_at = utcnow()
        session.add(keep_node)

        # Record alias
        alias = EntityAlias(
            workspace_id=workspace_id,
            node_id=keep_id,
            alias=merge_node.title,
            normalized_alias=_normalize_name(merge_node.canonical_name),
            similarity=float(payload.get("similarity", 1.0)),
            status="merged",
        )
        session.add(alias)

        # Rewire edges pointing to/from merge_node
        rewired: list[dict[str, Any]] = []
        deleted_dups: list[dict[str, Any]] = []
        edges = session.exec(
            select(Edge).where(
                Edge.workspace_id == workspace_id,
                (Edge.source_id == merge_id) | (Edge.target_id == merge_id),
            )
        ).all()
        for e in edges:
            old_src, old_tgt = e.source_id, e.target_id
            new_src = keep_id if e.source_id == merge_id else e.source_id
            new_tgt = keep_id if e.target_id == merge_id else e.target_id
            if new_src == new_tgt:
                deleted_dups.append(_edge_to_dict(e))
                session.delete(e)
                continue
            dup = session.exec(
                select(Edge).where(
                    Edge.workspace_id == workspace_id,
                    Edge.source_id == new_src,
                    Edge.target_id == new_tgt,
                    Edge.type == e.type,
                    Edge.id != e.id,
                )
            ).first()
            if dup is not None:
                deleted_dups.append(_edge_to_dict(e))
                session.delete(e)
            else:
                rewired.append({"id": e.id, "old_source_id": old_src, "old_target_id": old_tgt})
                e.source_id = new_src
                e.target_id = new_tgt
                session.add(e)

        merge_node.deleted_at = utcnow()
        merge_node.updated_at = utcnow()
        session.add(merge_node)
        session.flush()

        inv = {
            "op": "unmerge_nodes",
            "payload": {
                "keep_snapshot": keep_snapshot,
                "merge_snapshot": merge_snapshot,
                "alias_id": alias.id,
                "rewired_edges": rewired,
                "deleted_edges": deleted_dups,
            },
        }
        return {"keep_id": keep_id, "merge_id": merge_id, "alias_id": alias.id}, inv

    if op == "unmerge_nodes":
        keep_snap = payload["keep_snapshot"]
        merge_snap = payload["merge_snapshot"]
        keep_node = session.get(Node, keep_snap["id"])
        merge_node = session.get(Node, merge_snap["id"])
        if keep_node:
            keep_node.source_refs = keep_snap["source_refs"]
            keep_node.evidence = keep_snap["evidence"]
            keep_node.updated_at = utcnow()
            session.add(keep_node)
        if merge_node:
            merge_node.deleted_at = None
            merge_node.updated_at = utcnow()
            session.add(merge_node)
        alias_id = payload.get("alias_id")
        if alias_id:
            alias_obj = session.get(EntityAlias, alias_id)
            if alias_obj:
                session.delete(alias_obj)
        for rw in payload.get("rewired_edges", []):
            edge = session.get(Edge, rw["id"])
            if edge:
                edge.source_id = rw["old_source_id"]
                edge.target_id = rw["old_target_id"]
                session.add(edge)
        for de in payload.get("deleted_edges", []):
            if session.get(Edge, de["id"]) is None:
                session.add(Edge(**de))
        session.flush()
        inv = {
            "op": GraphOp.merge_nodes.value,
            "payload": {"keep_id": keep_snap["id"], "merge_id": merge_snap["id"]},
        }
        return {"restored_id": merge_snap["id"]}, inv

    raise ValueError(f"Unsupported graph op: {op}")


def apply_mutation(
    session: Session,
    workspace_id: str,
    op: str,
    payload: dict[str, Any],
    actor: str = "system",
    run_id: str | None = None,
    record_event: bool = True,
    broadcast: bool = True,
) -> tuple[dict[str, Any], GraphEvent | None]:
    """Mutate the graph, append an event + inverse_payload, and broadcast via SSE."""
    result, inverse = _apply_forward(session, workspace_id, op, payload, actor, run_id)

    ev: GraphEvent | None = None
    if record_event:
        # Clear undone future redo events on new forward edit
        session.exec(
            delete(GraphEvent).where(
                GraphEvent.workspace_id == workspace_id,
                GraphEvent.undone == True,  # noqa: E712
            )
        )
        ev = GraphEvent(
            workspace_id=workspace_id,
            op=op,
            payload=result if op in {GraphOp.add_node.value, GraphOp.add_edge.value} else payload,
            inverse_payload=inverse,
            run_id=run_id,
            actor=actor,
            undone=False,
        )
        session.add(ev)
        session.flush()

    if broadcast:
        event_bus.publish(
            workspace_id,
            "graph_mutation",
            {
                "op": op,
                "result": result,
                "seq": ev.seq if ev else None,
                "actor": actor,
                "run_id": run_id,
            },
        )
    return result, ev


def undo_last_event(session: Session, workspace_id: str, broadcast: bool = True) -> GraphEvent | None:
    last_ev = session.exec(
        select(GraphEvent)
        .where(GraphEvent.workspace_id == workspace_id, GraphEvent.undone == False)  # noqa: E712
        .order_by(GraphEvent.seq.desc())
    ).first()
    if last_ev is None:
        return None

    inv = last_ev.inverse_payload
    result, _ = _apply_forward(
        session,
        workspace_id,
        inv["op"],
        inv["payload"],
        actor="undo",
        run_id=last_ev.run_id,
    )
    last_ev.undone = True
    session.add(last_ev)
    session.flush()

    if broadcast:
        event_bus.publish(
            workspace_id,
            "graph_undo",
            {"seq": last_ev.seq, "inverse_op": inv["op"], "result": result},
        )
    return last_ev


def redo_last_event(session: Session, workspace_id: str, broadcast: bool = True) -> GraphEvent | None:
    next_ev = session.exec(
        select(GraphEvent)
        .where(GraphEvent.workspace_id == workspace_id, GraphEvent.undone == True)  # noqa: E712
        .order_by(GraphEvent.seq.asc())
    ).first()
    if next_ev is None:
        return None

    result, _ = _apply_forward(
        session,
        workspace_id,
        next_ev.op,
        next_ev.payload,
        actor="redo",
        run_id=next_ev.run_id,
    )
    next_ev.undone = False
    session.add(next_ev)
    session.flush()

    if broadcast:
        event_bus.publish(
            workspace_id,
            "graph_redo",
            {"seq": next_ev.seq, "op": next_ev.op, "result": result},
        )
    return next_ev


def revert_run(session: Session, workspace_id: str, run_id: str, broadcast: bool = True) -> int:
    events = session.exec(
        select(GraphEvent)
        .where(
            GraphEvent.workspace_id == workspace_id,
            GraphEvent.run_id == run_id,
            GraphEvent.undone == False,  # noqa: E712
        )
        .order_by(GraphEvent.seq.desc())
    ).all()
    count = 0
    for ev in events:
        inv = ev.inverse_payload
        _apply_forward(session, workspace_id, inv["op"], inv["payload"], actor="revert_run", run_id=run_id)
        ev.undone = True
        session.add(ev)
        count += 1
    session.flush()
    if broadcast and count:
        event_bus.publish(workspace_id, "graph_revert_run", {"run_id": run_id, "reverted_count": count})
    return count

