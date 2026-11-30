"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, CheckCircle2, Clock, Pause, Play, RotateCcw, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const STATUS_BADGE: Record<string, string> = {
  running: "border-forest-muted bg-forest-muted text-ivory",
  completed: "border-forest-muted/40 bg-sage-pale text-forest-deep",
  paused: "border-ochre/60 bg-ochre/20 text-forest-deep",
  awaiting_approval: "border-ochre bg-ochre/25 text-forest-deep",
  failed: "border-clay/50 bg-[#FAF0ED] text-clay",
};

export function AgentsPanel({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const { data: runs = [] } = useQuery({
    queryKey: ["agent-runs", workspaceId],
    queryFn: () => api.listAgentRuns(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const { data: events = [] } = useQuery({
    queryKey: ["agent-events", workspaceId],
    queryFn: () => api.listAgentEvents(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const { data: perf = [] } = useQuery({
    queryKey: ["agent-performance", workspaceId],
    queryFn: () => api.listAgentPerformance(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const { data: approvals = [] } = useQuery({
    queryKey: ["approvals", workspaceId],
    queryFn: () => api.listApprovals(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const pendingApprovals = approvals.filter((a) => a.status === "pending");

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["agent-runs", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["agent-events", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["approvals", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["graph", workspaceId] });
  };

  const revertMut = useMutation({
    mutationFn: (runId: string) => api.revertRun(workspaceId, runId),
    onSuccess: (res) => {
      invalidateAll();
      toast.success(`Reverted ${res.reverted_events} graph events from run`);
    },
  });

  const pauseMut = useMutation({
    mutationFn: (runId: string) => api.pauseRun(runId),
    onSuccess: invalidateAll,
  });

  const resumeMut = useMutation({
    mutationFn: (runId: string) => api.resumeRun(runId),
    onSuccess: invalidateAll,
  });

  const approveMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "approved" | "rejected" }) =>
      api.decideApproval(id, { decision }),
    onSuccess: () => {
      invalidateAll();
      toast.success("Agent action decision recorded");
    },
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-[16px] border border-sage-support bg-cream p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[24px] font-bold text-forest-deep">AI Agent Orchestration</h2>
            <p className="mt-0.5 text-[16px] text-forest-muted">
              Inspect active runs, pause or resume execution, approve gated actions, and review
              specialist performance.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-sage-support bg-sage-pale px-3.5 py-1.5 text-[14px] font-bold text-forest-deep">
            <Bot className="h-4 w-4 text-forest-muted" />
            {runs.length} {runs.length === 1 ? "Run" : "Runs"}
          </span>
        </div>
      </div>

      {/* Pending Approvals */}
      {pendingApprovals.length > 0 && (
        <div className="space-y-3">
          {pendingApprovals.map((apr) => (
            <div
              key={apr.id}
              className="rounded-[16px] border border-ochre bg-cream p-5 shadow-float"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[19px] font-bold text-forest-deep">
                  <ShieldAlert className="h-5 w-5 text-ochre" />
                  <span>Action Approval: {apr.action.replaceAll("_", " ")}</span>
                </div>
                <span className="rounded-full border border-ochre bg-ochre/20 px-3 py-0.5 text-[14px] font-bold uppercase text-forest-deep">
                  Pending
                </span>
              </div>
              <p className="mt-2 text-[16px] text-forest-deep/85">{apr.risk_note}</p>
              <code className="mt-2.5 block rounded-[10px] border border-sage-support bg-sage-pale/55 p-3 text-[15px] text-forest-deep">
                {apr.command_preview}
              </code>
              <div className="mt-3.5 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={approveMut.isPending}
                  onClick={() => approveMut.mutate({ id: apr.id, decision: "approved" })}
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-forest-deep px-4 py-2 text-[15px] font-bold text-ivory hover:bg-forest-muted"
                >
                  <Check className="h-4 w-4" /> Approve
                </button>
                <button
                  type="button"
                  disabled={approveMut.isPending}
                  onClick={() => approveMut.mutate({ id: apr.id, decision: "rejected" })}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-clay/60 bg-ivory px-4 py-2 text-[15px] font-bold text-clay hover:bg-clay/10"
                >
                  <X className="h-4 w-4" /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Agent Runs */}
      <div className="rounded-[16px] border border-sage-support bg-cream p-6 shadow-card">
        <h3 className="text-[20px] font-bold text-forest-deep">Orchestrator Runs</h3>
        {runs.length === 0 ? (
          <p className="mt-2 text-[16px] text-forest-muted">
            No agent runs recorded yet. Start a conversation in Chat to launch an agent workflow.
          </p>
        ) : (
          <div className="mt-3.5 space-y-3">
            {runs.map((r) => {
              const runEvents = events.filter((e) => e.run_id === r.id);
              const latestEv = runEvents[runEvents.length - 1];
              const badgeCls = STATUS_BADGE[r.status] ?? "border-sage-support bg-ivory text-forest-deep";
              return (
                <div
                  key={r.id}
                  className="rounded-[12px] border border-sage-support bg-ivory p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-[18px] font-bold text-forest-deep">
                          {r.intent ? r.intent.replaceAll("_", " ") : "Research Orchestrator"}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-3 py-0.5 text-[14px] font-bold capitalize",
                            badgeCls
                          )}
                        >
                          {r.status.replaceAll("_", " ")}
                        </span>
                      </div>
                      <p className="mt-1 text-[15px] text-forest-muted">
                        {latestEv
                          ? `Current step: ${latestEv.agent} (${latestEv.tool}) — ${latestEv.output_summary}`
                          : `${runEvents.length} recorded step(s)`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {r.status === "running" && (
                        <button
                          type="button"
                          onClick={() => pauseMut.mutate(r.id)}
                          className="inline-flex items-center gap-1.5 rounded-[8px] border border-sage-support bg-cream px-3 py-1.5 text-[14px] font-bold text-forest-deep hover:bg-sage-pale"
                        >
                          <Pause className="h-4 w-4" /> Pause
                        </button>
                      )}
                      {r.status === "paused" && (
                        <button
                          type="button"
                          onClick={() => resumeMut.mutate(r.id)}
                          className="inline-flex items-center gap-1.5 rounded-[8px] bg-forest-deep px-3 py-1.5 text-[14px] font-bold text-ivory hover:bg-forest-muted"
                        >
                          <Play className="h-4 w-4" /> Resume
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => revertMut.mutate(r.id)}
                        className="inline-flex items-center gap-1.5 rounded-[8px] border border-sage-support bg-cream px-3 py-1.5 text-[14px] font-bold text-forest-deep hover:bg-sage-pale"
                      >
                        <RotateCcw className="h-4 w-4" /> Revert Graph Edits
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Execution History */}
      <div className="rounded-[16px] border border-sage-support bg-cream p-6 shadow-card">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[20px] font-bold text-forest-deep">
            Execution History ({events.length})
          </h3>
          <Clock className="h-4 w-4 text-forest-muted" />
        </div>
        {events.length === 0 ? (
          <p className="text-[16px] text-forest-muted">No agent activity events yet.</p>
        ) : (
          <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="rounded-[10px] border border-sage-support/80 bg-ivory px-4 py-3 text-[15px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-forest-deep">
                    {ev.agent.replaceAll("_", " ")} · <span className="text-forest-muted">{ev.tool}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-sage-pale px-2.5 py-0.5 text-[14px] font-bold text-forest-deep">
                    <CheckCircle2 className="h-3.5 w-3.5 text-forest-muted" />
                    {ev.status}
                  </span>
                </div>
                <p className="mt-1 text-[15px] text-forest-deep/85">{ev.output_summary}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Agent Performance Memory */}
      {perf.length > 0 && (
        <div className="rounded-[16px] border border-sage-support bg-cream p-6 shadow-card">
          <h3 className="text-[20px] font-bold text-forest-deep">
            Agent Performance Memory
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-[15px]">
              <thead className="border-b border-sage-support text-[14px] font-bold text-forest-muted">
                <tr>
                  <th className="py-2 pr-4">Task</th>
                  <th className="py-2 pr-4">Agent / Tool</th>
                  <th className="py-2 pr-4">Score</th>
                  <th className="py-2">Latency</th>
                </tr>
              </thead>
              <tbody>
                {perf.slice(0, 10).map((p) => (
                  <tr key={p.id} className="border-b border-sage-support/50">
                    <td className="py-2.5 pr-4 font-medium">{p.task_type}</td>
                    <td className="py-2.5 pr-4">{p.agent_or_tool}</td>
                    <td className="py-2.5 pr-4 font-bold">{p.evaluator_score.toFixed(2)}</td>
                    <td className="py-2.5">{p.latency_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
