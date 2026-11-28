from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_experiment_failure_approval_fix_and_memory_reuse() -> None:
    with TestClient(app) as client:
        ws_res = client.post(
            "/workspaces",
            json={
                "title": "M5 Experiment Test",
                "research_question": "Can lightweight CNNs improve crop disease detection?",
            },
        )
        assert ws_res.status_code == 200
        ws_id = ws_res.json()["id"]

        # 1. First run in bare isolated uv venv fails with MISSING_DEP:yaml -> awaits fix approval
        r1 = client.post(
            f"/workspaces/{ws_id}/experiments/run",
            json={"name": "MobileNet Tiny Baseline", "architecture": "mobilenet_tiny", "epochs": 4},
        )
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["status"] == "awaiting_fix_approval"
        assert d1["experiment_run"]["error_signature"] == "MISSING_DEP:yaml"
        assert d1["reused_memory_id"] is None
        exp1_id = d1["experiment"]["id"]
        apr1_id = d1["approval"]["id"]

        # 2. Approve fix -> installs deps into isolated venv, runs experiment, stores fix in experiment_memory
        dec1 = client.post(
            f"/approvals/{apr1_id}/decide",
            json={"decision": "approved", "note": "Install deps in isolated venv"},
        )
        assert dec1.status_code == 200
        exp_out1 = dec1.json()["experiment"]
        assert exp_out1["status"] == "completed"
        metrics1 = exp_out1["experiment_run"]["metrics"]
        assert 0.0 <= metrics1["accuracy"] <= 1.0
        assert metrics1["backend"] in {"pytorch_cnn", "sklearn_fallback"}

        # Check graph now contains Experiment, Result (reproduced), Error Note, Fix Note
        graph = client.get(f"/workspaces/{ws_id}/graph").json()
        node_types = {n["type"] for n in graph["nodes"]}
        assert "experiment" in node_types
        assert "result" in node_types
        assert "note" in node_types
        result_nodes = [n for n in graph["nodes"] if n["type"] == "result"]
        assert all(n["trust_level"] == "reproduced" for n in result_nodes)

        # 3. Second run (What-If) hits MISSING_DEP:yaml -> MUST reuse stored fix from experiment_memory!
        r2 = client.post(
            f"/workspaces/{ws_id}/experiments/{exp1_id}/what-if",
            json={"architecture": "depthwise_cnn_v2", "epochs": 6, "learning_rate": 0.002},
        )
        assert r2.status_code == 200
        d2 = r2.json()
        assert d2["status"] == "awaiting_fix_approval"
        assert d2["reused_memory_id"] is not None

        dec2 = client.post(
            f"/approvals/{d2['approval']['id']}/decide",
            json={"decision": "approved"},
        )
        assert dec2.status_code == 200
        assert dec2.json()["experiment"]["status"] == "completed"

        # Verify experiment_memory recorded reuse
        exps_state = client.get(f"/workspaces/{ws_id}/experiments").json()
        assert len(exps_state["experiments"]) == 2
        assert any(m["reused_count"] >= 1 for m in exps_state["memory"])

