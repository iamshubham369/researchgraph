"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FlaskConical, Play, Sparkles, Terminal } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useWorkspaceEvents } from "@/hooks/useWorkspaceEvents";

export function ExperimentPanel({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const [liveLogs, setLiveLogs] = useState<string[]>([]);
  const [arch, setArch] = useState("depthwise_cnn_v2");
  const [epochs, setEpochs] = useState("6");
  const [lr, setLr] = useState("0.002");

  useWorkspaceEvents(workspaceId, (eventType, payload) => {
    if (eventType === "experiment_log") {
      const data = (payload.data || payload) as { line?: string };
      if (data.line) {
        setLiveLogs((prev) => [...prev.slice(-80), data.line!]);
      }
    }
  });

  const { data } = useQuery({
    queryKey: ["experiments", workspaceId],
    queryFn: () => api.listExperiments(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const { data: approvals = [] } = useQuery({
    queryKey: ["approvals", workspaceId],
    queryFn: () => api.listApprovals(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const experiments = data?.experiments ?? [];
  const runs = data?.runs ?? [];
  const memory = data?.memory ?? [];
  const fixApprovals = approvals.filter(
    (a) => a.status === "pending" && a.action === "apply_experiment_fix_and_rerun"
  );

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["experiments", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["approvals", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["graph", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["artifacts", workspaceId] });
  };

  const runBaseMut = useMutation({
    mutationFn: () => {
      setLiveLogs([]);
      return api.runExperiment(workspaceId, {
        name: "MobileNet Tiny Baseline",
        architecture: "mobilenet_tiny",
        epochs: 5,
        learning_rate: 0.005,
      });
    },
    onSuccess: (res) => {
      refresh();
      if (res.status === "awaiting_fix_approval") {
        toast.warning("Isolated venv missing dependency — approval requested to apply fix");
      } else {
        toast.success("Experiment completed");
      }
    },
    onError: (e) => toast.error(e.message),
  });

  const whatIfMut = useMutation({
    mutationFn: (parentId: string) => {
      setLiveLogs([]);
      return api.runWhatIf(workspaceId, parentId, {
        name: `What-If: ${arch}`,
        architecture: arch,
        epochs: Number(epochs) || 6,
        learning_rate: Number(lr) || 0.002,
      });
    },
    onSuccess: (res) => {
      refresh();
      if (res.reused_memory_id) {
        toast.info("Reused stored fix from experiment memory!");
      }
    },
    onError: (e) => toast.error(e.message),
  });

  const decideFixMut = useMutation({
    mutationFn: (approvalId: string) => api.decideApproval(approvalId, { decision: "approved" }),
    onSuccess: () => {
      refresh();
      toast.success("Fix approved and experiment completed");
    },
    onError: (e) => toast.error(e.message),
  });

  const chartRows = experiments
    .map((exp) => {
      const r = runs.find((run) => run.experiment_id === exp.id && run.status === "completed");
      if (!r || !r.metrics) return null;
      return {
        name: exp.name,
        accuracy: Number(r.metrics.accuracy ?? 0),
        macro_f1: Number(r.metrics.macro_f1 ?? 0),
        latency_ms: Number(r.metrics.cpu_latency_ms ?? 0),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="rounded-[12px] border border-sage-support bg-ivory p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-sm font-medium text-forest-deep">
              Sandboxed Experiment Runner
            </h3>
            <p className="text-[11px] text-forest-muted">
              Isolated uv venv · 180s timeout · 1024 MB cap · network disabled
            </p>
          </div>
          <button
            type="button"
            disabled={runBaseMut.isPending}
            onClick={() => runBaseMut.mutate()}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-forest-muted px-3 py-1.5 text-xs font-medium text-ivory hover:bg-forest-deep disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Run baseline CNN</span>
          </button>
        </div>

        {/* What-If launcher */}
        {experiments.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-sage-support/70 pt-3 text-xs">
            <Sparkles className="h-3.5 w-3.5 text-forest-muted" />
            <span className="font-medium text-forest-deep">What-if rerun:</span>
            <select
              value={arch}
              onChange={(e) => setArch(e.target.value)}
              aria-label="What-if architecture"
              className="rounded-[8px] border border-sage-support bg-ivory px-2 py-1 text-xs"
            >
              <option value="depthwise_cnn_v2">depthwise_cnn_v2</option>
              <option value="mobilenet_tiny">mobilenet_tiny</option>
            </select>
            <input
              type="number"
              value={epochs}
              onChange={(e) => setEpochs(e.target.value)}
              aria-label="Epochs"
              className="w-16 rounded-[8px] border border-sage-support bg-ivory px-2 py-1 text-xs"
            />
            <input
              type="text"
              value={lr}
              onChange={(e) => setLr(e.target.value)}
              aria-label="Learning rate"
              className="w-20 rounded-[8px] border border-sage-support bg-ivory px-2 py-1 text-xs"
            />
            <button
              type="button"
              disabled={whatIfMut.isPending}
              onClick={() => whatIfMut.mutate(experiments[0].id)}
              className="rounded-[8px] border border-sage-support bg-sage-pale px-2.5 py-1 text-xs font-medium text-forest-deep hover:bg-sage-support"
            >
              Run what-if
            </button>
          </div>
        )}
      </div>

      {/* Pending fix approvals */}
      {fixApprovals.map((apr) => (
        <div
          key={apr.id}
          className="rounded-[12px] border border-ochre bg-ivory p-3.5 text-xs"
        >
          <div className="font-serif text-sm font-medium text-forest-deep">
            Fix Approval Required
          </div>
          <p className="mt-1 text-forest-deep/85">{apr.risk_note}</p>
          <code className="mt-1.5 block rounded bg-sage-pale/60 p-2 font-mono text-[11px]">
            {apr.command_preview}
          </code>
          <button
            type="button"
            disabled={decideFixMut.isPending}
            onClick={() => decideFixMut.mutate(apr.id)}
            className="mt-2.5 inline-flex items-center gap-1 rounded-[8px] bg-forest-muted px-3 py-1.5 text-xs font-medium text-ivory"
          >
            <Check className="h-3.5 w-3.5" /> Approve fix & rerun
          </button>
        </div>
      ))}

      {/* Side-by-side results & chart */}
      {chartRows.length > 0 && (
        <div className="rounded-[12px] border border-sage-support bg-ivory p-3.5 space-y-3">
          <div className="flex items-center gap-1.5 font-serif text-sm font-medium text-forest-deep">
            <FlaskConical className="h-4 w-4 text-forest-muted" />
            <span>Reproduced Results vs Paper Baseline (0.915)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-sage-support text-[11px] text-forest-muted">
                <tr>
                  <th className="py-1.5 pr-3">Experiment</th>
                  <th className="py-1.5 pr-3">Accuracy</th>
                  <th className="py-1.5 pr-3">Macro F1</th>
                  <th className="py-1.5">Latency (ms)</th>
                </tr>
              </thead>
              <tbody>
                {chartRows.map((row, idx) => (
                  <tr key={idx} className="border-b border-sage-support/60">
                    <td className="py-1.5 pr-3 font-medium">{row.name}</td>
                    <td className="py-1.5 pr-3">{row.accuracy.toFixed(3)}</td>
                    <td className="py-1.5 pr-3">{row.macro_f1.toFixed(3)}</td>
                    <td className="py-1.5">{row.latency_ms}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#D7DFD2" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#29372E" }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 10, fill: "#29372E" }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="accuracy" fill="#526B58" name="Accuracy" />
                <Bar dataKey="macro_f1" fill="#8EA392" name="Macro F1" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Streaming Logs & Memory */}
      <div className="rounded-[12px] border border-sage-support bg-ivory p-3.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-forest-muted">
          <Terminal className="h-3.5 w-3.5" />
          <span>Execution Logs</span>
        </div>
        <pre className="max-h-40 overflow-y-auto rounded-[8px] bg-forest-deep p-2.5 font-mono text-[11px] text-ivory">
          {liveLogs.length > 0
            ? liveLogs.join("\n")
            : runs[0]?.error_message || (runs[0]?.metrics ? JSON.stringify(runs[0].metrics, null, 2) : "No logs yet.")}
        </pre>

        {memory.length > 0 && (
          <div className="mt-3 border-t border-sage-support pt-2.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-forest-muted">
              Experiment Memory ({memory.length})
            </div>
            <ul className="mt-1.5 space-y-1 text-xs">
              {memory.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between rounded-[6px] border border-sage-support bg-sage-pale/40 px-2.5 py-1.5"
                >
                  <span>
                    <code className="font-mono text-[11px]">{m.error_signature}</code> → {m.fix}
                  </span>
                  <span className="text-[11px] text-forest-muted">
                    reused {m.reused_count}×
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

