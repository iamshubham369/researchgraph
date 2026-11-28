from __future__ import annotations

import logging
from typing import Literal

from pydantic import BaseModel, Field
from rapidfuzz import fuzz

from app.llm.client import LLMClient
from app.models.schema import Chunk

logger = logging.getLogger(__name__)


class EvidenceSpan(BaseModel):
    chunk_id: str
    page: int
    quote: str


class ExtractedEntity(BaseModel):
    name: str
    type: Literal[
        "concept",
        "method",
        "dataset",
        "code",
        "finding",
        "limitation",
        "question",
    ]
    aliases: list[str] = Field(default_factory=list)
    description: str
    evidence: list[EvidenceSpan] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)


class ExtractedRelation(BaseModel):
    source_name: str
    source_type: str
    relation: Literal[
        "discusses",
        "uses",
        "references",
        "implements",
        "evaluated_on",
        "produces",
        "supports",
        "contradicts",
        "motivates",
        "extends",
        "has_limitation",
    ]
    target_name: str
    target_type: str
    evidence: list[EvidenceSpan] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)


class ExtractionBatch(BaseModel):
    entities: list[ExtractedEntity] = Field(default_factory=list)
    relations: list[ExtractedRelation] = Field(default_factory=list)


EXTRACTION_SYSTEM_PROMPT = (
    "You are an academic evidence extraction agent. Extract entities (concept, method, dataset, "
    "code, finding, limitation, question) and explicit relationships strictly from the supplied "
    "text chunks. Rules: use ONLY the supplied text; if unsupported, omit; never invent citations; "
    "every entity and relation MUST include at least one verbatim quote copied directly from the "
    "referenced chunk_id and page."
)


def validate_quote_in_chunk(quote: str, chunk_text: str, threshold: int = 90) -> tuple[bool, float]:
    q = " ".join(quote.split()).lower()
    c = " ".join(chunk_text.split()).lower()
    if len(q) < 4 or not c:
        return False, 0.0
    score = float(fuzz.partial_ratio(q, c))
    return score >= threshold, score


def validate_evidence_list(
    source_id: str,
    evidence: list[EvidenceSpan],
    chunk_map: dict[str, Chunk],
    item_label: str,
) -> list[dict]:
    valid: list[dict] = []
    # Also allow matching by canonical suffix like "p1_c0"
    suffix_map: dict[str, Chunk] = {}
    for cid, ch in chunk_map.items():
        if "_" in cid:
            parts = cid.split("_")
            if len(parts) >= 3:
                suffix_map["_".join(parts[-2:])] = ch

    for ev in evidence:
        ch = chunk_map.get(ev.chunk_id) or suffix_map.get(ev.chunk_id)
        if ch is None:
            logger.warning("Dropping evidence with unknown chunk_id=%s for %s", ev.chunk_id, item_label)
            continue
        ok, score = validate_quote_in_chunk(ev.quote, ch.text, threshold=90)
        if not ok:
            logger.warning(
                "Dropping ungrounded quote (partial_ratio=%.1f < 90) for %s: %r",
                score,
                item_label,
                ev.quote[:80],
            )
            continue
        valid.append(
            {
                "source_id": source_id,
                "chunk_id": ch.chunk_id,
                "page": ch.page,
                "quote": ev.quote,
            }
        )
    return valid


def group_chunks_by_section(chunks: list[Chunk], max_per_group: int = 3) -> list[tuple[str, list[Chunk]]]:
    groups: list[tuple[str, list[Chunk]]] = []
    current_sec: str | None = None
    buf: list[Chunk] = []

    for ch in chunks:
        if current_sec is None:
            current_sec = ch.section
        if ch.section != current_sec or len(buf) >= max_per_group:
            if buf:
                groups.append((current_sec, buf))
            current_sec = ch.section
            buf = [ch]
        else:
            buf.append(ch)
    if buf and current_sec is not None:
        groups.append((current_sec, buf))
    return groups


def extract_from_chunks(
    source_id: str,
    paper_title: str,
    chunks: list[Chunk],
    llm: LLMClient | None = None,
) -> tuple[list[dict], list[dict], dict[str, int]]:
    """Run structured extraction per section group and enforce Hard Rule 2 quote grounding."""
    client = llm or LLMClient()
    chunk_map = {c.chunk_id: c for c in chunks}
    groups = group_chunks_by_section(chunks)

    valid_entities: list[dict] = []
    valid_relations: list[dict] = []
    stats = {"raw_entities": 0, "valid_entities": 0, "dropped_entities": 0, "raw_relations": 0, "valid_relations": 0, "dropped_relations": 0}

    for section_name, sec_chunks in groups:
        formatted_chunks = "\n\n".join(
            f"[chunk_id={'_'.join(c.chunk_id.split('_')[-2:])} page={c.page} section={c.section}]\n{c.text}"
            for c in sec_chunks
        )
        user_prompt = (
            f"Paper title: {paper_title}\n"
            f"Section group: {section_name}\n\n"
            f"Supplied chunks:\n{formatted_chunks}"
        )
        batch = client.generate_structured(
            ExtractionBatch,
            EXTRACTION_SYSTEM_PROMPT,
            user_prompt,
        )

        for ent in batch.entities:
            stats["raw_entities"] += 1
            ev_list = validate_evidence_list(source_id, ent.evidence, chunk_map, f"entity:{ent.name}")
            if not ev_list:
                stats["dropped_entities"] += 1
                logger.warning("Dropped entity %r (%s) due to 0 valid evidence spans", ent.name, ent.type)
                continue
            stats["valid_entities"] += 1
            valid_entities.append(
                {
                    "name": ent.name,
                    "type": ent.type,
                    "aliases": ent.aliases,
                    "description": ent.description,
                    "evidence": ev_list,
                    "confidence": ent.confidence,
                }
            )

        for rel in batch.relations:
            stats["raw_relations"] += 1
            ev_list = validate_evidence_list(
                source_id,
                rel.evidence,
                chunk_map,
                f"relation:{rel.source_name}-[{rel.relation}]->{rel.target_name}",
            )
            if not ev_list:
                stats["dropped_relations"] += 1
                logger.warning(
                    "Dropped relation %s -[%s]-> %s due to 0 valid evidence spans",
                    rel.source_name,
                    rel.relation,
                    rel.target_name,
                )
                continue
            stats["valid_relations"] += 1
            valid_relations.append(
                {
                    "source_name": rel.source_name,
                    "source_type": rel.source_type,
                    "relation": rel.relation,
                    "target_name": rel.target_name,
                    "target_type": rel.target_type,
                    "evidence": ev_list,
                    "confidence": rel.confidence,
                }
            )

    return valid_entities, valid_relations, stats
