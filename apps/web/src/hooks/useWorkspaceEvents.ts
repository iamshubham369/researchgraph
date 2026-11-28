"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { API_BASE } from "@/lib/api";

export function useWorkspaceEvents(
  workspaceId: string | null | undefined,
  onCustomEvent?: (eventType: string, payload: Record<string, unknown>) => void
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!workspaceId) return;
    const url = `${API_BASE}/workspaces/${workspaceId}/events`;
    const es = new EventSource(url);
    let timer: ReturnType<typeof setTimeout> | null = null;

    const handleGraphRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["graph", workspaceId] });
        queryClient.invalidateQueries({ queryKey: ["duplicates", workspaceId] });
      }, 120);
    };

    const handleAgentRefresh = (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(e.data);
        onCustomEvent?.(e.type, parsed);
      } catch {
        // ignore malformed heartbeat
      }
      queryClient.invalidateQueries({ queryKey: ["agent-events", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["agent-runs", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["approvals", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["artifacts", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["messages", workspaceId] });
      handleGraphRefresh();
    };

    const handleExperimentRefresh = (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(e.data);
        onCustomEvent?.(e.type, parsed);
      } catch {
        // ignore
      }
      queryClient.invalidateQueries({ queryKey: ["experiments", workspaceId] });
      handleGraphRefresh();
    };

    es.addEventListener("graph_mutation", handleGraphRefresh);
    es.addEventListener("graph_undo", handleGraphRefresh);
    es.addEventListener("graph_redo", handleGraphRefresh);
    es.addEventListener("graph_revert_run", handleGraphRefresh);
    es.addEventListener("agent_event", handleAgentRefresh);
    es.addEventListener("approval_request", handleAgentRefresh);
    es.addEventListener("approval_decided", handleAgentRefresh);
    es.addEventListener("experiment_log", handleExperimentRefresh);
    es.addEventListener("experiment_finished", handleExperimentRefresh);

    return () => {
      if (timer) clearTimeout(timer);
      es.close();
    };
  }, [workspaceId, queryClient, onCustomEvent]);
}
