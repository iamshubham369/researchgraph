"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FlaskConical, History, Play, Sparkles, Terminal } from "lucide-react";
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
import { cn } from "@/lib/utils";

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
    <div className="space-y-5">
      {/* Controls */}
      <div className="rounded-[16px] border border-sage-support bg-cream p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[24px] font-bold text-forest-deep">
              Sandboxed Experiment Runner
            </h2>
            <p className="mt-0.5 text-[15px] text-forest-muted">
              Isolated uv venv · 180s timeout · 1024 MB memory cap · network disabled
            </p>
          </div>
          <button
            type="button"
            disabled={runBaseMut.isPending}
            onClick={() => runBaseMut.mutate()}
            className="inline-flex items-center gap-2 rounded-[10px] bg-forest-deep px-5 py-2.5 text-[15px] font-bold text-ivory shadow-sm hover:bg-forest-muted disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            <span>Run baseline CNN</span>
          </button>
        </div>

        {/* What-If launcher */}
        {experiments.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-sage-support/70 pt-4 text-[15px]">
            <div className="flex items-center gap-1.5 font-bold text-forest-deep">
              <Sparkles className="h-4 w-4 text-forest-muted" />
              <span>What-if rerun:</span>
            </div>
            <select
              value={arch}
              onChange={(e) => setArch(e.target.value)}
              aria-label="What-if architecture"
              className="h-10 rounded-[10px] border border-sage-support bg-ivory px-3 text-[15px] text-forest-deep"
            >
              <option value="depthwise_cnn_v2">depthwise_cnn_v2</option>
              <option value="mobilenet_tiny">mobilenet_tiny</option>
            </select>
            <input
              type="number"
              value={epochs}
              onChange={(e) => setEpochs(e.target.value)}
              aria-label="Epochs"
              className="h-10 w-20 rounded-[10px] border border-sage-support bg-ivory px-3 text-[15px] text-forest-deep"
            />
            <input
              type="text"
              value={lr}
              onChange={(e) => setLr(e.target.value)}
              aria-label="Learning rate"
              className="h-10 w-24 rounded-[10px] border border-sage-support bg-ivory px-3 text-[15px] text-forest-deep"
            />
            <button
              type="button"
              disabled={whatIfMut.isPending}
              onClick={() => whatIfMut.mutate(experiments[0].id)}
              className="h-10 rounded-[10px] border border-sage-support bg-sage-pale px-4 text-[15px] font-bold text-forest-deep hover:bg-sage-support disabled:opacity-50"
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
          className="rounded-[16px] border border-ochre bg-cream p-5 shadow-float"
        >
          <div className="text-[20px] font-bold text-forest-deep">
            Fix Approval Required
          </div>
          <p className="mt-1.5 text-[16px] text-forest-deep/85">{apr.risk_note}</p>
          <code className="mt-2.5 block rounded-[10px] border border-sage-support bg-sage-pale/60 p-3 text-[15px] text-forest-deep">
            {apr.command_preview}
          </code>
          <button
            type="button"
            disabled={decideFixMut.isPending}
            onClick={() => decideFixMut.mutate(apr.id)}
            className="mt-3.5 inline-flex items-center gap-2 rounded-[10px] bg-forest-deep px-4 py-2 text-[15px] font-bold text-ivory hover:bg-forest-muted"
          >
            <Check className="h-4 w-4" /> Approve fix & rerun
          </button>
        </div>
      ))}

      {/* Experiment Cards (Name, Status, Configuration, Results) */}
      {experiments.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {experiments.map((exp) => {
            const expRuns = runs.filter((r) => r.experiment_id === exp.id);
            const latest = expRuns[0];
            return (
              <div
                key={exp.id}
                className="rounded-[16px] border border-sage-support bg-cream p-5 shadow-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[20px] font-bold text-forest-deep">{exp.name}</h3>
                    <p className="mt-0.5 text-[14px] text-forest-muted">
                      {expRuns.length} {expRuns.length === 1 ? "run" : "runs"} recorded
                    </p>
                  </div>
                  <span
                    className={cn(
                      "rounded-full border px-3 py-0.5 text-[14px] font-bold capitalize",
                      latest?.status === "completed"
                        ? "border-forest-muted/40 bg-sage-pale text-forest-deep"
                        : latest?.status === "failed"
                        ? "border-clay/50 bg-[#FAF0ED] text-clay"
                        : "border-ochre/60 bg-ochre/15 text-forest-deep"
                    )}
                  >
                    {latest?.status ?? "pending"}
                  </span>
                </div>

                {exp.config && (
                  <div className="mt-3 rounded-[10px] border border-sage-support bg-ivory p-3 text-[14px] text-forest-deep">
                    <span className="font-bold text-forest-muted">Configuration: </span>
                    <code>{JSON.stringify(exp.config)}</code>
                  </div>
                )}

                {latest?.metrics && (
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-[8px] border border-sage-support bg-sage-pale/50 p-2">
                      <div className="text-[14px] text-forest-muted">Accuracy</div>
                      <div className="text-[18px] font-bold text-forest-deep">
                        {Number(latest.metrics.accuracy ?? 0).toFixed(3)}
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-sage-support bg-sage-pale/50 p-2">
                      <div className="text-[14px] text-forest-muted">Macro F1</div>
                      <div className="text-[18px] font-bold text-forest-deep">
                        {Number(latest.metrics.macro_f1 ?? 0).toFixed(3)}
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-sage-support bg-sage-pale/50 p-2">
                      <div className="text-[14px] text-forest-muted">Latency</div>
                      <div className="text-[18px] font-bold text-forest-deep">
                        {Number(latest.metrics.cpu_latency_ms ?? 0)} ms
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Side-by-side results & chart */}
      {chartRows.length > 0 && (
        <div className="space-y-4 rounded-[16px] border border-sage-support bg-cream p-6 shadow-card">
          <div className="flex items-center gap-2 text-[22px] font-bold text-forest-deep">
            <FlaskConical className="h-5 w-5 text-forest-muted" />
            <span>Reproduced Results vs Paper Baseline (0.915)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[16px]">
              <thead className="border-b border-sage-support text-[15px] font-bold text-forest-muted">
                <tr>
                  <th className="py-2 pr-4">Experiment</th>
                  <th className="py-2 pr-4">Accuracy</th>
                  <th className="py-2 pr-4">Macro F1</th>
                  <th className="py-2">Latency (ms)</th>
                </tr>
              </thead>
              <tbody>
                {chartRows.map((row, idx) => (
                  <tr key={idx} className="border-b border-sage-support/60">
                    <td className="py-2.5 pr-4 font-bold text-forest-deep">{row.name}</td>
                    <td className="py-2.5 pr-4">{row.accuracy.toFixed(3)}</td>
                    <td className="py-2.5 pr-4">{row.macro_f1.toFixed(3)}</td>
                    <td className="py-2.5">{row.latency_ms}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#D7DFD2" />
                <XAxis dataKey="name" tick={{ fontSize: 14, fill: "#29372E" }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 14, fill: "#29372E" }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: "14px" }} />
                <Bar dataKey="accuracy" fill="#29372E" name="Accuracy" />
                <Bar dataKey="macro_f1" fill="#526B58" name="Macro F1" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Streaming Logs & Reproduction Memory */}
      <div className="rounded-[16px] border border-sage-support bg-cream p-6 shadow-card">
        <div className="mb-2.5 flex items-center gap-2 text-[16px] font-bold uppercase tracking-wider text-forest-muted">
          <Terminal className="h-4 w-4" />
          <span>Execution Logs</span>
        </div>
        <pre className="max-h-52 overflow-y-auto rounded-[12px] bg-forest-deep p-4 text-[15px] leading-relaxed text-ivory">
          {liveLogs.length > 0
            ? liveLogs.join("\n")
            : runs[0]?.error_message || (runs[0]?.metrics ? JSON.stringify(runs[0].metrics, null, 2) : "No logs yet.")}
        </pre>

        {memory.length > 0 && (
          <div className="mt-5 border-t border-sage-support pt-4">
            <div className="mb-2.5 flex items-center gap-2 text-[15px] font-bold uppercase tracking-wider text-forest-muted">
              <History className="h-4 w-4" />
              <span>Reproduction & Fix Memory ({memory.length})</span>
            </div>
            <ul className="space-y-2 text-[15px]">
              {memory.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-sage-support bg-sage-pale/45 px-3.5 py-2.5"
                >
                  <span>
                    <code className="font-bold text-forest-deep">{m.error_signature}</code> → {m.fix}
                  </span>
                  <span className="rounded-full bg-cream px-2.5 py-0.5 text-[14px] font-bold text-forest-muted">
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
