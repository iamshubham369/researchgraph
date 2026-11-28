from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from app.agents.orchestrator import resume_run_with_decision, start_chat_run
from app.db.session import get_session
from app.events.bus import event_bus
from app.models.schema import (
    AgentEvent,
    AgentPerformance,
    AgentRun,
    Approval,
    Conversation,
    utcnow,
)

router = APIRouter(tags=["agents"])


class DecideApprovalRequest(BaseModel):
    decision: str  # approved | rejected | edited
    edited_payload: Optional[dict[str, Any]] = None
    note: Optional[str] = None


class RedirectRunRequest(BaseModel):
    message: str


@router.get("/workspaces/{workspace_id}/agent-runs")
def list_agent_runs(workspace_id: str, session: Session = Depends(get_session)) -> list[AgentRun]:
    return list(
        session.exec(
            select(AgentRun)
            .where(AgentRun.workspace_id == workspace_id)
            .order_by(AgentRun.created_at.desc())
        ).all()
    )


@router.get("/workspaces/{workspace_id}/agent-events")
def list_agent_events(workspace_id: str, session: Session = Depends(get_session)) -> list[AgentEvent]:
    return list(
        session.exec(
            select(AgentEvent)
            .where(AgentEvent.workspace_id == workspace_id)
            .order_by(AgentEvent.ts.asc())
        ).all()
    )


@router.get("/workspaces/{workspace_id}/approvals")
def list_approvals(workspace_id: str, session: Session = Depends(get_session)) -> list[Approval]:
    return list(
        session.exec(
            select(Approval)
            .where(Approval.workspace_id == workspace_id)
            .order_by(Approval.created_at.desc())
        ).all()
    )


@router.post("/approvals/{approval_id}/decide")
def decide_approval(
    approval_id: str,
    body: DecideApprovalRequest,
) -> dict[str, Any]:
    from app.db.session import engine

    with Session(engine) as session:
        apr = session.get(Approval, approval_id)
        if apr is None:
            raise HTTPException(status_code=404, detail="Approval not found")
        if body.decision not in {"approved", "rejected", "edited"}:
            raise HTTPException(status_code=422, detail="decision must be approved, rejected, or edited")

        existing_payload = dict(apr.edited_payload or {})
        apr.status = body.decision
        if body.edited_payload is not None:
            apr.edited_payload = body.edited_payload
        apr.decision_note = body.note
        apr.decided_at = utcnow()
        session.add(apr)
        session.commit()
        session.refresh(apr)
        apr_dict = apr.model_dump(mode="json")

    event_bus.publish(apr_dict["workspace_id"], "approval_decided", apr_dict)

    if apr_dict["action"] == "apply_experiment_fix_and_rerun":
        payload = {**existing_payload, **(body.edited_payload or {})}
        exp_run_id = payload.get("experiment_run_id")
        if body.decision == "rejected":
            return {"approval": apr_dict, "experiment": {"status": "rejected"}}
        from app.experiments.runner import apply_fix_and_rerun

        with Session(engine) as session:
            exp_res = apply_fix_and_rerun(
                session,
                exp_run_id,
                fix_spec=payload.get("fix", "install_ml_deps_offline"),
            )
            session.commit()
        return {"approval": apr_dict, "experiment": exp_res}

    with Session(engine) as session:
        resumed = resume_run_with_decision(
            session,
            apr_dict["run_id"],
            {
                "decision": body.decision,
                "edited_payload": body.edited_payload,
                "note": body.note,
            },
        )
    return {"approval": apr_dict, "run": resumed}


@router.post("/runs/{run_id}/pause")
def pause_run(run_id: str, session: Session = Depends(get_session)) -> AgentRun:
    run = session.get(AgentRun, run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="Run not found")
    run.status = "paused"
    run.updated_at = utcnow()
    session.add(run)
    session.commit()
    session.refresh(run)
    event_bus.publish(run.workspace_id, "agent_event", {"run_id": run.id, "status": "paused", "agent": "orchestrator", "tool": "pause"})
    return run


@router.post("/runs/{run_id}/resume")
def resume_run(run_id: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    return resume_run_with_decision(session, run_id, {"decision": "resumed"})


@router.post("/runs/{run_id}/redirect")
def redirect_run(
    run_id: str,
    body: RedirectRunRequest,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    run = session.get(AgentRun, run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="Run not found")
    run.status = "redirected"
    run.updated_at = utcnow()
    session.add(run)
    session.commit()
    conv = session.get(Conversation, run.conversation_id) if run.conversation_id else None
    conv_id = conv.id if conv else ""
    if not conv_id:
        conv = session.exec(select(Conversation).where(Conversation.workspace_id == run.workspace_id)).first()
        conv_id = conv.id if conv else ""
    return start_chat_run(session, run.workspace_id, conv_id, body.message)


@router.get("/workspaces/{workspace_id}/agent-performance")
def list_agent_performance(
    workspace_id: str,
    session: Session = Depends(get_session),
) -> list[AgentPerformance]:
    return list(
        session.exec(
            select(AgentPerformance)
            .where(AgentPerformance.workspace_id == workspace_id)
            .order_by(AgentPerformance.ts.desc())
        ).all()
    )

