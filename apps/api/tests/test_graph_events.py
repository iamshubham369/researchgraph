from __future__ import annotations

from sqlalchemy import text
from sqlmodel import Session, select

from app.db.seed import seed_demo_workspace
from app.db.session import init_db, make_engine
from app.graph.events import apply_mutation, redo_last_event, revert_run, undo_last_event
from app.models.schema import Edge, EntityAlias, GraphOp, Node, Workspace


def _setup_session(tmp_path):
    db_path = tmp_path / "test_m1.db"
    eng = make_engine(f"sqlite:///{db_path.as_posix()}")
    init_db(eng)
    return eng


def test_sqlite_wal_and_seed(tmp_path) -> None:
    eng = _setup_session(tmp_path)
    with Session(eng) as session:
        mode = session.exec(text("PRAGMA journal_mode;")).one()[0]
        assert mode.lower() == "wal"

        ws = seed_demo_workspace(session)
        session.commit()
        assert ws.id == "ws_crop_disease_demo"
        nodes = session.exec(select(Node).where(Node.workspace_id == ws.id)).all()
        assert len(nodes) == 1
        assert nodes[0].type == "question"


def test_event_inverse_round_trip(tmp_path) -> None:
    eng = _setup_session(tmp_path)
    with Session(eng) as session:
        ws = Workspace(title="Event Test")
        session.add(ws)
        session.flush()

        # 1. Add two nodes + edge
        n1, _ = apply_mutation(
            session,
            ws.id,
            GraphOp.add_node.value,
            {"type": "paper", "title": "MobileNet Crop Paper", "summary": "S1"},
            actor="literature_agent",
            broadcast=False,
        )
        n2, _ = apply_mutation(
            session,
            ws.id,
            GraphOp.add_node.value,
            {"type": "method", "title": "Depthwise Separable Conv", "summary": "M1"},
            actor="evidence_agent",
            broadcast=False,
        )
        e1, _ = apply_mutation(
            session,
            ws.id,
            GraphOp.add_edge.value,
            {
                "source_id": n1["id"],
                "target_id": n2["id"],
                "type": "discusses",
                "confidence": 0.9,
                "status": "suggested",
            },
            actor="graph_agent",
            broadcast=False,
        )

        # 2. Update edge status + update node
        apply_mutation(
            session,
            ws.id,
            GraphOp.update_edge_status.value,
            {"id": e1["id"], "status": "accepted"},
            actor="user",
            broadcast=False,
        )
        apply_mutation(
            session,
            ws.id,
            GraphOp.update_node.value,
            {"id": n2["id"], "fields": {"title": "MobileNetV2 Conv"}},
            actor="user",
            broadcast=False,
        )
        assert session.get(Edge, e1["id"]).status == "accepted"
        assert session.get(Node, n2["id"]).title == "MobileNetV2 Conv"

        # Undo node update and edge status update
        undo_last_event(session, ws.id, broadcast=False)
        assert session.get(Node, n2["id"]).title == "Depthwise Separable Conv"
        undo_last_event(session, ws.id, broadcast=False)
        assert session.get(Edge, e1["id"]).status == "suggested"

        # Redo both in exact order
        redo_last_event(session, ws.id, broadcast=False)
        assert session.get(Edge, e1["id"]).status == "accepted"
        redo_last_event(session, ws.id, broadcast=False)
        assert session.get(Node, n2["id"]).title == "MobileNetV2 Conv"

        # Undo edge creation, then redo
        undo_last_event(session, ws.id, broadcast=False)  # update_node
        undo_last_event(session, ws.id, broadcast=False)  # update_edge_status
        undo_last_event(session, ws.id, broadcast=False)  # add_edge
        assert session.get(Edge, e1["id"]) is None
        redo_last_event(session, ws.id, broadcast=False)
        assert session.get(Edge, e1["id"]) is not None


def test_merge_nodes_and_revert_run(tmp_path) -> None:
    eng = _setup_session(tmp_path)
    with Session(eng) as session:
        ws = Workspace(title="Merge & Revert Test")
        session.add(ws)
        session.flush()

        p, _ = apply_mutation(
            session,
            ws.id,
            GraphOp.add_node.value,
            {"type": "paper", "title": "Paper A"},
            run_id="run_1",
            broadcast=False,
        )
        c1, _ = apply_mutation(
            session,
            ws.id,
            GraphOp.add_node.value,
            {"type": "concept", "title": "CNN", "evidence": [{"quote": "q1"}]},
            run_id="run_1",
            broadcast=False,
        )
        c2, _ = apply_mutation(
            session,
            ws.id,
            GraphOp.add_node.value,
            {"type": "concept", "title": "Convolutional Neural Network", "evidence": [{"quote": "q2"}]},
            run_id="run_1",
            broadcast=False,
        )
        e, _ = apply_mutation(
            session,
            ws.id,
            GraphOp.add_edge.value,
            {"source_id": p["id"], "target_id": c2["id"], "type": "discusses"},
            run_id="run_1",
            broadcast=False,
        )

        # Merge c2 into c1
        apply_mutation(
            session,
            ws.id,
            GraphOp.merge_nodes.value,
            {"keep_id": c1["id"], "merge_id": c2["id"], "similarity": 0.92},
            run_id="run_2",
            broadcast=False,
        )
        assert session.get(Node, c2["id"]).deleted_at is not None
        assert session.get(Edge, e["id"]).target_id == c1["id"]
        assert len(session.get(Node, c1["id"]).evidence) == 2
        assert len(session.exec(select(EntityAlias)).all()) == 1

        # Undo merge
        undo_last_event(session, ws.id, broadcast=False)
        assert session.get(Node, c2["id"]).deleted_at is None
        assert session.get(Edge, e["id"]).target_id == c2["id"]
        assert len(session.get(Node, c1["id"]).evidence) == 1
        assert len(session.exec(select(EntityAlias)).all()) == 0

        # Revert entire run_1
        reverted = revert_run(session, ws.id, "run_1", broadcast=False)
        assert reverted == 4
        active_nodes = session.exec(
            select(Node).where(Node.workspace_id == ws.id, Node.deleted_at == None)  # noqa: E711
        ).all()
        assert active_nodes == []
        assert session.exec(select(Edge).where(Edge.workspace_id == ws.id)).all() == []

