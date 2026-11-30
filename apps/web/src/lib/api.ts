import type {
  AgentEvent,
  AgentPerformance,
  AgentRun,
  Approval,
  Artifact,
  ChatMessage,
  Chunk,
  DuplicateCandidate,
  EdgeStatus,
  GraphEdge,
  GraphNode,
  GraphResponse,
  Source,
  Workspace,
} from "./types";

const DEFAULT_PROD_API_URL = "https://researchgraph-3w2g.onrender.com";
const DEFAULT_DEV_API_URL = "http://127.0.0.1:8000";

export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "production" ? DEFAULT_PROD_API_URL : DEFAULT_DEV_API_URL)
).replace(/\/+$/, "");

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(msg || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  listWorkspaces: () => apiFetch<Workspace[]>("/workspaces"),
  getWorkspace: (id: string) => apiFetch<Workspace>(`/workspaces/${id}`),
  createWorkspace: (body: { title: string; research_question: string }) =>
    apiFetch<Workspace>("/workspaces", { method: "POST", body: JSON.stringify(body) }),
  updateWorkspace: (id: string, body: Partial<Workspace>) =>
    apiFetch<Workspace>(`/workspaces/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  getGraph: (
    workspaceId: string,
    params?: {
      focus?: string | null;
      depth?: number;
      types?: string[];
      status?: string[];
      cluster?: string | null;
      includeRejected?: boolean;
    }
  ) => {
    const qs = new URLSearchParams();
    if (params?.focus) qs.set("focus", params.focus);
    if (params?.depth) qs.set("depth", String(params.depth));
    if (params?.types?.length) qs.set("types", params.types.join(","));
    if (params?.status?.length) qs.set("status", params.status.join(","));
    if (params?.cluster) qs.set("cluster", params.cluster);
    if (params?.includeRejected) qs.set("include_rejected", "true");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch<GraphResponse>(`/workspaces/${workspaceId}/graph${suffix}`);
  },

  listSources: (workspaceId: string) => apiFetch<Source[]>(`/workspaces/${workspaceId}/sources`),
  listChunks: (sourceId: string, page?: number) =>
    apiFetch<Chunk[]>(`/sources/${sourceId}/chunks${page ? `?page=${page}` : ""}`),
  addDemoSource: (workspaceId: string, demoFile: string) =>
    apiFetch<Record<string, unknown>>(`/workspaces/${workspaceId}/sources`, {
      method: "POST",
      body: JSON.stringify({ source_type: "pdf", demo_file: demoFile }),
    }),
  addUrlSource: (workspaceId: string, payload: { source_type: "url" | "arxiv"; url?: string; arxiv_id?: string }) =>
    apiFetch<Record<string, unknown>>(`/workspaces/${workspaceId}/sources`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  uploadPdfSource: (workspaceId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("source_type", "pdf");
    return apiFetch<Record<string, unknown>>(`/workspaces/${workspaceId}/sources`, {
      method: "POST",
      body: fd,
    });
  },

  createNode: (body: { workspace_id: string; type: string; title: string; summary?: string }) =>
    apiFetch<GraphNode>("/nodes", { method: "POST", body: JSON.stringify(body) }),
  patchNode: (nodeId: string, body: Partial<GraphNode>) =>
    apiFetch<GraphNode>(`/nodes/${nodeId}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteNode: (nodeId: string) =>
    apiFetch<{ id: string }>(`/nodes/${nodeId}`, { method: "DELETE" }),
  mergeNodes: (body: { workspace_id: string; keep_id: string; merge_id: string }) =>
    apiFetch<Record<string, unknown>>("/nodes/merge", { method: "POST", body: JSON.stringify(body) }),

  createEdge: (body: {
    workspace_id: string;
    source_id: string;
    target_id: string;
    type: string;
    origin?: "user" | "ai" | "system";
    status?: EdgeStatus;
  }) => apiFetch<GraphEdge>("/edges", { method: "POST", body: JSON.stringify(body) }),
  patchEdgeStatus: (edgeId: string, status: EdgeStatus) =>
    apiFetch<GraphEdge>(`/edges/${edgeId}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  patchEdge: (edgeId: string, body: { type?: string; status?: EdgeStatus }) =>
    apiFetch<GraphEdge>(`/edges/${edgeId}`, { method: "PATCH", body: JSON.stringify(body) }),

  listDuplicates: (workspaceId: string) =>
    apiFetch<DuplicateCandidate[]>(`/workspaces/${workspaceId}/duplicates`),
  resolveDuplicate: (workspaceId: string, aliasId: string, action: "merge" | "dismiss") =>
    apiFetch<{ status: string }>(`/workspaces/${workspaceId}/duplicates/${aliasId}/resolve`, {
      method: "POST",
      body: JSON.stringify({ action }),
    }),

  undoGraph: (workspaceId: string) =>
    apiFetch<{ undone: boolean; seq: number | null }>(`/workspaces/${workspaceId}/graph/undo`, {
      method: "POST",
    }),
  redoGraph: (workspaceId: string) =>
    apiFetch<{ redone: boolean; seq: number | null }>(`/workspaces/${workspaceId}/graph/redo`, {
      method: "POST",
    }),
  revertRun: (workspaceId: string, runId: string) =>
    apiFetch<{ run_id: string; reverted_events: number }>(
      `/workspaces/${workspaceId}/graph/revert-run/${runId}`,
      { method: "POST" }
    ),

  listMessages: (workspaceId: string) =>
    apiFetch<ChatMessage[]>(`/workspaces/${workspaceId}/messages`),
  sendChat: (workspaceId: string, message: string) =>
    apiFetch<Record<string, unknown>>(`/workspaces/${workspaceId}/chat`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
  listArtifacts: (workspaceId: string) =>
    apiFetch<Artifact[]>(`/workspaces/${workspaceId}/artifacts`),
  listAgentRuns: (workspaceId: string) =>
    apiFetch<AgentRun[]>(`/workspaces/${workspaceId}/agent-runs`),
  listAgentEvents: (workspaceId: string) =>
    apiFetch<AgentEvent[]>(`/workspaces/${workspaceId}/agent-events`),
  listApprovals: (workspaceId: string) =>
    apiFetch<Approval[]>(`/workspaces/${workspaceId}/approvals`),
  decideApproval: (
    approvalId: string,
    body: { decision: "approved" | "rejected" | "edited"; edited_payload?: Record<string, unknown>; note?: string }
  ) =>
    apiFetch<Record<string, unknown>>(`/approvals/${approvalId}/decide`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  pauseRun: (runId: string) => apiFetch<AgentRun>(`/runs/${runId}/pause`, { method: "POST" }),
  resumeRun: (runId: string) => apiFetch<Record<string, unknown>>(`/runs/${runId}/resume`, { method: "POST" }),
  redirectRun: (runId: string, message: string) =>
    apiFetch<Record<string, unknown>>(`/runs/${runId}/redirect`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
  listAgentPerformance: (workspaceId: string) =>
    apiFetch<AgentPerformance[]>(`/workspaces/${workspaceId}/agent-performance`),

  listExperiments: (workspaceId: string) =>
    apiFetch<{
      experiments: Array<{ id: string; name: string; model_name: string; config: Record<string, unknown> }>;
      runs: Array<{
        id: string;
        experiment_id: string;
        status: string;
        metrics?: Record<string, unknown>;
        error_message?: string;
        reused_memory_id?: string | null;
      }>;
      memory: Array<{ id: string; error_signature: string; fix: string; reused_count: number }>;
    }>(`/workspaces/${workspaceId}/experiments`),

  runExperiment: (
    workspaceId: string,
    body: { name: string; architecture: string; epochs: number; learning_rate: number }
  ) =>
    apiFetch<Record<string, unknown>>(`/workspaces/${workspaceId}/experiments/run`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  runWhatIf: (
    workspaceId: string,
    experimentId: string,
    body: { name?: string; architecture?: string; epochs?: number; learning_rate?: number }
  ) =>
    apiFetch<Record<string, unknown>>(
      `/workspaces/${workspaceId}/experiments/${experimentId}/what-if`,
      { method: "POST", body: JSON.stringify(body) }
    ),

  exportWorkspace: (workspaceId: string, fmt: "markdown" | "pdf" | "json") =>
    apiFetch<{ id: string; format: string; download_url: string }>(
      `/workspaces/${workspaceId}/export?format=${fmt}`,
      { method: "POST" }
    ),

  importWorkspace: (bundle: Record<string, unknown>) =>
    apiFetch<Workspace>("/workspaces/import", {
      method: "POST",
      body: JSON.stringify(bundle),
    }),

  getTimeline: (workspaceId: string) =>
    apiFetch<Array<{ kind: string; title: string; detail: string; ts: string }>>(
      `/workspaces/${workspaceId}/timeline`
    ),
};
