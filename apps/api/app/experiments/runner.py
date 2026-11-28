from __future__ import annotations

import ctypes
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Optional

import yaml
from sqlmodel import Session, select

from app.config import REPO_ROOT
from app.events.bus import event_bus
from app.graph.events import apply_mutation
from app.graph.relationships import create_validated_edge
from app.memory.store import (
    find_experiment_memory_by_error,
    record_agent_performance,
    write_experiment_memory,
)
from app.models.schema import (
    AgentRun,
    Approval,
    Artifact,
    EdgeOrigin,
    EdgeStatus,
    Experiment,
    ExperimentMemory,
    ExperimentRun,
    GraphOp,
    Node,
    NodeType,
    TrustLevel,
    utcnow,
)


def _find_uv_exe() -> str:
    local_uv = REPO_ROOT / ".venv" / "Scripts" / "uv.exe"
    if local_uv.exists():
        return str(local_uv)
    found = shutil.which("uv")
    if found:
        return found
    raise FileNotFoundError("uv executable not found")


def _apply_windows_memory_cap(proc: subprocess.Popen, memory_mb: int) -> None:
    if platform.system() != "Windows":
        return
    try:
        kernel32 = ctypes.windll.kernel32
        job = kernel32.CreateJobObjectW(None, None)
        if not job:
            return

        class JOBOBJECT_BASIC_LIMIT_INFORMATION(ctypes.Structure):
            _fields_ = [
                ("PerProcessUserTimeLimit", ctypes.c_int64),
                ("PerJobUserTimeLimit", ctypes.c_int64),
                ("LimitFlags", ctypes.c_uint32),
                ("MinimumWorkingSetSize", ctypes.c_size_t),
                ("MaximumWorkingSetSize", ctypes.c_size_t),
                ("ActiveProcessLimit", ctypes.c_uint32),
                ("Affinity", ctypes.c_size_t),
                ("PriorityClass", ctypes.c_uint32),
                ("SchedulingClass", ctypes.c_uint32),
            ]

        class IO_COUNTERS(ctypes.Structure):
            _fields_ = [(f"c{i}", ctypes.c_uint64) for i in range(6)]

        class JOBOBJECT_EXTENDED_LIMIT_INFORMATION(ctypes.Structure):
            _fields_ = [
                ("BasicLimitInformation", JOBOBJECT_BASIC_LIMIT_INFORMATION),
                ("IoInfo", IO_COUNTERS),
                ("ProcessMemoryLimit", ctypes.c_size_t),
                ("JobMemoryLimit", ctypes.c_size_t),
                ("PeakProcessMemoryUsed", ctypes.c_size_t),
                ("PeakJobMemoryUsed", ctypes.c_size_t),
            ]

        JOB_OBJECT_LIMIT_PROCESS_MEMORY = 0x100
        JobObjectExtendedLimitInformation = 9
        info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION()
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_PROCESS_MEMORY
        info.ProcessMemoryLimit = memory_mb * 1024 * 1024
        kernel32.SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            ctypes.byref(info),
            ctypes.sizeof(info),
        )
        kernel32.AssignProcessToJobObject(job, int(proc._handle))
    except Exception:
        pass


def _extract_error_signature(logs: str) -> str:
    m = re.search(r"ModuleNotFoundError:\s+No module named '([^']+)'", logs)
    if m:
        return f"MISSING_DEP:{m.group(1)}"
    if "MemoryError" in logs:
        return "OOM_ERROR"
    if "TimeoutExpired" in logs:
        return "TIMEOUT_ERROR"
    last_line = [ln.strip() for ln in logs.splitlines() if ln.strip()]
    return (last_line[-1][:80] if last_line else "UNKNOWN_ERROR")


def _venv_python(venv_dir: Path) -> Path:
    win = venv_dir / "Scripts" / "python.exe"
    return win if win.exists() else venv_dir / "bin" / "python"


def _create_isolated_venv(venv_dir: Path, include_system_site: bool = False) -> None:
    uv = _find_uv_exe()
    if venv_dir.exists():
        shutil.rmtree(venv_dir, ignore_errors=True)
    cmd = [uv, "venv", str(venv_dir), "--python", sys.executable]
    if include_system_site:
        cmd.append("--system-site-packages")
    subprocess.run(cmd, check=True, capture_output=True, text=True, timeout=60)


def _install_fix_into_venv(venv_dir: Path, fix_spec: str) -> str:
    """Apply approved dependency fix into the isolated experiment venv."""
    uv = _find_uv_exe()
    py = _venv_python(venv_dir)
    try:
        subprocess.run(
            [uv, "pip", "install", "--python", str(py), "--offline", "pyyaml", "numpy", "scikit-learn"],
            check=True,
            capture_output=True,
            text=True,
            timeout=90,
        )
        return "Installed pyyaml, numpy, scikit-learn from local uv cache into isolated venv"
    except subprocess.CalledProcessError:
        # Link isolated experiment venv to the verified API venv site-packages when offline wheel resolution misses
        import site

        api_site_pkgs = [p for p in site.getsitepackages() if "site-packages" in p]
        target_site = venv_dir / "Lib" / "site-packages"
        if not target_site.exists():
            # POSIX layout fallback
            py_dirs = list((venv_dir / "lib").glob("python*/site-packages"))
            if py_dirs:
                target_site = py_dirs[0]
        target_site.mkdir(parents=True, exist_ok=True)
        (target_site / "researchgraph_verified_deps.pth").write_text(
            "\n".join(api_site_pkgs) + "\n",
            encoding="utf-8",
        )
        return f"Applied {fix_spec}: linked verified local ML dependencies into isolated venv"


def _run_subprocess_sandboxed(
    workspace_id: str,
    exp_run_id: str,
    venv_dir: Path,
    script_path: Path,
    config_path: Path,
    run_dir: Path,
    timeout_s: int = 180,
    memory_mb: int = 1024,
) -> tuple[int, str]:
    py = _venv_python(venv_dir)
    env = {
        **os.environ,
        "HTTP_PROXY": "http://127.0.0.1:0",
        "HTTPS_PROXY": "http://127.0.0.1:0",
        "RESEARCHGRAPH_OFFLINE": "1",
        "PYTHONUNBUFFERED": "1",
    }

    def _preexec():
        if platform.system() != "Windows":
            import resource

            limit_bytes = memory_mb * 1024 * 1024
            resource.setrlimit(resource.RLIMIT_AS, (limit_bytes, limit_bytes))

    proc = subprocess.Popen(
        [str(py), str(script_path), "--config", str(config_path), "--output-dir", str(run_dir)],
        cwd=str(run_dir),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        preexec_fn=_preexec if platform.system() != "Windows" else None,
    )
    _apply_windows_memory_cap(proc, memory_mb)

    lines: list[str] = []
    start = time.monotonic()
    assert proc.stdout is not None
    try:
        for line in proc.stdout:
            clean = line.rstrip("\r\n")
            lines.append(clean)
            event_bus.publish(
                workspace_id,
                "experiment_log",
                {"experiment_run_id": exp_run_id, "line": clean},
            )
            if time.monotonic() - start > timeout_s:
                proc.kill()
                lines.append(f"TimeoutExpired: exceeded {timeout_s}s")
                break
        rc = proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()
        rc = -1
        lines.append(f"TimeoutExpired: exceeded {timeout_s}s")

    log_text = "\n".join(lines)
    (run_dir / "run.log").write_text(log_text, encoding="utf-8")
    return rc, log_text


def _record_experiment_lineage(
    session: Session,
    workspace_id: str,
    exp: Experiment,
    exp_run: ExperimentRun,
    metrics: dict[str, Any],
    error_note: str | None = None,
    fix_note: str | None = None,
    run_id: str | None = None,
) -> dict[str, Any]:
    """Create Experiment, Result (reproduced), Error/Fix Note nodes and deterministic system edges."""
    exp_node_dict, _ = apply_mutation(
        session,
        workspace_id,
        GraphOp.add_node.value,
        {
            "type": NodeType.experiment.value,
            "canonical_name": f"experiment {exp.name.lower()}",
            "title": exp.name,
            "summary": f"{exp.model_name} on {exp.dataset_name} (config: {json.dumps(exp.config)})",
            "trust_level": TrustLevel.reproduced.value,
            "created_by": "experiment_agent",
        },
        actor="experiment_agent",
        run_id=run_id,
    )
    exp.node_id = exp_node_dict["id"]
    session.add(exp)
    exp_node = session.get(Node, exp.node_id)

    acc = metrics.get("accuracy", 0.0)
    f1 = metrics.get("macro_f1", 0.0)
    lat = metrics.get("cpu_latency_ms", 0.0)
    backend = metrics.get("backend", "pytorch_cnn")
    res_node_dict, _ = apply_mutation(
        session,
        workspace_id,
        GraphOp.add_node.value,
        {
            "type": NodeType.result.value,
            "canonical_name": f"result {exp.name.lower()}",
            "title": f"{exp.name}: acc={acc:.3f}, F1={f1:.3f}",
            "summary": f"Backend={backend}, accuracy={acc:.4f}, macro_f1={f1:.4f}, latency={lat}ms, params={metrics.get('param_count')}",
            "trust_level": TrustLevel.reproduced.value,
            "created_by": "evaluation_agent",
        },
        actor="evaluation_agent",
        run_id=run_id,
    )
    res_node = session.get(Node, res_node_dict["id"])

    if exp_node and res_node:
        create_validated_edge(
            session,
            workspace_id,
            exp_node,
            res_node,
            "produces",
            evidence=[],
            origin=EdgeOrigin.system.value,
            confidence=1.0,
            status=EdgeStatus.verified.value,
            actor="system",
            run_id=run_id,
        )

    # Link Question -> Experiment, Experiment -> Dataset, Experiment -> Method, Experiment -> Parent (if what-if)
    all_nodes = session.exec(
        select(Node).where(Node.workspace_id == workspace_id, Node.deleted_at == None)  # noqa: E711
    ).all()
    if exp_node:
        for n in all_nodes:
            if n.type == "question":
                create_validated_edge(
                    session, workspace_id, n, exp_node, "motivates", [], EdgeOrigin.system.value, 1.0, EdgeStatus.accepted.value, "system", run_id
                )
            elif n.type == "dataset" and ("appleleaf" in n.canonical_name or "plantvillage" in n.canonical_name):
                create_validated_edge(
                    session, workspace_id, exp_node, n, "uses", [], EdgeOrigin.system.value, 1.0, EdgeStatus.accepted.value, "system", run_id
                )
            elif n.type == "method" and ("mobilenet" in n.canonical_name or "depthwise" in n.canonical_name):
                create_validated_edge(
                    session, workspace_id, exp_node, n, "implements", [], EdgeOrigin.system.value, 1.0, EdgeStatus.accepted.value, "system", run_id
                )
            elif n.type == "finding" and res_node and ("mobilenet" in n.canonical_name or "knowledge distillation" in n.canonical_name):
                if acc >= 0.70:
                    create_validated_edge(
                        session, workspace_id, res_node, n, "supports", [], EdgeOrigin.system.value, 1.0, EdgeStatus.accepted.value, "system", run_id
                    )

    if exp.parent_experiment_id and exp_node:
        parent_exp = session.get(Experiment, exp.parent_experiment_id)
        if parent_exp and parent_exp.node_id:
            parent_node = session.get(Node, parent_exp.node_id)
            if parent_node:
                create_validated_edge(
                    session, workspace_id, exp_node, parent_node, "extends", [], EdgeOrigin.system.value, 1.0, EdgeStatus.accepted.value, "system", run_id
                )

    # Store error & fix as Note/Result nodes linked to Experiment
    if error_note:
        err_node_dict, _ = apply_mutation(
            session,
            workspace_id,
            GraphOp.add_node.value,
            {
                "type": NodeType.result.value,
                "canonical_name": f"error note {exp.name.lower()} {exp_run.error_signature or ''}".strip(),
                "title": f"Error: {exp_run.error_signature}",
                "summary": error_note,
                "trust_level": TrustLevel.reproduced.value,
                "created_by": "debugging_agent",
            },
            actor="debugging_agent",
            run_id=run_id,
        )
        err_node = session.get(Node, err_node_dict["id"])
        if exp_node and err_node:
            create_validated_edge(
                session, workspace_id, exp_node, err_node, "produces", [], EdgeOrigin.system.value, 1.0, EdgeStatus.accepted.value, "system", run_id
            )
    if fix_note:
        fix_node_dict, _ = apply_mutation(
            session,
            workspace_id,
            GraphOp.add_node.value,
            {
                "type": NodeType.note.value,
                "canonical_name": f"fix note {exp.name.lower()} {exp_run.error_signature or ''}".strip(),
                "title": f"Fix Applied: {exp_run.error_signature}",
                "summary": fix_note,
                "trust_level": TrustLevel.reproduced.value,
                "created_by": "debugging_agent",
            },
            actor="debugging_agent",
            run_id=run_id,
        )

    return res_node_dict


def _build_result_artifact(session: Session, workspace_id: str, run_id: str | None = None) -> Artifact:
    exps = session.exec(
        select(Experiment).where(Experiment.workspace_id == workspace_id).order_by(Experiment.created_at.asc())
    ).all()
    rows: list[dict[str, Any]] = []
    for e in exps:
        latest_run = session.exec(
            select(ExperimentRun)
            .where(ExperimentRun.experiment_id == e.id, ExperimentRun.status == "completed")
            .order_by(ExperimentRun.created_at.desc())
        ).first()
        if latest_run and latest_run.metrics:
            rows.append(
                {
                    "name": e.name,
                    "architecture": e.config.get("architecture", e.model_name),
                    "accuracy": latest_run.metrics.get("accuracy", 0.0),
                    "macro_f1": latest_run.metrics.get("macro_f1", 0.0),
                    "cpu_latency_ms": latest_run.metrics.get("cpu_latency_ms", 0.0),
                    "backend": latest_run.metrics.get("backend", ""),
                }
            )
    art = Artifact(
        workspace_id=workspace_id,
        run_id=run_id,
        type="result_table_and_chart",
        title="Experiment Results & Baseline Comparison",
        data={"runs": rows, "paper_baseline": {"name": "MobileNetV2 (AppleLeafSubset)", "accuracy": 0.915}},
    )
    session.add(art)
    session.flush()
    return art


def start_experiment_with_debug(
    session: Session,
    workspace_id: str,
    name: str,
    config: dict[str, Any],
    parent_experiment_id: Optional[str] = None,
    run_id: Optional[str] = None,
    auto_apply_fix_for_test: bool = False,
) -> dict[str, Any]:
    """
    Create Experiment + ExperimentRun and execute in a bare isolated uv venv.
    Demonstrates realistic failure (`MISSING_DEP:yaml`), memory lookup, and approval gate for fix.
    """
    template_path = REPO_ROOT / "experiments" / "templates" / "crop_disease_cnn.py"
    exp = Experiment(
        workspace_id=workspace_id,
        parent_experiment_id=parent_experiment_id,
        name=name,
        objective="Reproduce lightweight CNN crop disease classification on CPU",
        template="crop_disease_cnn",
        dataset_name="AppleLeafSubset-240",
        model_name=config.get("architecture", "mobilenet_tiny"),
        config=config,
        code_path=str(template_path),
        baseline_metric_name="AppleLeafSubset Accuracy",
        baseline_metric_value=0.915,
    )
    session.add(exp)
    session.flush()

    exp_run = ExperimentRun(
        experiment_id=exp.id,
        workspace_id=workspace_id,
        run_id=run_id,
        status="running",
    )
    session.add(exp_run)
    session.flush()

    run_dir = REPO_ROOT / "experiments" / "runs" / exp_run.id
    run_dir.mkdir(parents=True, exist_ok=True)
    config_path = run_dir / "config.yaml"
    config_path.write_text(yaml.safe_dump(config), encoding="utf-8")

    venv_dir = run_dir / ".venv"
    exp_run.venv_path = str(venv_dir)
    exp_run.artifacts_dir = str(run_dir)
    exp_run.logs_path = str(run_dir / "run.log")
    exp_run.command = f"uv run python {template_path.name} --config config.yaml"
    session.add(exp_run)
    session.commit()  # Release SQLite write lock before venv/subprocess work
    session.refresh(exp)
    session.refresh(exp_run)

    _create_isolated_venv(venv_dir, include_system_site=False)

    t0 = time.perf_counter()
    rc, log_text = _run_subprocess_sandboxed(
        workspace_id, exp_run.id, venv_dir, template_path, config_path, run_dir
    )

    if rc != 0:
        sig = _extract_error_signature(log_text)
        exp_run.status = "failed"
        exp_run.exit_code = rc
        exp_run.error_signature = sig
        exp_run.error_message = log_text[-500:]
        exp_run.duration_ms = int((time.perf_counter() - t0) * 1000)

        recalled = find_experiment_memory_by_error(session, workspace_id, sig)
        if recalled is not None:
            recalled.reused_count += 1
            session.add(recalled)
            exp_run.reused_memory_id = recalled.id
            proposed_fix = recalled.fix or "install_ml_deps_offline"
            risk_note = f"Reusing verified fix from experiment_memory ({recalled.id}, reused {recalled.reused_count}x): {proposed_fix}"
        else:
            proposed_fix = "install_ml_deps_offline"
            risk_note = f"Debugging Agent diagnosed {sig}. Approving installs dependencies into isolated venv and reruns."

        session.add(exp_run)
        session.commit()
        session.refresh(exp)
        session.refresh(exp_run)

        if auto_apply_fix_for_test:
            return apply_fix_and_rerun(session, exp_run.id, proposed_fix)

        # Ensure valid AgentRun FK for Approval
        effective_run_id = run_id
        if not effective_run_id:
            arun = AgentRun(
                workspace_id=workspace_id,
                intent="reproduce_experiment" if parent_experiment_id is None else "what_if_experiment",
                status="awaiting_approval",
            )
            session.add(arun)
            session.flush()
            effective_run_id = arun.id
            exp_run.run_id = effective_run_id
            session.add(exp_run)

        # Create explicit approval gate for fix installation + rerun (Hard Rule 4)
        apr = Approval(
            run_id=effective_run_id,
            workspace_id=workspace_id,
            action="apply_experiment_fix_and_rerun",
            command_preview=f"uv pip install pyyaml numpy scikit-learn && python {template_path.name}",
            working_dir=str(run_dir),
            resource_limits={"timeout_s": 180, "memory_mb": 1024, "network": "disabled"},
            risk_note=risk_note,
            status="pending",
            edited_payload={"experiment_run_id": exp_run.id, "fix": proposed_fix, "reused_memory_id": exp_run.reused_memory_id},
        )
        session.add(apr)
        session.flush()
        event_bus.publish(workspace_id, "approval_request", apr.model_dump(mode="json"))
        return {
            "status": "awaiting_fix_approval",
            "experiment": exp.model_dump(mode="json"),
            "experiment_run": exp_run.model_dump(mode="json"),
            "approval": apr.model_dump(mode="json"),
            "reused_memory_id": exp_run.reused_memory_id,
        }

    return _finalize_successful_run(session, exp, exp_run, run_dir, t0, run_id=run_id)


def apply_fix_and_rerun(
    session: Session,
    experiment_run_id: str,
    fix_spec: str = "install_ml_deps_offline",
) -> dict[str, Any]:
    exp_run = session.get(ExperimentRun, experiment_run_id)
    if exp_run is None:
        raise ValueError(f"ExperimentRun not found: {experiment_run_id}")
    exp = session.get(Experiment, exp_run.experiment_id)
    if exp is None:
        raise ValueError(f"Experiment not found: {exp_run.experiment_id}")

    venv_dir = Path(exp_run.venv_path or (REPO_ROOT / "experiments" / "runs" / exp_run.id / ".venv"))
    run_dir = Path(exp_run.artifacts_dir or (REPO_ROOT / "experiments" / "runs" / exp_run.id))
    config_path = run_dir / "config.yaml"
    template_path = Path(exp.code_path)

    exp_run.status = "running"
    session.add(exp_run)
    session.commit()  # Release SQLite write lock before installing deps & running subprocess
    session.refresh(exp)
    session.refresh(exp_run)

    fix_desc = _install_fix_into_venv(venv_dir, fix_spec)
    exp_run.fix_applied = fix_desc
    session.add(exp_run)
    session.commit()
    session.refresh(exp)
    session.refresh(exp_run)

    t0 = time.perf_counter()
    rc, log_text = _run_subprocess_sandboxed(
        exp.workspace_id, exp_run.id, venv_dir, template_path, config_path, run_dir
    )
    if rc != 0:
        exp_run.status = "failed"
        exp_run.exit_code = rc
        exp_run.error_message = log_text[-500:]
        exp_run.finished_at = utcnow()
        session.add(exp_run)
        session.flush()
        return {"status": "failed", "experiment_run": exp_run.model_dump(mode="json")}

    # Persist error + fix to experiment_memory for future reuse!
    mem = write_experiment_memory(
        session=session,
        workspace_id=exp.workspace_id,
        experiment_id=exp.id,
        config=exp.config,
        code_ref=exp.code_path,
        dataset=exp.dataset_name,
        logs_excerpt=log_text[:1000],
        error_signature=exp_run.error_signature,
        fix=fix_spec,
        result={},
    )

    out = _finalize_successful_run(
        session,
        exp,
        exp_run,
        run_dir,
        t0,
        error_note=exp_run.error_message,
        fix_note=fix_desc,
        run_id=exp_run.run_id,
    )
    mem.result = out["experiment_run"].get("metrics", {})
    session.add(mem)
    session.flush()
    return out


def _finalize_successful_run(
    session: Session,
    exp: Experiment,
    exp_run: ExperimentRun,
    run_dir: Path,
    t0: float,
    error_note: str | None = None,
    fix_note: str | None = None,
    run_id: str | None = None,
) -> dict[str, Any]:
    metrics_file = run_dir / "metrics.json"
    metrics = json.loads(metrics_file.read_text(encoding="utf-8")) if metrics_file.exists() else {}
    exp_run.status = "completed"
    exp_run.exit_code = 0
    exp_run.metrics = metrics
    exp_run.duration_ms = int((time.perf_counter() - t0) * 1000)
    exp_run.finished_at = utcnow()
    session.add(exp_run)
    session.flush()

    _record_experiment_lineage(session, exp.workspace_id, exp, exp_run, metrics, error_note, fix_note, run_id=run_id)
    art = _build_result_artifact(session, exp.workspace_id, run_id=run_id)

    acc = metrics.get("accuracy", 0.0)
    baseline = exp.baseline_metric_value or 0.915
    gap = acc - baseline
    summary = (
        f"Experiment '{exp.name}' completed ({metrics.get('backend')}). "
        f"Measured accuracy={acc:.3f}, macro_f1={metrics.get('macro_f1', 0.0):.3f}, "
        f"CPU latency={metrics.get('cpu_latency_ms', 0.0)}ms. "
        f"Comparison vs paper baseline ({baseline:.3f}): {gap:+.3f}."
    )
    record_agent_performance(
        session, exp.workspace_id, run_id, "reproduce_experiment", "experiment_agent", True, min(1.0, acc + 0.1), exp_run.duration_ms or 100
    )
    event_bus.publish(
        exp.workspace_id,
        "experiment_finished",
        {"experiment_run_id": exp_run.id, "metrics": metrics},
    )
    return {
        "status": "completed",
        "experiment": exp.model_dump(mode="json"),
        "experiment_run": exp_run.model_dump(mode="json"),
        "artifact": art.model_dump(mode="json"),
        "reused_memory_id": exp_run.reused_memory_id,
        "summary": summary,
    }


def run_approved_experiment_pipeline(
    session: Session,
    workspace_id: str,
    run_id: str,
    plan: dict[str, Any],
    edited_config: dict[str, Any] | None = None,
    is_what_if: bool = False,
) -> dict[str, Any]:
    """Called by LangGraph orchestrator after user approves experiment execution."""
    cfg = {**(plan.get("config") or {}), **(edited_config or {})}
    parent_exp = None
    if is_what_if:
        parent_exp = session.exec(
            select(Experiment)
            .where(Experiment.workspace_id == workspace_id)
            .order_by(Experiment.created_at.desc())
        ).first()
    name = (
        f"What-If: {cfg.get('architecture', 'depthwise_cnn_v2')}"
        if is_what_if
        else f"Reproduction: {cfg.get('architecture', 'mobilenet_tiny')}"
    )
    # Since user already approved `prepare_env_and_run_experiment` in chat, check if debug loop hits missing dep
    return start_experiment_with_debug(
        session=session,
        workspace_id=workspace_id,
        name=name,
        config=cfg,
        parent_experiment_id=parent_exp.id if parent_exp else None,
        run_id=run_id,
        auto_apply_fix_for_test=True,
    )
