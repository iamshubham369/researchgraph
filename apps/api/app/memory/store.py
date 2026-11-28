from __future__ import annotations

from typing import Any, Optional

from sqlmodel import Session, select

from app.models.schema import (
    AgentPerformance,
    ExperimentMemory,
    KnowledgeMemory,
    TrustLevel,
)


def write_knowledge_memory(
    session: Session,
    workspace_id: str,
    title: str,
    content: str,
    trust_level: str = TrustLevel.ai_hypothesis.value,
    node_id: Optional[str] = None,
    source_refs: Optional[list[str]] = None,
    evidence: Optional[list[dict[str, Any]]] = None,
) -> KnowledgeMemory:
    item = KnowledgeMemory(
        workspace_id=workspace_id,
        node_id=node_id,
        title=title,
        content=content,
        trust_level=trust_level,
        source_refs=list(source_refs or []),
        evidence=list(evidence or []),
    )
    session.add(item)
    session.flush()
    return item


def read_knowledge_memory(
    session: Session,
    workspace_id: str,
    query: str = "",
    limit: int = 10,
) -> list[KnowledgeMemory]:
    items = session.exec(
        select(KnowledgeMemory)
        .where(KnowledgeMemory.workspace_id == workspace_id)
        .order_by(KnowledgeMemory.created_at.desc())
    ).all()
    if not query.strip():
        return list(items[:limit])
    q_words = set(query.lower().split())
    scored = []
    for item in items:
        text = f"{item.title} {item.content}".lower()
        hits = sum(1 for w in q_words if w in text)
        scored.append((hits, item))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in scored[:limit]]


def write_experiment_memory(
    session: Session,
    workspace_id: str,
    experiment_id: Optional[str],
    config: dict[str, Any],
    code_ref: str,
    dataset: str,
    logs_excerpt: str,
    error_signature: Optional[str],
    fix: Optional[str],
    result: dict[str, Any],
) -> ExperimentMemory:
    item = ExperimentMemory(
        workspace_id=workspace_id,
        experiment_id=experiment_id,
        config=config,
        code_ref=code_ref,
        dataset=dataset,
        logs_excerpt=logs_excerpt[:2000],
        error_signature=error_signature,
        fix=fix,
        result=result,
    )
    session.add(item)
    session.flush()
    return item


def find_experiment_memory_by_error(
    session: Session,
    workspace_id: str,
    error_signature: str,
) -> ExperimentMemory | None:
    if not error_signature:
        return None
    return session.exec(
        select(ExperimentMemory)
        .where(
            ExperimentMemory.workspace_id == workspace_id,
            ExperimentMemory.error_signature == error_signature,
            ExperimentMemory.fix != None,  # noqa: E711
        )
        .order_by(ExperimentMemory.created_at.desc())
    ).first()


def record_agent_performance(
    session: Session,
    workspace_id: str,
    run_id: Optional[str],
    task_type: str,
    agent_or_tool: str,
    success: bool,
    evaluator_score: float,
    latency_ms: int,
    tokens: int = 0,
    cost: float = 0.0,
) -> AgentPerformance:
    rec = AgentPerformance(
        workspace_id=workspace_id,
        run_id=run_id,
        task_type=task_type,
        agent_or_tool=agent_or_tool,
        success=success,
        evaluator_score=evaluator_score,
        latency_ms=latency_ms,
        tokens=tokens,
        cost=cost,
    )
    session.add(rec)
    session.flush()
    return rec


def get_routing_hints(session: Session, task_type: str) -> dict[str, float]:
    rows = session.exec(
        select(AgentPerformance).where(AgentPerformance.task_type == task_type)
    ).all()
    if not rows:
        return {}
    totals: dict[str, int] = {}
    wins: dict[str, int] = {}
    for r in rows:
        totals[r.agent_or_tool] = totals.get(r.agent_or_tool, 0) + 1
        if r.success:
            wins[r.agent_or_tool] = wins.get(r.agent_or_tool, 0) + 1
    return {k: wins.get(k, 0) / v for k, v in totals.items()}

