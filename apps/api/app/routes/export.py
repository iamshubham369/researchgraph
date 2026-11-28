from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlmodel import Session, select

from app.db.session import get_session
from app.export.exporter import export_workspace, import_project_json
from app.models.schema import (
    AgentEvent,
    Approval,
    ExperimentRun,
    ExportRecord,
    GraphEvent,
    Workspace,
)

router = APIRouter(tags=["export"])


@router.post("/workspaces/{workspace_id}/export")
def create_export(
    workspace_id: str,
    fmt: str = Query(default="markdown", alias="format"),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    if session.get(Workspace, workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found")
    try:
        rec = export_workspace(session, workspace_id, fmt)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    session.commit()
    session.refresh(rec)
    return {
        **rec.model_dump(mode="json"),
        "download_url": f"/exports/{rec.id}/download",
    }


@router.get("/workspaces/{workspace_id}/exports")
def list_exports(workspace_id: str, session: Session = Depends(get_session)) -> list[ExportRecord]:
    return list(
        session.exec(
            select(ExportRecord)
            .where(ExportRecord.workspace_id == workspace_id)
            .order_by(ExportRecord.created_at.desc())
        ).all()
    )


@router.get("/exports/{export_id}/download")
def download_export(export_id: str, session: Session = Depends(get_session)) -> FileResponse:
    rec = session.get(ExportRecord, export_id)
    if rec is None or not Path(rec.file_path).exists():
        raise HTTPException(status_code=404, detail="Export file not found")
    return FileResponse(path=rec.file_path, filename=Path(rec.file_path).name)


@router.post("/workspaces/import")
def import_workspace(
    bundle: dict[str, Any],
    session: Session = Depends(get_session),
) -> Workspace:
    ws = import_project_json(session, bundle)
    session.commit()
    session.refresh(ws)
    return ws


@router.get("/workspaces/{workspace_id}/timeline")
def get_timeline(workspace_id: str, session: Session = Depends(get_session)) -> list[dict[str, Any]]:
    if session.get(Workspace, workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found")

    items: list[dict[str, Any]] = []
    for ev in session.exec(select(GraphEvent).where(GraphEvent.workspace_id == workspace_id)).all():
        items.append(
            {
                "kind": "graph_event",
                "title": f"Graph: {ev.op}",
                "detail": f"actor={ev.actor}, undone={ev.undone}",
                "ts": ev.ts.isoformat(),
            }
        )
    for ae in session.exec(select(AgentEvent).where(AgentEvent.workspace_id == workspace_id)).all():
        items.append(
            {
                "kind": "agent_event",
                "title": f"{ae.agent} · {ae.tool}",
                "detail": ae.output_summary,
                "ts": ae.ts.isoformat(),
            }
        )
    for ap in session.exec(select(Approval).where(Approval.workspace_id == workspace_id)).all():
        items.append(
            {
                "kind": "approval",
                "title": f"Approval ({ap.status}): {ap.action}",
                "detail": ap.risk_note,
                "ts": ap.created_at.isoformat(),
            }
        )
    for er in session.exec(select(ExperimentRun).where(ExperimentRun.workspace_id == workspace_id)).all():
        items.append(
            {
                "kind": "experiment_run",
                "title": f"Experiment Run ({er.status})",
                "detail": f"metrics={er.metrics}" if er.metrics else (er.error_signature or ""),
                "ts": er.created_at.isoformat(),
            }
        )
    items.sort(key=lambda x: x["ts"], reverse=True)
    return items

