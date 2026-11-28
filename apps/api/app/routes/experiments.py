from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from app.db.session import get_session
from app.experiments.runner import apply_fix_and_rerun, start_experiment_with_debug
from app.models.schema import Experiment, ExperimentMemory, ExperimentRun, Workspace

router = APIRouter(tags=["experiments"])


class RunExperimentRequest(BaseModel):
    name: str = "Crop Disease Lightweight CNN"
    architecture: str = "mobilenet_tiny"
    epochs: int = 5
    learning_rate: float = 0.005
    image_size: int = 32
    max_samples: int = 240


class WhatIfRequest(BaseModel):
    name: Optional[str] = None
    architecture: Optional[str] = None
    epochs: Optional[int] = None
    learning_rate: Optional[float] = None


@router.get("/workspaces/{workspace_id}/experiments")
def list_experiments(workspace_id: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    if session.get(Workspace, workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found")
    exps = session.exec(
        select(Experiment)
        .where(Experiment.workspace_id == workspace_id)
        .order_by(Experiment.created_at.desc())
    ).all()
    runs = session.exec(
        select(ExperimentRun)
        .where(ExperimentRun.workspace_id == workspace_id)
        .order_by(ExperimentRun.created_at.desc())
    ).all()
    memories = session.exec(
        select(ExperimentMemory)
        .where(ExperimentMemory.workspace_id == workspace_id)
        .order_by(ExperimentMemory.created_at.desc())
    ).all()
    return {
        "experiments": [e.model_dump(mode="json") for e in exps],
        "runs": [r.model_dump(mode="json") for r in runs],
        "memory": [m.model_dump(mode="json") for m in memories],
    }


@router.post("/workspaces/{workspace_id}/experiments/run")
def run_experiment_endpoint(
    workspace_id: str,
    body: RunExperimentRequest,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    if session.get(Workspace, workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found")
    cfg = {
        "architecture": body.architecture,
        "epochs": body.epochs,
        "learning_rate": body.learning_rate,
        "image_size": body.image_size,
        "max_samples": body.max_samples,
    }
    res = start_experiment_with_debug(session, workspace_id, body.name, cfg)
    session.commit()
    return res


@router.post("/workspaces/{workspace_id}/experiments/{experiment_id}/what-if")
def what_if_experiment_endpoint(
    workspace_id: str,
    experiment_id: str,
    body: WhatIfRequest,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    parent = session.get(Experiment, experiment_id)
    if parent is None or parent.workspace_id != workspace_id:
        raise HTTPException(status_code=404, detail="Parent experiment not found")

    cfg = {**parent.config}
    if body.architecture is not None:
        cfg["architecture"] = body.architecture
    if body.epochs is not None:
        cfg["epochs"] = body.epochs
    if body.learning_rate is not None:
        cfg["learning_rate"] = body.learning_rate

    name = body.name or f"What-If: {cfg.get('architecture', 'depthwise_cnn_v2')}"
    res = start_experiment_with_debug(
        session,
        workspace_id,
        name=name,
        config=cfg,
        parent_experiment_id=parent.id,
    )
    session.commit()
    return res


@router.get("/experiments/runs/{exp_run_id}/logs")
def get_experiment_logs(exp_run_id: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    run = session.get(ExperimentRun, exp_run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="ExperimentRun not found")
    from pathlib import Path

    text = ""
    if run.logs_path and Path(run.logs_path).exists():
        text = Path(run.logs_path).read_text(encoding="utf-8")
    return {"id": run.id, "status": run.status, "logs": text}

