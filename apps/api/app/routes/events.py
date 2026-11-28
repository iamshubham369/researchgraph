from __future__ import annotations

import asyncio
from fastapi import APIRouter, Request
from sse_starlette.sse import EventSourceResponse

from app.events.bus import event_bus, format_sse_data

router = APIRouter(tags=["events"])


@router.get("/workspaces/{workspace_id}/events")
async def stream_workspace_events(workspace_id: str, request: Request) -> EventSourceResponse:
    queue = event_bus.subscribe(workspace_id)

    async def event_generator():
        try:
            yield {"event": "connected", "data": format_sse_data({"workspace_id": workspace_id})}
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield {"event": msg["event"], "data": format_sse_data(msg)}
                except asyncio.TimeoutError:
                    yield {"event": "ping", "data": "{}"}
        finally:
            event_bus.unsubscribe(workspace_id, queue)

    return EventSourceResponse(event_generator())

