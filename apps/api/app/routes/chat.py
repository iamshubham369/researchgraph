from __future__ import annotations

import asyncio
import json
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse
from sqlmodel import Session, select

from app.agents.orchestrator import start_chat_run
from app.db.session import get_session
from app.models.schema import Artifact, Conversation, Message, Workspace

router = APIRouter(tags=["chat"])


class ChatRequest(BaseModel):
    message: str
    conversation_id: Optional[str] = None


def _get_or_create_conversation(session: Session, workspace_id: str, conv_id: str | None) -> Conversation:
    if conv_id:
        conv = session.get(Conversation, conv_id)
        if conv:
            return conv
    conv = session.exec(
        select(Conversation).where(Conversation.workspace_id == workspace_id)
    ).first()
    if conv is None:
        conv = Conversation(workspace_id=workspace_id, title="Research Conversation")
        session.add(conv)
        session.commit()
        session.refresh(conv)
    return conv


@router.get("/workspaces/{workspace_id}/messages")
def list_messages(workspace_id: str, session: Session = Depends(get_session)) -> list[dict[str, Any]]:
    if session.get(Workspace, workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found")
    msgs = session.exec(
        select(Message)
        .where(Message.workspace_id == workspace_id)
        .order_by(Message.created_at.asc())
    ).all()
    return [m.model_dump(mode="json") for m in msgs]


@router.post("/workspaces/{workspace_id}/chat")
def post_chat(
    workspace_id: str,
    body: ChatRequest,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    if session.get(Workspace, workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found")
    conv = _get_or_create_conversation(session, workspace_id, body.conversation_id)
    return start_chat_run(session, workspace_id, conv.id, body.message)


@router.post("/workspaces/{workspace_id}/chat/stream")
async def stream_chat(
    workspace_id: str,
    body: ChatRequest,
    session: Session = Depends(get_session),
) -> EventSourceResponse:
    if session.get(Workspace, workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found")
    conv = _get_or_create_conversation(session, workspace_id, body.conversation_id)

    async def gen():
        # Run orchestrator in worker thread so SSE loop stays responsive
        result = await asyncio.to_thread(start_chat_run, session, workspace_id, conv.id, body.message)
        text = result.get("response_text") or ""
        if text:
            words = text.split(" ")
            for i in range(0, len(words), 3):
                chunk = " ".join(words[i : i + 3]) + (" " if i + 3 < len(words) else "")
                yield {"event": "token", "data": json.dumps({"token": chunk})}
                await asyncio.sleep(0.015)
        yield {"event": "done", "data": json.dumps(result, default=str)}

    return EventSourceResponse(gen())


@router.get("/workspaces/{workspace_id}/artifacts")
def list_artifacts(workspace_id: str, session: Session = Depends(get_session)) -> list[dict[str, Any]]:
    arts = session.exec(
        select(Artifact)
        .where(Artifact.workspace_id == workspace_id)
        .order_by(Artifact.created_at.desc())
    ).all()
    return [a.model_dump(mode="json") for a in arts]

