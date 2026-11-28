from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from app.db.session import get_session
from app.graph.events import apply_mutation
from app.models.schema import Conversation, GraphOp, NodeType, TrustLevel, Workspace, utcnow

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


class CreateWorkspaceRequest(BaseModel):
    title: str
    research_question: str = ""
    adaptive_mode: str = "explore"


class UpdateWorkspaceRequest(BaseModel):
    title: Optional[str] = None
    research_question: Optional[str] = None
    adaptive_mode: Optional[str] = None
    layout_state: Optional[dict[str, Any]] = None
    saved: Optional[bool] = None


@router.get("")
def list_workspaces(session: Session = Depends(get_session)) -> list[Workspace]:
    return list(session.exec(select(Workspace).order_by(Workspace.updated_at.desc())).all())


@router.post("")
def create_workspace(
    body: CreateWorkspaceRequest,
    session: Session = Depends(get_session),
) -> Workspace:
    ws = Workspace(
        title=body.title,
        research_question=body.research_question,
        adaptive_mode=body.adaptive_mode,
    )
    session.add(ws)
    session.flush()

    conv = Conversation(workspace_id=ws.id, title=body.title)
    session.add(conv)

    if body.research_question.strip():
        apply_mutation(
            session,
            ws.id,
            GraphOp.add_node.value,
            {
                "type": NodeType.question.value,
                "canonical_name": body.research_question.strip().lower(),
                "title": body.research_question.strip(),
                "summary": "Primary research question for this workspace.",
                "trust_level": TrustLevel.user_confirmed.value,
                "created_by": "user",
            },
            actor="user",
            broadcast=False,
        )

    session.commit()
    session.refresh(ws)
    return ws


@router.get("/{workspace_id}")
def get_workspace(workspace_id: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        raise HTTPException(status_code=404, detail="Workspace not found")
    conv = session.exec(
        select(Conversation).where(Conversation.workspace_id == workspace_id)
    ).first()
    return {
        **ws.model_dump(mode="json"),
        "conversation_id": conv.id if conv else None,
    }


@router.patch("/{workspace_id}")
def update_workspace(
    workspace_id: str,
    body: UpdateWorkspaceRequest,
    session: Session = Depends(get_session),
) -> Workspace:
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        raise HTTPException(status_code=404, detail="Workspace not found")
    if body.title is not None:
        ws.title = body.title
    if body.research_question is not None:
        ws.research_question = body.research_question
    if body.adaptive_mode is not None:
        ws.adaptive_mode = body.adaptive_mode
    if body.layout_state is not None:
        ws.layout_state = body.layout_state
    if body.saved is not None:
        ws.saved = body.saved
    ws.updated_at = utcnow()
    session.add(ws)
    session.commit()
    session.refresh(ws)
    return ws

