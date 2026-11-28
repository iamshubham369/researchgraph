"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pause, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";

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

  const revertMut = useMutation({
    mutationFn: (runId: string) => api.revertRun(workspaceId, runId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["graph", workspaceId] });
      toast.success(`Reverted ${res.reverted_events} graph events from run`);
    },
  });

  const pauseMut = useMutation({
    mutationFn: (runId: string) => api.pauseRun(runId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["agent-runs", workspaceId] }),
  });

  const resumeMut = useMutation({
    mutationFn: (runId: string) => api.resumeRun(runId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["agent-runs", workspaceId] }),
  });

  return (
    <div className="space-y-4">
      <div className="rounded-[12px] border border-sage-support bg-ivory p-3.5">
        <h3 className="font-serif text-sm font-medium text-forest-deep">Agent Runs</h3>
        {runs.length === 0 ? (
          <p className="mt-1 text-xs text-forest-muted">No agent runs recorded yet.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {runs.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between rounded-[8px] border border-sage-support bg-sage-pale/40 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-medium text-forest-deep">{r.intent || "orchestrator"}</span>
                  <span className="ml-2 rounded-full border border-sage-support bg-ivory px-2 py-0.5 text-[10px]">
                    {r.status}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {r.status === "running" && (
                    <button
                      type="button"
                      onClick={() => pauseMut.mutate(r.id)}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-sage-support bg-ivory px-2 py-1 text-[10px]"
                    >
                      <Pause className="h-3 w-3" /> Pause
                    </button>
                  )}
                  {r.status === "paused" && (
                    <button
                      type="button"
                      onClick={() => resumeMut.mutate(r.id)}
                      className="inline-flex items-center gap-1 rounded-[6px] bg-forest-muted px-2 py-1 text-[10px] text-ivory"
                    >
                      <Play className="h-3 w-3" /> Resume
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => revertMut.mutate(r.id)}
                    className="inline-flex items-center gap-1 rounded-[6px] border border-sage-support bg-ivory px-2 py-1 text-[10px] text-forest-deep"
                  >
                    <RotateCcw className="h-3 w-3" /> Revert
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-[12px] border border-sage-support bg-ivory p-3.5">
        <h3 className="font-serif text-sm font-medium text-forest-deep">
          Agent Activity Log ({events.length})
        </h3>
        <div className="mt-2 max-h-64 space-y-1.5 overflow-y-auto">
          {events.map((ev) => (
            <div
              key={ev.id}
              className="rounded-[8px] border border-sage-support/70 bg-sage-pale/30 px-2.5 py-2 text-xs"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-forest-deep">
                  {ev.agent} · <span className="font-mono">{ev.tool}</span>
                </span>
                <span className="text-[10px] text-forest-muted">{ev.status}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-forest-deep/80">{ev.output_summary}</div>
            </div>
          ))}
        </div>
      </div>

      {perf.length > 0 && (
        <div className="rounded-[12px] border border-sage-support bg-ivory p-3.5">
          <h3 className="font-serif text-sm font-medium text-forest-deep">
            Agent Performance Memory
          </h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-sage-support text-[11px] text-forest-muted">
                <tr>
                  <th className="py-1.5 pr-3">Task</th>
                  <th className="py-1.5 pr-3">Agent</th>
                  <th className="py-1.5 pr-3">Score</th>
                  <th className="py-1.5">Latency</th>
                </tr>
              </thead>
              <tbody>
                {perf.slice(0, 10).map((p) => (
                  <tr key={p.id} className="border-b border-sage-support/50">
                    <td className="py-1.5 pr-3">{p.task_type}</td>
                    <td className="py-1.5 pr-3">{p.agent_or_tool}</td>
                    <td className="py-1.5 pr-3">{p.evaluator_score.toFixed(2)}</td>
                    <td className="py-1.5">{p.latency_ms} ms</td>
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

