from __future__ import annotations

import logging

from sqlmodel import Session, select

from app.db.session import init_db, make_engine
from app.extract.extractor import EvidenceSpan, ExtractionBatch, ExtractedEntity, validate_evidence_list
from app.graph.clustering import cluster_workspace_graph
from app.graph.relationships import create_validated_edge, is_valid_ontology_edge
from app.ingest.pipeline import chunk_pages, extract_pdf_pages, ingest_source
from app.models.schema import Chunk, Edge, EntityAlias, Node, Workspace
from app.resolve.resolver import normalize_entity_name, resolve_and_upsert_entity
from app.config import REPO_ROOT


def _setup(tmp_path):
    eng = make_engine(f"sqlite:///{(tmp_path / 'm2_unit.db').as_posix()}")
    init_db(eng)
    return eng


def test_ingest_and_dedup(tmp_path) -> None:
    eng = _setup(tmp_path)
    pdf_path = REPO_ROOT / "fixtures" / "demo" / "crop_disease_lightweight_cnn.pdf"
    with Session(eng) as session:
        ws = Workspace(title="Ingest Unit")
        session.add(ws)
        session.flush()

        s1, chunks1, pages1, dup1 = ingest_source(session, ws.id, source_type="pdf", file_path=pdf_path)
        assert not dup1
        assert len(pages1) == 3
        assert len(chunks1) >= 3
        assert all(c.page >= 1 and c.char_end > c.char_start for c in chunks1)

        s2, chunks2, _pages2, dup2 = ingest_source(session, ws.id, source_type="pdf", file_path=pdf_path)
        assert dup2
        assert s2.id == s1.id
        assert len(chunks2) == len(chunks1)


def test_hard_rule_2_quote_validation_drops_ungrounded(caplog) -> None:
    ch = Chunk(
        chunk_id="src1_p1_c0",
        source_id="src1",
        workspace_id="ws1",
        page=1,
        char_start=0,
        char_end=80,
        section="Abstract",
        text="MobileNetV2 achieves 94.2% classification accuracy with 1.8M parameters on PlantVillage.",
    )
    chunk_map = {ch.chunk_id: ch}

    valid = validate_evidence_list(
        "src1",
        [EvidenceSpan(chunk_id="src1_p1_c0", page=1, quote="MobileNetV2 achieves 94.2% classification accuracy")],
        chunk_map,
        "valid_item",
    )
    assert len(valid) == 1

    with caplog.at_level(logging.WARNING):
        invalid = validate_evidence_list(
            "src1",
            [EvidenceSpan(chunk_id="src1_p1_c0", page=1, quote="ResNet-152 achieves 99.9% on ImageNet-22K")],
            chunk_map,
            "hallucinated_item",
        )
    assert invalid == []
    assert any("Dropping ungrounded quote" in rec.message for rec in caplog.records)


def test_entity_resolution_normalization_and_alias_merge(tmp_path) -> None:
    eng = _setup(tmp_path)
    with Session(eng) as session:
        ws = Workspace(title="Resolve Unit")
        session.add(ws)
        session.flush()

        assert normalize_entity_name("DSC") == "depthwise separable convolution"
        n1, out1 = resolve_and_upsert_entity(
            session,
            ws.id,
            "src1",
            {
                "name": "Depthwise Separable Convolution",
                "type": "method",
                "aliases": ["DSC"],
                "description": "Factorized convolution for lightweight mobile CNNs",
                "evidence": [{"source_id": "src1", "chunk_id": "c1", "page": 1, "quote": "Depthwise Separable Convolution"}],
            },
        )
        assert out1 == "new_node"
        assert n1["trust_level"] == "ai_hypothesis"

        n2, out2 = resolve_and_upsert_entity(
            session,
            ws.id,
            "src2",
            {
                "name": "DSC",
                "type": "method",
                "aliases": [],
                "description": "Factorized convolution for lightweight mobile CNNs",
                "evidence": [{"source_id": "src2", "chunk_id": "c2", "page": 2, "quote": "DSC blocks"}],
            },
        )
        assert n2["id"] == n1["id"]
        assert out2 in {"idempotent_upsert", "alias_merged"}


def test_ontology_validation_rejects_invalid_edges(tmp_path) -> None:
    eng = _setup(tmp_path)
    with Session(eng) as session:
        ws = Workspace(title="Ontology Unit")
        session.add(ws)
        session.flush()

        assert is_valid_ontology_edge("discusses", "paper", "method")
        assert not is_valid_ontology_edge("produces", "concept", "paper")

        n_concept = Node(id="n_c", workspace_id=ws.id, type="concept", canonical_name="c", title="C")
        n_paper = Node(id="n_p", workspace_id=ws.id, type="paper", canonical_name="p", title="P")
        session.add(n_concept)
        session.add(n_paper)
        session.flush()

        rejected = create_validated_edge(
            session,
            ws.id,
            n_concept,
            n_paper,
            "produces",
            evidence=[{"source_id": "s1", "chunk_id": "c1", "page": 1, "quote": "C produces P"}],
        )
        assert rejected is None

        accepted = create_validated_edge(
            session,
            ws.id,
            n_paper,
            n_concept,
            "discusses",
            evidence=[{"source_id": "s1", "chunk_id": "c1", "page": 1, "quote": "P discusses C"}],
        )
        assert accepted is not None
        assert accepted["status"] == "suggested"


def test_clustering_assigns_cluster_ids(tmp_path) -> None:
    eng = _setup(tmp_path)
    with Session(eng) as session:
        ws = Workspace(title="Cluster Unit")
        session.add(ws)
        session.flush()

        p = Node(id="p1", workspace_id=ws.id, type="paper", canonical_name="p1", title="Crop CNN Paper")
        m = Node(id="m1", workspace_id=ws.id, type="method", canonical_name="m1", title="MobileNetV2")
        d = Node(id="d1", workspace_id=ws.id, type="dataset", canonical_name="d1", title="PlantVillage")
        session.add_all([p, m, d])
        session.flush()
        session.add(Edge(id="e1", workspace_id=ws.id, source_id="p1", target_id="m1", type="discusses"))
        session.add(Edge(id="e2", workspace_id=ws.id, source_id="p1", target_id="d1", type="uses"))
        session.flush()

        clusters = cluster_workspace_graph(session, ws.id)
        assert len(clusters) >= 1
        assert all(len(c.label.split()) <= 4 for c in clusters)
        assert session.get(Node, "p1").cluster_id is not None


def test_openrouter_provider_structured_call(tmp_path, monkeypatch) -> None:
    from pydantic import BaseModel
    from app.config import settings
    from app.llm.client import LLMClient

    class MiniOut(BaseModel):
        label: str

    captured = {}

    class DummyResp:
        status_code = 200

        def raise_for_status(self) -> None:
            return None

        def json(self):
            return {"choices": [{"message": {"content": '{"label": "Crop CNN"}'}}]}

    def fake_post(url, headers=None, json=None, timeout=None):
        captured["url"] = url
        captured["headers"] = headers
        captured["json"] = json
        return DummyResp()

    monkeypatch.setattr(settings, "openrouter_api_key", "sk-or-test")
    monkeypatch.setattr("app.llm.client.httpx.post", fake_post)

    client = LLMClient(
        provider="openrouter",
        model="openai/gpt-4o-mini",
        cache_dir=tmp_path,
        demo_mode=False,
    )
    out = client.generate_structured(MiniOut, "Return JSON.", "Topic: Crop CNN")
    assert out.label == "Crop CNN"
    assert captured["url"] == "https://openrouter.ai/api/v1/chat/completions"
    assert captured["headers"]["Authorization"] == "Bearer sk-or-test"


