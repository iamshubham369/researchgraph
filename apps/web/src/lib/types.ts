export type NodeType =
  | "paper"
  | "website"
  | "dataset"
  | "code"
  | "concept"
  | "question"
  | "experiment"
  | "result"
  | "finding"
  | "note"
  | "method"
  | "limitation";

export type TrustLevel =
  | "verified"
  | "reproduced"
  | "user_confirmed"
  | "ai_hypothesis"
  | "unverified";

export type EdgeStatus = "suggested" | "accepted" | "rejected" | "verified";

export interface EvidenceRef {
  source_id?: string;
  chunk_id?: string;
  page?: number;
  quote: string;
}

export interface Workspace {
  id: string;
  title: string;
  research_question: string;
  adaptive_mode: "explore" | "investigate" | "execute" | "review";
  layout_state: Record<string, unknown>;
  saved: boolean;
  conversation_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Source {
  id: string;
  workspace_id: string;
  source_type: string;
  title: string;
  authors: string[];
  year?: number | null;
  doi?: string | null;
  arxiv_id?: string | null;
  url?: string | null;
  abstract: string;
  content_hash: string;
  created_at: string;
}

export interface Chunk {
  chunk_id: string;
  source_id: string;
  workspace_id: string;
  page: number;
  char_start: number;
  char_end: number;
  section: string;
  text: string;
}

export interface GraphNode {
  id: string;
  workspace_id: string;
  type: NodeType;
  canonical_name: string;
  title: string;
  summary: string;
  trust_level: TrustLevel;
  source_refs: string[];
  evidence: EvidenceRef[];
  cluster_id?: string | null;
  x: number;
  y: number;
  pinned: boolean;
  created_by: string;
  run_id?: string | null;
}

export interface GraphEdge {
  id: string;
  workspace_id: string;
  source_id: string;
  target_id: string;
  type: string;
  evidence: EvidenceRef[];
  origin: "ai" | "user" | "system";
  confidence: number;
  status: EdgeStatus;
  created_by_agent: string;
  run_id?: string | null;
}

export interface Cluster {
  id: string;
  workspace_id: string;
  label: string;
  node_ids: string[];
}

export interface DuplicateCandidate {
  id: string;
  similarity: number;
  node: GraphNode;
  candidate: GraphNode;
}

export interface GraphResponse {
  nodes: GraphNode[];
  edges: GraphEdge[];
  clusters: Cluster[];
  duplicates: unknown[];
}

export interface CitationItem {
  source_id: string;
  source_title?: string;
  chunk_id?: string;
  page: number;
  quote: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  workspace_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  citations: CitationItem[];
  artifact_ids: string[];
  run_id?: string | null;
  created_at: string;
}

export interface Artifact {
  id: string;
  workspace_id: string;
  run_id?: string | null;
  type:
    | "comparison_table"
    | "research_gap_map"
    | "methodology_breakdown"
    | "experiment_plan"
    | "result_table_and_chart"
    | "research_summary";
  title: string;
  data: Record<string, unknown>;
  node_refs: string[];
  source_refs: string[];
  created_at: string;
}

export interface AgentRun {
  id: string;
  workspace_id: string;
  intent: string;
  status: string;
  plan: Array<Record<string, unknown>>;
  state_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface AgentEvent {
  id: string;
  run_id: string;
  workspace_id: string;
  agent: string;
  tool: string;
  status: string;
  input_summary: string;
  output_summary: string;
  source_ids: string[];
  ts: string;
}

export interface Approval {
  id: string;
  run_id: string;
  workspace_id: string;
  action: string;
  command_preview: string;
  working_dir: string;
  resource_limits: Record<string, unknown>;
  risk_note: string;
  status: "pending" | "approved" | "rejected" | "edited";
  edited_payload?: Record<string, unknown> | null;
  decision_note?: string | null;
  created_at: string;
}

export interface AgentPerformance {
  id: string;
  task_type: string;
  agent_or_tool: string;
  success: boolean;
  evaluator_score: number;
  latency_ms: number;
  ts: string;
}
