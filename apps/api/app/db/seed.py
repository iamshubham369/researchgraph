from __future__ import annotations

from sqlmodel import Session, select

from app.db.session import init_db, session_scope
from app.graph.events import apply_mutation
from app.models.schema import Conversation, GraphOp, NodeType, TrustLevel, Workspace


DEMO_WORKSPACE_ID = "ws_crop_disease_demo"
DEMO_QUESTION = "Can lightweight deep-learning models improve crop disease detection?"


def seed_demo_workspace(session: Session) -> Workspace:
    ws = session.get(Workspace, DEMO_WORKSPACE_ID)
    if ws is not None:
        return ws

    ws = Workspace(
        id=DEMO_WORKSPACE_ID,
        title="Crop Disease Detection Study",
        research_question=DEMO_QUESTION,
        adaptive_mode="explore",
        saved=True,
    )
    session.add(ws)
    session.flush()

    conv = Conversation(
        id="conv_crop_disease_demo",
        workspace_id=ws.id,
        title="Initial Investigation",
    )
    session.add(conv)

    # Seed the initial Research Question node (user-created)
    apply_mutation(
        session,
        ws.id,
        GraphOp.add_node.value,
        {
            "type": NodeType.question.value,
            "canonical_name": DEMO_QUESTION.lower(),
            "title": DEMO_QUESTION,
            "summary": "Primary research question investigating parameter-efficient CNNs on small crop leaf datasets.",
            "trust_level": TrustLevel.user_confirmed.value,
            "created_by": "user",
        },
        actor="user",
        broadcast=False,
    )
    session.flush()
    return ws


def main() -> None:
    init_db()
    with session_scope() as session:
        existing = session.exec(select(Workspace)).all()
        ws = seed_demo_workspace(session)
        print(f"Seeded workspace id={ws.id} title={ws.title!r} (total workspaces={len(existing) or 1})")


if __name__ == "__main__":
    main()

