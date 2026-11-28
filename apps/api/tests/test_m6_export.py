from __future__ import annotations

import json

from fastapi.testclient import TestClient

from app.main import app


def test_export_markdown_pdf_and_json_reimport() -> None:
    with TestClient(app) as client:
        ws_res = client.post(
            "/workspaces",
            json={
                "title": "M6 Export Study",
                "research_question": "Can lightweight CNNs improve crop disease detection?",
            },
        )
        assert ws_res.status_code == 200
        ws_id = ws_res.json()["id"]

        # Populate graph + artifacts
        src_res = client.post(
            f"/workspaces/{ws_id}/sources",
            json={"source_type": "pdf", "demo_file": "crop_disease_lightweight_cnn.pdf"},
        )
        assert src_res.status_code == 200

        # Generate gap map & methodology breakdown artifacts too
        gap_res = client.post(f"/workspaces/{ws_id}/chat", json={"message": "Find research gaps"})
        assert gap_res.json()["artifact"]["type"] == "research_gap_map"
        meth_res = client.post(f"/workspaces/{ws_id}/chat", json={"message": "Explain the methodology"})
        assert meth_res.json()["artifact"]["type"] == "methodology_breakdown"

        # 1. Markdown export
        md_exp = client.post(f"/workspaces/{ws_id}/export", params={"format": "markdown"})
        assert md_exp.status_code == 200
        md_dl = client.get(md_exp.json()["download_url"])
        assert md_dl.status_code == 200
        assert "# M6 Export Study" in md_dl.text
        assert "<svg" in md_dl.text

        # 2. PDF export
        pdf_exp = client.post(f"/workspaces/{ws_id}/export", params={"format": "pdf"})
        assert pdf_exp.status_code == 200
        pdf_dl = client.get(pdf_exp.json()["download_url"])
        assert pdf_dl.status_code == 200
        assert pdf_dl.content.startswith(b"%PDF")

        # 3. project.json export & re-import -> identical graph
        json_exp = client.post(f"/workspaces/{ws_id}/export", params={"format": "json"})
        assert json_exp.status_code == 200
        bundle = json.loads(client.get(json_exp.json()["download_url"]).text)

        orig_graph = client.get(f"/workspaces/{ws_id}/graph").json()
        imp_res = client.post("/workspaces/import", json=bundle)
        assert imp_res.status_code == 200
        new_ws_id = imp_res.json()["id"]
        assert new_ws_id != ws_id

        imp_graph = client.get(f"/workspaces/{new_ws_id}/graph").json()
        orig_nodes = {(n["type"], n["canonical_name"], n["trust_level"]) for n in orig_graph["nodes"]}
        imp_nodes = {(n["type"], n["canonical_name"], n["trust_level"]) for n in imp_graph["nodes"]}
        assert orig_nodes == imp_nodes

        orig_by_id = {n["id"]: (n["type"], n["canonical_name"]) for n in orig_graph["nodes"]}
        imp_by_id = {n["id"]: (n["type"], n["canonical_name"]) for n in imp_graph["nodes"]}
        orig_edges = {
            (orig_by_id[e["source_id"]], e["type"], orig_by_id[e["target_id"]], e["status"], e["origin"])
            for e in orig_graph["edges"]
        }
        imp_edges = {
            (imp_by_id[e["source_id"]], e["type"], imp_by_id[e["target_id"]], e["status"], e["origin"])
            for e in imp_graph["edges"]
        }
        assert orig_edges == imp_edges

        # Timeline check
        tl = client.get(f"/workspaces/{ws_id}/timeline")
        assert tl.status_code == 200
        assert len(tl.json()) >= 5

