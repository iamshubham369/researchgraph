from __future__ import annotations

import logging
from collections import defaultdict
from typing import Any

import networkx as nx
from pydantic import BaseModel
from sqlmodel import Session, select

from app.llm.client import LLMClient
from app.models.schema import Cluster, Edge, Node

logger = logging.getLogger(__name__)


class ClusterLabelResponse(BaseModel):
    label: str


CLUSTER_LABEL_PROMPT = (
    "Given these research node titles, return a concise topic cluster label of at most 4 words."
)


def _fallback_label(titles: list[str]) -> str:
    words: list[str] = []
    for t in titles[:2]:
        for w in t.split():
            if len(w) > 2 and w.lower() not in {"the", "and", "for", "with", "using"}:
                words.append(w)
            if len(words) >= 3:
                break
        if len(words) >= 3:
            break
    return " ".join(words[:4]) or "Research Cluster"


def cluster_workspace_graph(
    session: Session,
    workspace_id: str,
    llm: LLMClient | None = None,
) -> list[Cluster]:
    """Run Leiden clustering (fallback Louvain) on concept-paper projection graph and label <= 4 words."""
    nodes = session.exec(
        select(Node).where(Node.workspace_id == workspace_id, Node.deleted_at == None)  # noqa: E711
    ).all()
    if not nodes:
        return []

    edges = session.exec(
        select(Edge).where(Edge.workspace_id == workspace_id, Edge.status != "rejected")
    ).all()

    g = nx.Graph()
    for n in nodes:
        g.add_node(n.id)
    for e in edges:
        if e.source_id in g and e.target_id in g:
            g.add_edge(e.source_id, e.target_id, weight=max(0.2, float(e.confidence or 0.5)))

    communities: list[list[str]] = []
    if g.number_of_edges() == 0:
        communities = [[n.id for n in nodes]]
    else:
        try:
            import igraph as ig
            import leidenalg

            node_list = list(g.nodes())
            idx_map = {nid: i for i, nid in enumerate(node_list)}
            ig_edges = [(idx_map[u], idx_map[v]) for u, v in g.edges()]
            ig_graph = ig.Graph(n=len(node_list), edges=ig_edges, directed=False)
            part = leidenalg.find_partition(ig_graph, leidenalg.ModularityVertexPartition)
            communities = [[node_list[i] for i in comm] for comm in part if comm]
        except Exception as exc:
            logger.warning("Leiden clustering fallback to NetworkX Louvain (%s)", exc)
            louvain = nx.community.louvain_communities(g, seed=42)
            communities = [list(c) for c in louvain if c]

    # Clear old clusters for workspace
    old_clusters = session.exec(select(Cluster).where(Cluster.workspace_id == workspace_id)).all()
    for oc in old_clusters:
        session.delete(oc)
    session.flush()

    node_by_id = {n.id: n for n in nodes}
    client = llm or LLMClient()
    created: list[Cluster] = []

    for comm in communities:
        titles = [node_by_id[nid].title for nid in comm if nid in node_by_id]
        prompt = "Nodes:\n" + "\n".join(f"- {t}" for t in sorted(titles)[:12])
        try:
            res = client.generate_structured(ClusterLabelResponse, CLUSTER_LABEL_PROMPT, prompt)
            raw_label = " ".join(res.label.split()[:4])
        except FileNotFoundError:
            raw_label = _fallback_label(titles)

        cluster = Cluster(
            workspace_id=workspace_id,
            label=raw_label or "Research Topic",
            node_ids=comm,
        )
        session.add(cluster)
        session.flush()
        for nid in comm:
            if nid in node_by_id:
                node_by_id[nid].cluster_id = cluster.id
                session.add(node_by_id[nid])
        created.append(cluster)

    session.flush()
    return created

