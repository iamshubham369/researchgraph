from __future__ import annotations

import hashlib
import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Optional

from sqlalchemy import JSON, Column, Text
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id(prefix: str = "") -> str:
    uid = uuid.uuid4().hex[:16]
    return f"{prefix}_{uid}" if prefix else uid


def deterministic_node_id(workspace_id: str, node_type: str, canonical_name: str) -> str:
    raw = f"{workspace_id}::{node_type.strip().lower()}::{canonical_name.strip().lower()}"
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:20]
    return f"node_{digest}"


def deterministic_edge_id(workspace_id: str, source_id: str, target_id: str, edge_type: str) -> str:
    raw = f"{workspace_id}::{source_id}::{edge_type}::{target_id}"
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:20]
    return f"edge_{digest}"


class NodeType(str, Enum):
    paper = "paper"
    website = "website"
    dataset = "dataset"
    code = "code"
    concept = "concept"
    question = "question"
    experiment = "experiment"
    result = "result"
    finding = "finding"
    note = "note"
    method = "method"
    limitation = "limitation"


class TrustLevel(str, Enum):
    verified = "verified"
    reproduced = "reproduced"
    user_confirmed = "user_confirmed"
    ai_hypothesis = "ai_hypothesis"
    unverified = "unverified"


class EdgeOrigin(str, Enum):
    ai = "ai"
    user = "user"
    system = "system"


class EdgeStatus(str, Enum):
    suggested = "suggested"
    accepted = "accepted"
    rejected = "rejected"
    verified = "verified"


class GraphOp(str, Enum):
    add_node = "add_node"
    add_edge = "add_edge"
    update_node = "update_node"
    update_edge_status = "update_edge_status"
    merge_nodes = "merge_nodes"
    delete_node = "delete_node"
    delete_edge = "delete_edge"


class Workspace(SQLModel, table=True):
    __tablename__ = "workspaces"

    id: str = Field(default_factory=lambda: new_id("ws"), primary_key=True)
    title: str
    research_question: str = ""
    adaptive_mode: str = "explore"
    layout_state: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    saved: bool = False
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class Source(SQLModel, table=True):
    __tablename__ = "sources"

    id: str = Field(default_factory=lambda: new_id("src"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    source_type: str = "pdf"
    title: str
    authors: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    year: Optional[int] = None
    doi: Optional[str] = None
    arxiv_id: Optional[str] = None
    url: Optional[str] = None
    abstract: str = ""
    content_hash: str = Field(index=True)
    raw_path: Optional[str] = None
    metadata_json: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow)


class Chunk(SQLModel, table=True):
    __tablename__ = "chunks"

    chunk_id: str = Field(primary_key=True)
    source_id: str = Field(foreign_key="sources.id", index=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    page: int = 1
    char_start: int = 0
    char_end: int = 0
    section: str = "Body"
    text: str = Field(sa_column=Column(Text))
    embedding_ref: Optional[str] = None


class Node(SQLModel, table=True):
    __tablename__ = "nodes"

    id: str = Field(primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    type: str = Field(index=True)
    canonical_name: str = Field(index=True)
    title: str
    summary: str = Field(default="", sa_column=Column(Text))
    trust_level: str = Field(default=TrustLevel.ai_hypothesis.value)
    source_refs: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    evidence: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    cluster_id: Optional[str] = Field(default=None, index=True)
    x: float = 0.0
    y: float = 0.0
    pinned: bool = False
    created_by: str = "system"
    run_id: Optional[str] = Field(default=None, index=True)
    deleted_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class Edge(SQLModel, table=True):
    __tablename__ = "edges"

    id: str = Field(primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    source_id: str = Field(foreign_key="nodes.id", index=True)
    target_id: str = Field(foreign_key="nodes.id", index=True)
    type: str = Field(index=True)
    evidence: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    origin: str = EdgeOrigin.ai.value
    confidence: float = 0.0
    status: str = EdgeStatus.suggested.value
    created_by_agent: str = "graph_agent"
    run_id: Optional[str] = Field(default=None, index=True)
    supersedes_id: Optional[str] = None
    created_at: datetime = Field(default_factory=utcnow)


class GraphEvent(SQLModel, table=True):
    __tablename__ = "graph_events"

    seq: Optional[int] = Field(default=None, primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    op: str = Field(index=True)
    payload: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    inverse_payload: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    run_id: Optional[str] = Field(default=None, index=True)
    actor: str = "system"
    undone: bool = Field(default=False, index=True)
    ts: datetime = Field(default_factory=utcnow)


class EntityAlias(SQLModel, table=True):
    __tablename__ = "entity_aliases"

    id: str = Field(default_factory=lambda: new_id("alias"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    node_id: str = Field(foreign_key="nodes.id", index=True)
    candidate_node_id: Optional[str] = None
    alias: str
    normalized_alias: str = Field(index=True)
    similarity: float = 1.0
    status: str = "merged"  # merged | possible_duplicate | dismissed
    created_at: datetime = Field(default_factory=utcnow)


class Cluster(SQLModel, table=True):
    __tablename__ = "clusters"

    id: str = Field(default_factory=lambda: new_id("cls"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    label: str
    node_ids: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow)


class Conversation(SQLModel, table=True):
    __tablename__ = "conversations"

    id: str = Field(default_factory=lambda: new_id("conv"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    title: str = "Research Conversation"
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class Message(SQLModel, table=True):
    __tablename__ = "messages"

    id: str = Field(default_factory=lambda: new_id("msg"), primary_key=True)
    conversation_id: str = Field(foreign_key="conversations.id", index=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    role: str  # user | assistant | system
    content: str = Field(sa_column=Column(Text))
    citations: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    artifact_ids: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    run_id: Optional[str] = Field(default=None, index=True)
    created_at: datetime = Field(default_factory=utcnow)


class AgentRun(SQLModel, table=True):
    __tablename__ = "agent_runs"

    id: str = Field(default_factory=lambda: new_id("run"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    conversation_id: Optional[str] = Field(default=None, index=True)
    intent: str = ""
    status: str = "running"
    plan: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    state_json: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    error: Optional[str] = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class AgentEvent(SQLModel, table=True):
    __tablename__ = "agent_events"

    id: str = Field(default_factory=lambda: new_id("aevt"), primary_key=True)
    run_id: str = Field(foreign_key="agent_runs.id", index=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    agent: str
    tool: str
    status: str
    input_summary: str = ""
    output_summary: str = ""
    source_ids: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    ts: datetime = Field(default_factory=utcnow)


class Approval(SQLModel, table=True):
    __tablename__ = "approvals"

    id: str = Field(default_factory=lambda: new_id("apr"), primary_key=True)
    run_id: str = Field(foreign_key="agent_runs.id", index=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    action: str
    command_preview: str
    working_dir: str
    resource_limits: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    risk_note: str
    status: str = "pending"  # pending | approved | rejected | edited
    edited_payload: Optional[dict[str, Any]] = Field(default=None, sa_column=Column(JSON))
    decision_note: Optional[str] = None
    created_at: datetime = Field(default_factory=utcnow)
    decided_at: Optional[datetime] = None


class Artifact(SQLModel, table=True):
    __tablename__ = "artifacts"

    id: str = Field(default_factory=lambda: new_id("art"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    run_id: Optional[str] = Field(default=None, index=True)
    type: str
    title: str
    data: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    node_refs: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    source_refs: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow)


class Experiment(SQLModel, table=True):
    __tablename__ = "experiments"

    id: str = Field(default_factory=lambda: new_id("exp"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    node_id: Optional[str] = Field(default=None, foreign_key="nodes.id")
    parent_experiment_id: Optional[str] = None
    name: str
    objective: str = ""
    template: str = "crop_disease_cnn"
    dataset_name: str = ""
    model_name: str = ""
    config: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    code_path: str = ""
    baseline_metric_name: Optional[str] = None
    baseline_metric_value: Optional[float] = None
    created_at: datetime = Field(default_factory=utcnow)


class ExperimentRun(SQLModel, table=True):
    __tablename__ = "experiment_runs"

    id: str = Field(default_factory=lambda: new_id("exprun"), primary_key=True)
    experiment_id: str = Field(foreign_key="experiments.id", index=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    run_id: Optional[str] = Field(default=None, index=True)
    status: str = "pending"
    venv_path: Optional[str] = None
    command: str = ""
    exit_code: Optional[int] = None
    metrics: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    error_signature: Optional[str] = None
    error_message: Optional[str] = None
    fix_applied: Optional[str] = None
    reused_memory_id: Optional[str] = None
    logs_path: Optional[str] = None
    artifacts_dir: Optional[str] = None
    duration_ms: Optional[int] = None
    created_at: datetime = Field(default_factory=utcnow)
    finished_at: Optional[datetime] = None


class ExperimentMemory(SQLModel, table=True):
    __tablename__ = "experiment_memory"

    id: str = Field(default_factory=lambda: new_id("expmem"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    experiment_id: Optional[str] = None
    config: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    code_ref: str = ""
    dataset: str = ""
    logs_excerpt: str = ""
    error_signature: Optional[str] = Field(default=None, index=True)
    fix: Optional[str] = None
    result: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    reused_count: int = 0
    created_at: datetime = Field(default_factory=utcnow)


class KnowledgeMemory(SQLModel, table=True):
    __tablename__ = "knowledge_memory"

    id: str = Field(default_factory=lambda: new_id("kmem"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    node_id: Optional[str] = None
    title: str
    content: str = Field(sa_column=Column(Text))
    trust_level: str = TrustLevel.ai_hypothesis.value
    source_refs: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    evidence: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow)


class AgentPerformance(SQLModel, table=True):
    __tablename__ = "agent_performance"

    id: str = Field(default_factory=lambda: new_id("aperf"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    run_id: Optional[str] = None
    task_type: str = Field(index=True)
    agent_or_tool: str = Field(index=True)
    success: bool = True
    evaluator_score: float = 1.0
    latency_ms: int = 0
    tokens: int = 0
    cost: float = 0.0
    ts: datetime = Field(default_factory=utcnow)


class ExportRecord(SQLModel, table=True):
    __tablename__ = "exports"

    id: str = Field(default_factory=lambda: new_id("expdoc"), primary_key=True)
    workspace_id: str = Field(foreign_key="workspaces.id", index=True)
    format: str  # markdown | pdf | json
    file_path: str
    created_at: datetime = Field(default_factory=utcnow)

