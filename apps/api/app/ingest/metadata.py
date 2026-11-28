from __future__ import annotations

import logging
import re
import xml.etree.ElementTree as ET
from typing import Any

import httpx
from sqlmodel import Session, select

from app.config import settings
from app.graph.events import apply_mutation
from app.ingest.pipeline import PageText
from app.models.schema import EdgeOrigin, EdgeStatus, GraphOp, Node, NodeType, Source, TrustLevel

logger = logging.getLogger(__name__)

DOI_RE = re.compile(r"\b(10\.\d{4,9}/[-._;()/:A-Za-z0-9]+)\b")
YEAR_RE = re.compile(r"\b(19\d{2}|20[0-2]\d)\b")


def extract_page1_metadata(pages: list[PageText], fallback_title: str) -> dict[str, Any]:
    if not pages:
        return {"title": fallback_title, "authors": [], "year": None, "doi": None, "abstract": ""}

    p1 = pages[0].text
    lines = [ln.strip() for ln in p1.splitlines() if ln.strip()]
    title = lines[0] if lines else fallback_title
    if len(title) < 8 and len(lines) > 1:
        title = lines[1]

    authors: list[str] = []
    if len(lines) > 1 and not lines[1].lower().startswith("abstract"):
        candidate = lines[1]
        if len(candidate) < 160 and "university" not in candidate.lower():
            authors = [a.strip() for a in re.split(r",| and ", candidate) if a.strip()][:8]

    doi_match = DOI_RE.search(p1)
    year_match = YEAR_RE.search(p1)
    abstract = ""
    abs_match = re.search(
        r"abstract[:\s]*\n?(.*?)(?:\n(?:1\.?\s+introduction|introduction|keywords|index terms))",
        p1,
        re.IGNORECASE | re.DOTALL,
    )
    if abs_match:
        abstract = " ".join(abs_match.group(1).split())[:1500]
    else:
        abstract = " ".join(lines[2:8])[:800]

    return {
        "title": title,
        "authors": authors,
        "year": int(year_match.group(1)) if year_match else None,
        "doi": doi_match.group(1).rstrip(".,)") if doi_match else None,
        "abstract": abstract,
    }


def _enrich_openalex(title: str, doi: str | None) -> dict[str, Any] | None:
    try:
        if doi:
            url = f"https://api.openalex.org/works/https://doi.org/{doi}"
            resp = httpx.get(url, timeout=8.0)
            if resp.status_code == 200:
                return resp.json()
        resp = httpx.get(
            "https://api.openalex.org/works",
            params={"search": title, "per-page": 1},
            timeout=8.0,
        )
        if resp.status_code == 200:
            results = resp.json().get("results") or []
            if results:
                return results[0]
    except Exception as exc:
        logger.debug("OpenAlex lookup skipped/failed: %s", exc)
    return None


def _enrich_semantic_scholar(title: str, doi: str | None) -> dict[str, Any] | None:
    try:
        fields = "title,authors,year,abstract,externalIds"
        if doi:
            resp = httpx.get(
                f"https://api.semanticscholar.org/graph/v1/paper/DOI:{doi}",
                params={"fields": fields},
                timeout=8.0,
            )
            if resp.status_code == 200:
                return resp.json()
        resp = httpx.get(
            "https://api.semanticscholar.org/graph/v1/paper/search",
            params={"query": title, "limit": 1, "fields": fields},
            timeout=8.0,
        )
        if resp.status_code == 200:
            data = resp.json().get("data") or []
            if data:
                return data[0]
    except Exception as exc:
        logger.debug("Semantic Scholar lookup skipped/failed: %s", exc)
    return None


def _enrich_arxiv(title: str, arxiv_id: str | None) -> dict[str, Any] | None:
    try:
        params = (
            {"id_list": arxiv_id}
            if arxiv_id
            else {"search_query": f'ti:"{title}"', "max_results": 1}
        )
        resp = httpx.get("https://export.arxiv.org/api/query", params=params, timeout=8.0)
        if resp.status_code != 200:
            return None
        root = ET.fromstring(resp.text)
        ns = {"atom": "http://www.w3.org/2005/Atom"}
        entry = root.find("atom:entry", ns)
        if entry is None:
            return None
        t = (entry.findtext("atom:title", "", ns) or "").strip()
        summary = (entry.findtext("atom:summary", "", ns) or "").strip()
        authors = [
            (a.findtext("atom:name", "", ns) or "").strip()
            for a in entry.findall("atom:author", ns)
        ]
        published = entry.findtext("atom:published", "", ns) or ""
        year = int(published[:4]) if len(published) >= 4 and published[:4].isdigit() else None
        return {"title": " ".join(t.split()), "abstract": " ".join(summary.split()), "authors": authors, "year": year}
    except Exception as exc:
        logger.debug("arXiv lookup skipped/failed: %s", exc)
    return None


def enrich_and_create_paper_node(
    session: Session,
    workspace_id: str,
    source: Source,
    pages: list[PageText],
    actor: str = "user",
    run_id: str | None = None,
    allow_remote_enrichment: bool | None = None,
) -> dict[str, Any]:
    """Extract metadata from page 1, enrich via OpenAlex -> Semantic Scholar -> arXiv, create Paper node."""
    local_meta = extract_page1_metadata(pages, source.title)
    title = local_meta["title"] or source.title
    authors = local_meta["authors"]
    year = local_meta["year"]
    doi = local_meta["doi"]
    abstract = local_meta["abstract"]
    referenced_works: list[str] = []

    do_remote = (not settings.demo_mode) if allow_remote_enrichment is None else allow_remote_enrichment
    if do_remote:
        oa = _enrich_openalex(title, doi)
        if oa:
            title = oa.get("title") or title
            year = oa.get("publication_year") or year
            doi = (oa.get("doi") or "").replace("https://doi.org/", "") or doi
            if not authors:
                authors = [
                    a.get("author", {}).get("display_name", "")
                    for a in (oa.get("authorships") or [])
                    if a.get("author", {}).get("display_name")
                ]
            referenced_works = list(oa.get("referenced_works") or [])[:15]

        s2 = _enrich_semantic_scholar(title, doi)
        if s2:
            if not abstract and s2.get("abstract"):
                abstract = s2["abstract"]
            if not authors and s2.get("authors"):
                authors = [a.get("name", "") for a in s2["authors"] if a.get("name")]
            year = year or s2.get("year")

        arx = _enrich_arxiv(title, source.arxiv_id)
        if arx:
            if not abstract and arx.get("abstract"):
                abstract = arx["abstract"]
            if not authors and arx.get("authors"):
                authors = arx["authors"]
            year = year or arx.get("year")

    source.title = title
    source.authors = authors
    source.year = year
    source.doi = doi
    source.abstract = abstract
    source.metadata_json = {
        **(source.metadata_json or {}),
        "referenced_works": referenced_works,
    }
    session.add(source)
    session.flush()

    paper_node, _ = apply_mutation(
        session,
        workspace_id,
        GraphOp.add_node.value,
        {
            "type": NodeType.paper.value,
            "canonical_name": title.lower(),
            "title": title,
            "summary": abstract[:500] if abstract else f"Source paper ({year or 'n.d.'})",
            "trust_level": TrustLevel.user_confirmed.value if actor == "user" else TrustLevel.ai_hypothesis.value,
            "source_refs": [source.id],
            "evidence": [
                {
                    "source_id": source.id,
                    "chunk_id": f"{source.id}_p1_c0",
                    "page": 1,
                    "quote": title,
                }
            ],
            "created_by": actor,
        },
        actor=actor,
        run_id=run_id,
    )

    # Create deterministic OpenAlex "references" edges (origin=system) to any matching Paper nodes already in workspace
    if referenced_works:
        other_papers = session.exec(
            select(Node).where(
                Node.workspace_id == workspace_id,
                Node.type == NodeType.paper.value,
                Node.id != paper_node["id"],
                Node.deleted_at == None,  # noqa: E711
            )
        ).all()
        for other in other_papers:
            for ref_url in referenced_works:
                if ref_url.lower() in (other.summary or "").lower() or other.canonical_name in ref_url.lower():
                    apply_mutation(
                        session,
                        workspace_id,
                        GraphOp.add_edge.value,
                        {
                            "source_id": paper_node["id"],
                            "target_id": other.id,
                            "type": "references",
                            "origin": EdgeOrigin.system.value,
                            "confidence": 1.0,
                            "status": EdgeStatus.accepted.value,
                            "evidence": [],
                        },
                        actor="openalex_system",
                        run_id=run_id,
                    )

    return paper_node

