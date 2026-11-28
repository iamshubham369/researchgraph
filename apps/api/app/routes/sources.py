from __future__ import annotations

from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel
from sqlmodel import Session, select

from app.config import REPO_ROOT
from app.db.session import get_session
from app.graph.pipeline import process_source_into_graph
from app.models.schema import Chunk, Source, Workspace

router = APIRouter(tags=["sources"])


class AddSourceRequest(BaseModel):
    source_type: str = "pdf"  # pdf | url | arxiv | demo
    url: Optional[str] = None
    arxiv_id: Optional[str] = None
    demo_file: Optional[str] = None
    title: Optional[str] = None


@router.get("/workspaces/{workspace_id}/sources")
def list_sources(workspace_id: str, session: Session = Depends(get_session)) -> list[Source]:
    return list(
        session.exec(
            select(Source).where(Source.workspace_id == workspace_id).order_by(Source.created_at.desc())
        ).all()
    )


@router.get("/sources/{source_id}/chunks")
def list_source_chunks(
    source_id: str,
    page: Optional[int] = None,
    session: Session = Depends(get_session),
) -> list[Chunk]:
    stmt = select(Chunk).where(Chunk.source_id == source_id)
    if page is not None:
        stmt = stmt.where(Chunk.page == page)
    return list(session.exec(stmt.order_by(Chunk.page, Chunk.char_start)).all())


@router.post("/workspaces/{workspace_id}/sources")
async def add_source(
    workspace_id: str,
    request: Request,
    file: Optional[UploadFile] = File(default=None),
    source_type: Optional[str] = Form(default=None),
    title: Optional[str] = Form(default=None),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    if session.get(Workspace, workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found")

    file_path: Path | None = None
    url: str | None = None
    arxiv_id: str | None = None
    resolved_type = source_type or "pdf"
    resolved_title = title

    if file is not None:
        dest_dir = REPO_ROOT / "data" / "sources" / workspace_id
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest_path = dest_dir / (file.filename or "uploaded.pdf")
        dest_path.write_bytes(await file.read())
        file_path = dest_path
    else:
        content_type = request.headers.get("content-type", "")
        if "application/json" in content_type:
            raw_json = await request.json()
            body = AddSourceRequest.model_validate(raw_json)
            resolved_type = body.source_type
            resolved_title = body.title
            url = body.url
            arxiv_id = body.arxiv_id
            if body.demo_file:
                candidate = (REPO_ROOT / "fixtures" / "demo" / body.demo_file).resolve()
                if not candidate.exists():
                    raise HTTPException(status_code=404, detail=f"Demo fixture not found: {body.demo_file}")
                file_path = candidate
                resolved_type = "pdf"
        else:
            raise HTTPException(status_code=400, detail="Provide multipart file or JSON payload")

    result = process_source_into_graph(
        session=session,
        workspace_id=workspace_id,
        source_type=resolved_type,
        file_path=file_path,
        url=url,
        arxiv_id=arxiv_id,
        title_override=resolved_title,
        actor="user",
    )
    session.commit()
    return result

