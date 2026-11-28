from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_orchestrator_compare_and_approval_interrupt() -> None:
    with TestClient(app) as client:
        ws_res = client.post(
            "/workspaces",
            json={
                "title": "M4 Orchestrator Test",
                "research_question": "Can lightweight CNNs improve crop disease detection?",
            },
        )
        assert ws_res.status_code == 200
        ws_id = ws_res.json()["id"]

        # 1. Ask to compare papers -> automatic comparison_table artifact
        cmp_res = client.post(
            f"/workspaces/{ws_id}/chat",
            json={"message": "Compare these papers on crop disease detection"},
        )
        assert cmp_res.status_code == 200
        cmp_data = cmp_res.json()
        assert cmp_data["status"] == "completed"
        assert cmp_data["artifact"]["type"] == "comparison_table"
        assert len(cmp_data["artifact"]["data"]["rows"]) >= 2

        events_res = client.get(f"/workspaces/{ws_id}/agent-events")
        assert events_res.status_code == 200
        assert len(events_res.json()) >= 4

        # 2. Ask to reproduce experiment -> pauses at approval interrupt
        exp_res = client.post(
            f"/workspaces/{ws_id}/chat",
            json={"message": "Reproduce the lightweight CNN experiment from this paper"},
        )
        assert exp_res.status_code == 200
        exp_data = exp_res.json()
        assert exp_data["status"] == "awaiting_approval"

        aprs = client.get(f"/workspaces/{ws_id}/approvals").json()
        pending = [a for a in aprs if a["status"] == "pending"]
        assert len(pending) == 1

        # 3. Approve -> resumes LangGraph checkpointed thread and completes
        dec_res = client.post(
            f"/approvals/{pending[0]['id']}/decide",
            json={"decision": "approved", "note": "Proceed on CPU"},
        )
        assert dec_res.status_code == 200
        assert dec_res.json()["approval"]["status"] == "approved"
        assert dec_res.json()["run"]["status"] == "completed"

