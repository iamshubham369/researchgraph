from __future__ import annotations

import logging
import math
import sqlite3
from pathlib import Path
from typing import Sequence

import numpy as np
from sklearn.feature_extraction.text import HashingVectorizer

from app.config import settings

logger = logging.getLogger(__name__)


class EmbeddingService:
    """Embeds text with bge-small-en-v1.5 (ChromaDB primary, sqlite-vec/local fallback)."""

    def __init__(self, persist_dir: str | Path | None = None) -> None:
        self.persist_dir = Path(persist_dir or settings.chroma_persist_dir)
        self.persist_dir.mkdir(parents=True, exist_ok=True)
        self._st_model = None
        self._st_attempted = False
        self._fallback_vectorizer = HashingVectorizer(
            n_features=384,
            alternate_sign=False,
            ngram_range=(1, 2),
            norm="l2",
        )
        self._chroma_client = None

    def _get_st_model(self):
        if self._st_attempted:
            return self._st_model
        self._st_attempted = True
        hf_cache = Path.home() / ".cache" / "huggingface" / "hub" / "models--BAAI--bge-small-en-v1.5"
        if settings.demo_mode and not hf_cache.exists():
            logger.info("DEMO_MODE active without local bge-small-en-v1.5 cache; using deterministic 384-d embedder")
            self._st_model = None
            return None
        try:
            from sentence_transformers import SentenceTransformer

            try:
                self._st_model = SentenceTransformer("BAAI/bge-small-en-v1.5", local_files_only=True)
            except Exception:
                if not settings.demo_mode:
                    self._st_model = SentenceTransformer("BAAI/bge-small-en-v1.5")
        except Exception as exc:
            logger.info("Using deterministic local hashing embedder fallback (%s)", exc)
            self._st_model = None
        return self._st_model

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        model = self._get_st_model()
        if model is not None:
            vecs = model.encode(list(texts), normalize_embeddings=True)
            return [v.tolist() for v in vecs]

        mat = self._fallback_vectorizer.transform(list(texts)).toarray()
        result: list[list[float]] = []
        for row in mat:
            norm = float(np.linalg.norm(row))
            if norm > 0:
                row = row / norm
            result.append(row.astype(float).tolist())
        return result

    def embed_one(self, text: str) -> list[float]:
        return self.embed_texts([text])[0]

    def _get_chroma(self):
        if self._chroma_client is not None:
            return self._chroma_client
        try:
            import chromadb

            self._chroma_client = chromadb.PersistentClient(path=str(self.persist_dir))
        except Exception as exc:
            logger.warning("ChromaDB unavailable, falling back to sqlite-vec store: %s", exc)
            self._chroma_client = None
        return self._chroma_client

    def upsert_chunks(
        self,
        workspace_id: str,
        chunk_ids: list[str],
        texts: list[str],
        metadatas: list[dict],
    ) -> list[str]:
        if not chunk_ids:
            return []
        embeddings = self.embed_texts(texts)
        client = self._get_chroma()
        if client is not None:
            try:
                coll = client.get_or_create_collection(
                    name=f"ws_{workspace_id}",
                    metadata={"hnsw:space": "cosine"},
                )
                coll.upsert(
                    ids=chunk_ids,
                    documents=texts,
                    embeddings=embeddings,
                    metadatas=metadatas,
                )
                return [f"chroma:{workspace_id}:{cid}" for cid in chunk_ids]
            except Exception as exc:
                logger.warning("ChromaDB upsert failed, using sqlite fallback: %s", exc)

        # Fallback: store vectors in local sqlite table
        vec_db = self.persist_dir / "vectors.db"
        with sqlite3.connect(vec_db) as conn:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS chunk_vectors (chunk_id TEXT PRIMARY KEY, workspace_id TEXT, vec TEXT)"
            )
            for cid, emb in zip(chunk_ids, embeddings):
                conn.execute(
                    "INSERT OR REPLACE INTO chunk_vectors (chunk_id, workspace_id, vec) VALUES (?, ?, ?)",
                    (cid, workspace_id, ",".join(f"{x:.6f}" for x in emb)),
                )
            conn.commit()
        return [f"sqlite_vec:{workspace_id}:{cid}" for cid in chunk_ids]


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return max(-1.0, min(1.0, dot / (na * nb)))


embedder = EmbeddingService()

