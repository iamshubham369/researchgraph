from __future__ import annotations

import asyncio
import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any


class WorkspaceEventBus:
    """Thread-safe workspace-scoped pub/sub bus for SSE streaming."""

    def __init__(self) -> None:
        self._subscribers: dict[str, set[tuple[asyncio.AbstractEventLoop, asyncio.Queue[dict[str, Any]]]]] = (
            defaultdict(set)
        )
        self._history: dict[str, list[dict[str, Any]]] = defaultdict(list)

    def subscribe(self, workspace_id: str) -> asyncio.Queue[dict[str, Any]]:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        self._subscribers[workspace_id].add((loop, queue))
        return queue

    def unsubscribe(self, workspace_id: str, queue: asyncio.Queue[dict[str, Any]]) -> None:
        subs = self._subscribers.get(workspace_id)
        if not subs:
            return
        to_remove = [item for item in subs if item[1] is queue]
        for item in to_remove:
            subs.discard(item)

    def publish(self, workspace_id: str, event_type: str, data: dict[str, Any]) -> None:
        envelope = {
            "event": event_type,
            "workspace_id": workspace_id,
            "data": data,
            "ts": datetime.now(timezone.utc).isoformat(),
        }
        self._history[workspace_id].append(envelope)
        if len(self._history[workspace_id]) > 500:
            self._history[workspace_id] = self._history[workspace_id][-500:]

        for loop, queue in list(self._subscribers.get(workspace_id, set())):
            try:
                current_loop = asyncio.get_running_loop()
            except RuntimeError:
                current_loop = None

            if current_loop is loop:
                queue.put_nowait(envelope)
            else:
                loop.call_soon_threadsafe(queue.put_nowait, envelope)

    def recent(self, workspace_id: str) -> list[dict[str, Any]]:
        return list(self._history.get(workspace_id, []))


event_bus = WorkspaceEventBus()


def format_sse_data(payload: dict[str, Any]) -> str:
    return json.dumps(payload, default=str)

