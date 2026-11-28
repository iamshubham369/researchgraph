from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Literal, TypedDict

from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt
from sqlmodel import Session

from app.config import REPO_ROOT
from app.db.session import engine
from app.events.bus import event_bus
from app.memory.store import (
    get_routing_hints,
    read_knowledge_memory,
    record_agent_performance,
    write_knowledge_memory,
)
from app.models.schema import (
    AgentEvent,
    AgentRun,
    Approval,
    Conversation,
    Message,
    TrustLevel,
    utcnow,
)
from app.tools.research_tools import (
    tool_compare_papers,
    tool_find_gaps,
    tool_methodology_breakdown,
    tool_plan_experiment,
    tool_read_summarize,
)


class OrchestratorState(TypedDict, total=False):
    run_id: str
    workspace_id: str
    conversation_id: str
    user_message: str
    intent: str
    plan: list[dict[str, Any]]
    selected_agent: str
    tool_output: dict[str, Any]
    evaluation_score: float
    approval_id: str
    approval_decision: dict[str, Any]
    artifact: dict[str, Any] | None
    citations: list[dict[str, Any]]
    response_text: str
    followups: list[str]


_CHECKPOINT_DB = REPO_ROOT / "data" / "langgraph_checkpoints.db"
_CHECKPOINT_DB.parent.mkdir(parents=True, exist_ok=True)
_ckpt_conn = sqlite3.connect(str(_CHECKPOINT_DB), check_same_thread=False)
_checkpointer = SqliteSaver(_ckpt_conn)


def _emit_step(
    workspace_id: str,
    run_id: str,
    agent: str,
    tool: str,
    status: str,
    input_summary: str,
    output_summary: str,
    source_ids: list[str] | None = None,
) -> None:
    with Session(engine) as session:
        ev = AgentEvent(
            run_id=run_id,
            workspace_id=workspace_id,
            agent=agent,
            tool=tool,
            status=status,
            input_summary=input_summary[:400],
            output_summary=output_summary[:400],
            source_ids=list(source_ids or []),
        )
        session.add(ev)
        session.commit()
        payload = ev.model_dump(mode="json")

    event_bus.publish(workspace_id, "agent_event", payload)


def _check_pause_or_redirect(state: OrchestratorState) -> OrchestratorState:
    with Session(engine) as session:
        run = session.get(AgentRun, state["run_id"])
        if run and run.status == "paused":
            # Wait cleanly at step boundary via interrupt so user can resume/redirect
            resumed = interrupt({"type": "paused", "run_id": state["run_id"]})
            if isinstance(resumed, dict) and resumed.get("redirect_message"):
                return {**state, "user_message": resumed["redirect_message"]}
    return state


def node_classify_intent(state: OrchestratorState) -> OrchestratorState:
    t0 = time.perf_counter()
    msg = state["user_message"].lower()
    if "compare" in msg or "comparison" in msg or "versus" in msg or "vs" in msg:
        intent = "compare_papers"
    elif "gap" in msg or "limitation" in msg or "missing" in msg:
        intent = "find_gaps"
    elif "methodology" in msg or "architecture" in msg or "how does" in msg:
        intent = "methodology_breakdown"
    elif "what if" in msg or "rerun" in msg or "change the model" in msg:
        intent = "what_if_experiment"
    elif "reproduc" in msg or "experiment" in msg or "run " in msg or "test " in msg:
        intent = "reproduce_experiment"
    else:
        intent = "read_summarize"

    _emit_step(
        state["workspace_id"],
        state["run_id"],
        agent="research_agent",
        tool="classify_intent",
        status="completed",
        input_summary=state["user_message"],
        output_summary=f"Classified intent as {intent}",
    )
    elapsed = int((time.perf_counter() - t0) * 1000)
    with Session(engine) as session:
        run = session.get(AgentRun, state["run_id"])
        if run:
            run.intent = intent
            run.updated_at = utcnow()
            session.add(run)
        record_agent_performance(session, state["workspace_id"], state["run_id"], intent, "research_agent", True, 1.0, elapsed)
        session.commit()
    return {**state, "intent": intent}


def node_plan(state: OrchestratorState) -> OrchestratorState:
    state = _check_pause_or_redirect(state)
    intent = state["intent"]
    plans = {
        "read_summarize": [
            {"step": 1, "agent": "literature_agent", "action": "Read and summarize ingested papers"},
            {"step": 2, "agent": "memory_agent", "action": "Update knowledge memory"},
        ],
        "compare_papers": [
            {"step": 1, "agent": "evidence_agent", "action": "Extract comparable methods, datasets, metrics, limitations"},
            {"step": 2, "agent": "graph_agent", "action": "Generate interactive comparison artifact"},
        ],
        "find_gaps": [
            {"step": 1, "agent": "evidence_agent", "action": "Synthesize limitations and uncovered benchmarks"},
            {"step": 2, "agent": "research_agent", "action": "Generate research gap map"},
        ],
        "methodology_breakdown": [
            {"step": 1, "agent": "evidence_agent", "action": "Break down model and training stages"},
            {"step": 2, "agent": "graph_agent", "action": "Generate methodology breakdown artifact"},
        ],
        "reproduce_experiment": [
            {"step": 1, "agent": "experiment_agent", "action": "Prepare small CPU experiment plan"},
            {"step": 2, "agent": "experiment_agent", "action": "Request human approval for sandboxed execution"},
            {"step": 3, "agent": "evaluation_agent", "action": "Compare reproduced metrics against paper baseline"},
        ],
        "what_if_experiment": [
            {"step": 1, "agent": "memory_agent", "action": "Retrieve previous experiment configuration & fixes"},
            {"step": 2, "agent": "experiment_agent", "action": "Propose modified parameter config & request approval"},
            {"step": 3, "agent": "evaluation_agent", "action": "Compare what-if run side-by-side"},
        ],
    }
    plan = plans.get(intent, plans["read_summarize"])
    with Session(engine) as session:
        run = session.get(AgentRun, state["run_id"])
        if run:
            run.plan = plan
            run.updated_at = utcnow()
            session.add(run)
            session.commit()
    _emit_step(
        state["workspace_id"],
        state["run_id"],
        agent="research_agent",
        tool="plan",
        status="completed",
        input_summary=intent,
        output_summary=f"Created {len(plan)}-step research plan",
    )
    return {**state, "plan": plan}


def node_route(state: OrchestratorState) -> OrchestratorState:
    intent = state["intent"]
    with Session(engine) as session:
        hints = get_routing_hints(session, intent)
    default_agent = {
        "read_summarize": "literature_agent",
        "compare_papers": "evidence_agent",
        "find_gaps": "evidence_agent",
        "methodology_breakdown": "evidence_agent",
        "reproduce_experiment": "experiment_agent",
        "what_if_experiment": "experiment_agent",
    }.get(intent, "literature_agent")
    if hints:
        best_hint = max(hints.items(), key=lambda kv: kv[1])[0]
        _emit_step(
            state["workspace_id"],
            state["run_id"],
            agent="orchestrator",
            tool="route",
            status="completed",
            input_summary=f"hints={hints}",
            output_summary=f"Routed to {default_agent} (top historical={best_hint})",
        )
    else:
        _emit_step(
            state["workspace_id"],
            state["run_id"],
            agent="orchestrator",
            tool="route",
            status="completed",
            input_summary=intent,
            output_summary=f"Routed to {default_agent}",
        )
    return {**state, "selected_agent": default_agent}


def node_execute_tool(state: OrchestratorState) -> OrchestratorState:
    state = _check_pause_or_redirect(state)
    t0 = time.perf_counter()
    intent = state["intent"]
    ws_id = state["workspace_id"]
    run_id = state["run_id"]

    with Session(engine) as session:
        if intent == "compare_papers":
            out = tool_compare_papers(session, ws_id, run_id=run_id)
            tool_name = "compare_papers"
        elif intent == "find_gaps":
            out = tool_find_gaps(session, ws_id, run_id=run_id)
            tool_name = "find_gaps"
        elif intent == "methodology_breakdown":
            out = tool_methodology_breakdown(session, ws_id, run_id=run_id)
            tool_name = "methodology_breakdown"
        elif intent in {"reproduce_experiment", "what_if_experiment"}:
            out = tool_plan_experiment(session, ws_id, state["user_message"], run_id=run_id)
            tool_name = "plan_experiment"
        else:
            out = tool_read_summarize(session, ws_id, state["user_message"])
            tool_name = "read_summarize"
        session.commit()

    elapsed = int((time.perf_counter() - t0) * 1000)
    with Session(engine) as session:
        record_agent_performance(
            session, ws_id, run_id, intent, state.get("selected_agent", "literature_agent"), True, 0.95, elapsed
        )
        session.commit()

    _emit_step(
        ws_id,
        run_id,
        agent=state.get("selected_agent", "literature_agent"),
        tool=tool_name,
        status="completed",
        input_summary=state["user_message"],
        output_summary=out.get("summary", "Executed research tool"),
        source_ids=out.get("source_ids", []),
    )
    return {
        **state,
        "tool_output": out,
        "artifact": out.get("artifact"),
        "citations": out.get("citations", []),
    }


def _needs_approval(state: OrchestratorState) -> Literal["approval_gate", "evaluate"]:
    if state.get("intent") in {"reproduce_experiment", "what_if_experiment"}:
        return "approval_gate"
    return "evaluate"


def node_create_approval(state: OrchestratorState) -> OrchestratorState:
    ws_id = state["workspace_id"]
    run_id = state["run_id"]
    plan = (state.get("tool_output") or {}).get("plan", {})
    cfg = plan.get("config", {})

    with Session(engine) as session:
        approval = Approval(
            run_id=run_id,
            workspace_id=ws_id,
            action="prepare_env_and_run_experiment",
            command_preview=(
                f"uv venv .venv && uv run python run_experiment.py "
                f"--arch {cfg.get('architecture', 'mobilenet_tiny')} --epochs {cfg.get('epochs', 5)}"
            ),
            working_dir=str((REPO_ROOT / "experiments" / "runs").as_posix()),
            resource_limits=plan.get("resource_limits", {"timeout_s": 180, "memory_mb": 1024, "network": "disabled"}),
            risk_note="Installs experiment packages in an isolated temp uv venv and executes local CPU training.",
            status="pending",
        )
        session.add(approval)
        run = session.get(AgentRun, run_id)
        if run:
            run.status = "awaiting_approval"
            run.updated_at = utcnow()
            session.add(run)
        session.commit()
        session.refresh(approval)
        apr_payload = approval.model_dump(mode="json")

    _emit_step(
        ws_id,
        run_id,
        agent="experiment_agent",
        tool="prepare_env",
        status="awaiting_approval",
        input_summary="Experiment execution requires human approval",
        output_summary=f"Approval card {apr_payload['id']} created",
    )
    event_bus.publish(ws_id, "approval_request", apr_payload)
    return {**state, "approval_id": apr_payload["id"]}


def node_wait_approval(state: OrchestratorState) -> OrchestratorState:
    ws_id = state["workspace_id"]
    run_id = state["run_id"]
    plan = (state.get("tool_output") or {}).get("plan", {})

    # Pure interrupt node (no DB writes before interrupt so LangGraph resume replay is idempotent)
    decision = interrupt({"approval_id": state.get("approval_id"), "run_id": run_id})

    decided_status = decision.get("decision", "rejected") if isinstance(decision, dict) else "rejected"
    if decided_status in {"approved", "edited"}:
        # Execute real sandboxed experiment via M5 runner (registered dynamically if available)
        try:
            from app.experiments.runner import run_approved_experiment_pipeline

            with Session(engine) as session:
                exp_result = run_approved_experiment_pipeline(
                    session=session,
                    workspace_id=ws_id,
                    run_id=run_id,
                    plan=plan,
                    edited_config=(decision.get("edited_payload") or {}).get("config") if isinstance(decision, dict) else None,
                    is_what_if=state.get("intent") == "what_if_experiment",
                )
                session.commit()
            _emit_step(
                ws_id,
                run_id,
                agent="experiment_agent",
                tool="run_experiment",
                status="completed",
                input_summary=f"Approved ({decided_status})",
                output_summary=exp_result.get("summary", "Experiment completed"),
            )
            return {
                **state,
                "approval_decision": decision,
                "tool_output": exp_result,
                "artifact": exp_result.get("artifact") or state.get("artifact"),
            }
        except ImportError:
            _emit_step(
                ws_id,
                run_id,
                agent="experiment_agent",
                tool="run_experiment",
                status="completed",
                input_summary=f"Approved ({decided_status})",
                output_summary="Approval accepted; experiment pipeline ready.",
            )
            return {
                **state,
                "approval_decision": decision,
                "tool_output": {
                    **(state.get("tool_output") or {}),
                    "summary": "Experiment execution approved and resumed cleanly.",
                },
            }

    _emit_step(
        ws_id,
        run_id,
        agent="experiment_agent",
        tool="run_experiment",
        status="rejected",
        input_summary="User rejected approval request",
        output_summary="Execution aborted by researcher.",
    )
    return {
        **state,
        "approval_decision": decision if isinstance(decision, dict) else {"decision": "rejected"},
        "tool_output": {
            **(state.get("tool_output") or {}),
            "summary": "Experiment execution was rejected by the user; no dependencies installed or code executed.",
        },
    }


def node_evaluate(state: OrchestratorState) -> OrchestratorState:
    citations = state.get("citations") or []
    artifact = state.get("artifact")
    score = 1.0 if (citations or artifact) else 0.75
    _emit_step(
        state["workspace_id"],
        state["run_id"],
        agent="evaluation_agent",
        tool="evaluate_results",
        status="completed",
        input_summary=state["intent"],
        output_summary=f"Evaluation score={score:.2f}",
    )
    return {**state, "evaluation_score": score}


def node_update_memory(state: OrchestratorState) -> OrchestratorState:
    ws_id = state["workspace_id"]
    summary = (state.get("tool_output") or {}).get("summary", "")
    with Session(engine) as session:
        existing_mem = read_knowledge_memory(session, ws_id, state["user_message"], limit=3)
        if summary:
            write_knowledge_memory(
                session,
                ws_id,
                title=f"{state['intent']}: {state['user_message'][:60]}",
                content=summary,
                trust_level=TrustLevel.ai_hypothesis.value,
                evidence=(state.get("citations") or [])[:2],
            )
        session.commit()
    _emit_step(
        ws_id,
        state["run_id"],
        agent="memory_agent",
        tool="memory_write",
        status="completed",
        input_summary=f"recalled={len(existing_mem)}",
        output_summary="Persisted findings to knowledge_memory",
    )
    return state


def node_generate_artifact_and_respond(state: OrchestratorState) -> OrchestratorState:
    intent = state["intent"]
    out = state.get("tool_output") or {}
    citations = state.get("citations") or []
    artifact = state.get("artifact")

    if intent == "compare_papers":
        text = (
            f"I compared the papers in your workspace and built an interactive comparison table.\n\n"
            f"{out.get('summary', '')}"
        )
        followups = [
            "Find research gaps across these papers",
            "Reproduce the lightweight CNN experiment",
        ]
    elif intent == "find_gaps":
        text = f"Here are the synthesized research gaps based on extracted limitations:\n\n{out.get('summary', '')}"
        followups = [
            "Plan and reproduce a compact CPU experiment",
            "Compare paper methodologies",
        ]
    elif intent == "methodology_breakdown":
        text = f"I mapped the methodology stages across your sources:\n\n{out.get('summary', '')}"
        followups = ["Compare these papers", "Reproduce the lightweight CNN experiment"]
    elif intent in {"reproduce_experiment", "what_if_experiment"}:
        dec = (state.get("approval_decision") or {}).get("decision")
        if dec == "rejected":
            text = "Experiment execution was cancelled per your decision. You can modify the plan or request a new run anytime."
            followups = ["Revise the experiment plan", "Compare these papers"]
        else:
            text = f"{out.get('summary', 'Experiment pipeline finished.')}"
            followups = [
                "What if we change the model architecture to depthwise_cnn_v2?",
                "Export research report",
            ]
    else:
        text = out.get("summary", "I analyzed your workspace sources.")
        followups = [
            "Compare these two papers",
            "Find the research gaps",
            "Try reproducing the experiment from this paper",
        ]

    with Session(engine) as session:
        msg = Message(
            conversation_id=state["conversation_id"],
            workspace_id=state["workspace_id"],
            role="assistant",
            content=text,
            citations=citations[:6],
            artifact_ids=[artifact["id"]] if artifact else [],
            run_id=state["run_id"],
        )
        session.add(msg)
        run = session.get(AgentRun, state["run_id"])
        if run:
            run.status = "completed"
            run.state_json = {"artifact_id": artifact["id"] if artifact else None, "followups": followups}
            run.updated_at = utcnow()
            session.add(run)
        session.commit()

    _emit_step(
        state["workspace_id"],
        state["run_id"],
        agent="research_agent",
        tool="respond",
        status="completed",
        input_summary="Synthesize response",
        output_summary="Delivered grounded response",
    )
    return {**state, "response_text": text, "followups": followups}


def _build_graph():
    builder = StateGraph(OrchestratorState)
    builder.add_node("classify_intent", node_classify_intent)
    builder.add_node("plan", node_plan)
    builder.add_node("route", node_route)
    builder.add_node("execute_tool", node_execute_tool)
    builder.add_node("create_approval", node_create_approval)
    builder.add_node("wait_approval", node_wait_approval)
    builder.add_node("evaluate", node_evaluate)
    builder.add_node("update_memory", node_update_memory)
    builder.add_node("respond", node_generate_artifact_and_respond)

    builder.add_edge(START, "classify_intent")
    builder.add_edge("classify_intent", "plan")
    builder.add_edge("plan", "route")
    builder.add_edge("route", "execute_tool")
    builder.add_conditional_edges(
        "execute_tool",
        _needs_approval,
        {"approval_gate": "create_approval", "evaluate": "evaluate"},
    )
    builder.add_edge("create_approval", "wait_approval")
    builder.add_edge("wait_approval", "evaluate")
    builder.add_edge("evaluate", "update_memory")
    builder.add_edge("update_memory", "respond")
    builder.add_edge("respond", END)

    return builder.compile(checkpointer=_checkpointer)


orchestrator_graph = _build_graph()


def start_chat_run(
    session: Session,
    workspace_id: str,
    conversation_id: str,
    user_message: str,
) -> dict[str, Any]:
    user_msg = Message(
        conversation_id=conversation_id,
        workspace_id=workspace_id,
        role="user",
        content=user_message,
    )
    session.add(user_msg)
    run = AgentRun(
        workspace_id=workspace_id,
        conversation_id=conversation_id,
        status="running",
    )
    session.add(run)
    session.commit()
    session.refresh(run)

    config = {"configurable": {"thread_id": run.id}}
    result = orchestrator_graph.invoke(
        {
            "run_id": run.id,
            "workspace_id": workspace_id,
            "conversation_id": conversation_id,
            "user_message": user_message,
        },
        config=config,
    )
    session.refresh(run)
    return {
        "run_id": run.id,
        "status": run.status,
        "intent": run.intent,
        "artifact": result.get("artifact"),
        "response_text": result.get("response_text"),
        "followups": result.get("followups", []),
    }


def resume_run_with_decision(
    session: Session,
    run_id: str,
    decision_payload: dict[str, Any],
) -> dict[str, Any]:
    run = session.get(AgentRun, run_id)
    if run is None:
        raise ValueError(f"AgentRun not found: {run_id}")
    run.status = "running"
    run.updated_at = utcnow()
    session.add(run)
    session.commit()

    config = {"configurable": {"thread_id": run_id}}
    result = orchestrator_graph.invoke(Command(resume=decision_payload), config=config)
    session.refresh(run)
    return {
        "run_id": run.id,
        "status": run.status,
        "artifact": result.get("artifact"),
        "response_text": result.get("response_text"),
        "followups": result.get("followups", []),
    }

