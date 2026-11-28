from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import pymupdf as fitz
import httpx
import trafilatura
from sqlmodel import Session, select

from app.ingest.embeddings import embedder
from app.models.schema import Chunk, Source


KNOWN_HEADING_RE = re.compile(
    r"^(abstract|introduction|related work|background|methodology|methods|"
    r"materials and methods|experimental setup|experiments|results|discussion|"
    r"limitations|conclusion|conclusions|references|\d+(\.\d+)*\s+[A-Z].*)$",
    re.IGNORECASE,
)


@dataclass
class PageText:
    page: int
    text: str
    headings: list[tuple[int, str]]  # (char_offset_in_page, section_name)


def _compute_content_hash(raw_bytes: bytes | str) -> str:
    data = raw_bytes.encode("utf-8") if isinstance(raw_bytes, str) else raw_bytes
    return hashlib.sha256(data).hexdigest()


def extract_pdf_pages(pdf_path: str | Path) -> tuple[list[PageText], dict]:
    doc = fitz.open(str(pdf_path))
    pages: list[PageText] = []
    font_sizes: list[float] = []

    # First pass: estimate median body font size
    for page in doc:
        blocks = page.get_text("dict").get("blocks", [])
        for blk in blocks:
            for line in blk.get("lines", []):
                for span in line.get("spans", []):
                    text = span.get("text", "").strip()
                    if text:
                        font_sizes.append(float(span.get("size", 10.0)))

    median_size = sorted(font_sizes)[len(font_sizes) // 2] if font_sizes else 10.5

    for idx, page in enumerate(doc, start=1):
        blocks = page.get_text("dict").get("blocks", [])
        lines_out: list[str] = []
        headings: list[tuple[int, str]] = []
        cursor = 0
        for blk in blocks:
            for line in blk.get("lines", []):
                spans = line.get("spans", [])
                line_text = "".join(s.get("text", "") for s in spans).strip()
                if not line_text:
                    continue
                max_span_size = max((float(s.get("size", median_size)) for s in spans), default=median_size)
                is_bold = any(bool(s.get("flags", 0) & 16) for s in spans)
                is_title_line = idx == 1 and cursor == 0 and not KNOWN_HEADING_RE.match(line_text)
                is_heading = (
                    not is_title_line
                    and len(line_text) <= 90
                    and (
                        max_span_size >= median_size * 1.15
                        or (is_bold and KNOWN_HEADING_RE.match(line_text))
                        or bool(KNOWN_HEADING_RE.match(line_text))
                    )
                )
                if is_heading:
                    headings.append((cursor, line_text))
                lines_out.append(line_text)
                cursor += len(line_text) + 1

        page_str = "\n".join(lines_out)
        pages.append(PageText(page=idx, text=page_str, headings=headings))

    meta = doc.metadata or {}
    doc.close()
    return pages, meta


def _section_for_offset(headings: list[tuple[int, str]], offset: int, default_section: str) -> str:
    current = default_section
    for h_off, h_title in headings:
        if h_off <= offset:
            current = h_title
        else:
            break
    if current == default_section and headings:
        # If chunk starts on page title/author lines just before Abstract, use the first section heading on page
        if headings[0][0] < 250:
            return headings[0][1]
    return current


def chunk_pages(
    source_id: str,
    workspace_id: str,
    pages: list[PageText],
    target_tokens: int = 800,
    overlap_tokens: int = 100,
) -> list[Chunk]:
    """Chunk page texts into ~800-token chunks with 100-token overlap preserving page & char offsets."""
    chunks: list[Chunk] = []
    current_section = "Abstract & Introduction"

    for p in pages:
        text = p.text
        if not text.strip():
            continue
        # Token spans via regex so char_start/char_end are exact character offsets in p.text
        tokens = [(m.start(), m.end()) for m in re.finditer(r"\S+", text)]
        if not tokens:
            continue

        step = max(1, target_tokens - overlap_tokens)
        idx = 0
        c_num = 0
        while idx < len(tokens):
            end_idx = min(len(tokens), idx + target_tokens)
            char_start = tokens[idx][0]
            char_end = tokens[end_idx - 1][1]
            chunk_text = text[char_start:char_end]
            section = _section_for_offset(p.headings, char_start, current_section)
            current_section = section
            chunk_id = f"{source_id}_p{p.page}_c{c_num}"
            chunks.append(
                Chunk(
                    chunk_id=chunk_id,
                    source_id=source_id,
                    workspace_id=workspace_id,
                    page=p.page,
                    char_start=char_start,
                    char_end=char_end,
                    section=section,
                    text=chunk_text,
                )
            )
            c_num += 1
            if end_idx >= len(tokens):
                break
            idx += step

    return chunks


def fetch_url_pages(url: str) -> tuple[list[PageText], str]:
    resp = httpx.get(url, follow_redirects=True, timeout=30.0)
    resp.raise_for_status()
    downloaded = resp.text
    extracted = trafilatura.extract(downloaded, include_comments=False, include_tables=True) or ""
    if not extracted.strip():
        extracted = re.sub(r"<[^>]+>", " ", downloaded)
        extracted = " ".join(extracted.split())
    title_match = re.search(r"<title[^>]*>(.*?)</title>", downloaded, re.IGNORECASE | re.DOTALL)
    title = title_match.group(1).strip() if title_match else url
    return [PageText(page=1, text=extracted, headings=[])], title


def download_arxiv_pdf(arxiv_id: str, dest_dir: Path) -> Path:
    clean_id = arxiv_id.strip().removeprefix("arXiv:").removeprefix("arxiv:")
    dest_dir.mkdir(parents=True, exist_ok=True)
    pdf_path = dest_dir / f"{clean_id.replace('/', '_')}.pdf"
    if not pdf_path.exists():
        resp = httpx.get(f"https://arxiv.org/pdf/{clean_id}.pdf", follow_redirects=True, timeout=45.0)
        resp.raise_for_status()
        pdf_path.write_bytes(resp.content)
    return pdf_path


def ingest_source(
    session: Session,
    workspace_id: str,
    source_type: str = "pdf",
    file_path: str | Path | None = None,
    url: str | None = None,
    arxiv_id: str | None = None,
    title_override: str | None = None,
    raw_dir: Optional[Path] = None,
) -> tuple[Source, list[Chunk], list[PageText], bool]:
    """Ingest a PDF, URL, or arXiv ID. Returns (source, chunks, pages, deduplicated)."""
    pdf_meta: dict = {}
    pages: list[PageText] = []
    raw_path_str: str | None = None
    content_hash: str

    if source_type == "arxiv" and arxiv_id:
        target_dir = raw_dir or Path("data") / "sources" / workspace_id
        pdf_file = download_arxiv_pdf(arxiv_id, target_dir)
        file_path = pdf_file
        source_type = "pdf"

    if file_path is not None:
        path = Path(file_path)
        raw_bytes = path.read_bytes()
        content_hash = _compute_content_hash(raw_bytes)
        raw_path_str = str(path.resolve())
        pages, pdf_meta = extract_pdf_pages(path)
        fallback_title = pdf_meta.get("title") or path.stem.replace("_", " ").title()
    elif url:
        pages, page_title = fetch_url_pages(url)
        content_hash = _compute_content_hash("\n".join(p.text for p in pages))
        fallback_title = page_title
    else:
        raise ValueError("Provide file_path, url, or arxiv_id")

    existing = session.exec(
        select(Source).where(
            Source.workspace_id == workspace_id,
            Source.content_hash == content_hash,
        )
    ).first()
    if existing is not None:
        existing_chunks = session.exec(
            select(Chunk).where(Chunk.source_id == existing.id).order_by(Chunk.page, Chunk.char_start)
        ).all()
        return existing, list(existing_chunks), pages, True

    source = Source(
        workspace_id=workspace_id,
        source_type=source_type,
        title=title_override or fallback_title,
        arxiv_id=arxiv_id,
        url=url,
        content_hash=content_hash,
        raw_path=raw_path_str,
        metadata_json={"pdf_meta": pdf_meta},
    )
    session.add(source)
    session.flush()

    chunks = chunk_pages(source.id, workspace_id, pages)
    if chunks:
        refs = embedder.upsert_chunks(
            workspace_id=workspace_id,
            chunk_ids=[c.chunk_id for c in chunks],
            texts=[c.text for c in chunks],
            metadatas=[{"source_id": source.id, "page": c.page, "section": c.section} for c in chunks],
        )
        for ch, ref in zip(chunks, refs):
            ch.embedding_ref = ref
            session.add(ch)
    session.flush()
    return source, chunks, pages, False

