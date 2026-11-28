from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_workspace_sources_graph_and_undo_api() -> None:
    with TestClient(app) as client:
        ws_res = client.post(
            "/workspaces",
            json={
                "title": "API M3 Workspace",
                "research_question": "Can lightweight CNNs improve crop disease detection?",
            },
        )
        assert ws_res.status_code == 200
        ws_id = ws_res.json()["id"]

        # Add demo paper via JSON demo_file
        src_res = client.post(
            f"/workspaces/{ws_id}/sources",
            json={"source_type": "pdf", "demo_file": "crop_disease_lightweight_cnn.pdf"},
        )
        assert src_res.status_code == 200
        assert src_res.json()["nodes_processed"] >= 8

        # Fetch full graph
        g_res = client.get(f"/workspaces/{ws_id}/graph")
        assert g_res.status_code == 200
        g_data = g_res.json()
        assert len(g_data["nodes"]) >= 10
        assert len(g_data["edges"]) >= 7
        assert len(g_data["clusters"]) >= 1

        # Filter by type
        methods_res = client.get(f"/workspaces/{ws_id}/graph", params={"types": "method"})
        assert all(n["type"] == "method" for n in methods_res.json()["nodes"])

        # Accept an edge
        edge_id = g_data["edges"][0]["id"]
        st_res = client.patch(f"/edges/{edge_id}/status", json={"status": "accepted"})
        assert st_res.status_code == 200
        assert st_res.json()["status"] == "accepted"

        # Undo edge status
        undo_res = client.post(f"/workspaces/{ws_id}/graph/undo")
        assert undo_res.status_code == 200
        assert undo_res.json()["undone"] is True

        g_after = client.get(f"/workspaces/{ws_id}/graph").json()
        reverted_edge = next(e for e in g_after["edges"] if e["id"] == edge_id)
        assert reverted_edge["status"] == "suggested"

