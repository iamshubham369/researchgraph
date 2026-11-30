"use client";

import React, { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  Edit3,
  FileText,
  FlaskConical,
  GitBranch,
  Layers,
  Pause,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { API_BASE, api } from "@/lib/api";
import type { Approval, Artifact, ChatMessage } from "@/lib/types";
import type { WorkspaceTab } from "@/components/shell/AppShell";
import { useWorkspaceStore } from "@/store/workspaceStore";
import { ArtifactRenderer } from "../artifacts/ArtifactRenderer";
import { cn } from "@/lib/utils";

const INITIAL_PROMPTS = [
  "Summarize the crop disease papers in this workspace",
  "Compare these papers on crop disease detection",
  "Find the research gaps across these papers",
  "Reproduce the lightweight CNN experiment from this paper",
];

function ApprovalCard({
  approval,
  onDecide,
  isPending,
}: {
  approval: Approval;
  onDecide: (decision: "approved" | "rejected" | "edited", editedConfig?: Record<string, unknown>) => void;
  isPending: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [epochs, setEpochs] = useState("5");

  return (
    <div
      role="region"
      aria-label="Approval required"
      data-testid={`approval-card-${approval.id}`}
      className="rounded-[14px] border border-ochre bg-cream p-5 shadow-float"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <AlertCircle className="h-5 w-5 text-ochre" />
          <span className="text-[19px] font-bold text-forest-deep">
            Approval required: {approval.action.replaceAll("_", " ")}
          </span>
        </div>
        <span className="rounded-full border border-ochre/60 bg-ochre/15 px-3 py-1 text-[14px] font-bold uppercase text-forest-deep">
          {approval.status}
        </span>
      </div>

      <p className="mb-3 text-[16px] leading-relaxed text-forest-deep/85">{approval.risk_note}</p>

      <div className="space-y-2 rounded-[10px] border border-sage-support bg-sage-pale/55 p-3.5 text-[15px]">
        <div>
          <span className="font-bold text-forest-muted">Command:</span>{" "}
          <code className="text-forest-deep">{approval.command_preview}</code>
        </div>
        <div>
          <span className="font-bold text-forest-muted">Working dir:</span>{" "}
          <code className="text-forest-deep">{approval.working_dir}</code>
        </div>
        <div>
          <span className="font-bold text-forest-muted">Limits:</span>{" "}
          <code className="text-forest-deep">
            {JSON.stringify(approval.resource_limits)}
          </code>
        </div>
      </div>

      {editing && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[10px] border border-sage-support bg-sage-pale/40 p-3 text-[15px]">
          <label className="font-bold text-forest-muted">Epochs:</label>
          <input
            type="number"
            min={1}
            max={20}
            value={epochs}
            onChange={(e) => setEpochs(e.target.value)}
            className="w-24 rounded-[8px] border border-sage-support bg-ivory px-3 py-1.5 text-[15px] text-forest-deep"
          />
          <button
            type="button"
            disabled={isPending}
            onClick={() => onDecide("edited", { config: { epochs: Number(epochs) || 5 } })}
            className="rounded-[8px] bg-forest-muted px-4 py-1.5 text-[15px] font-bold text-ivory hover:bg-forest-deep"
          >
            Save & Run
          </button>
        </div>
      )}

      {approval.status === "pending" && (
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isPending}
            onClick={() => onDecide("approved")}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-forest-deep px-4 py-2 text-[15px] font-bold text-ivory hover:bg-forest-muted disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            <span>Approve</span>
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-sage-support bg-sage-pale px-4 py-2 text-[15px] font-bold text-forest-deep hover:bg-sage-support disabled:opacity-50"
          >
            <Edit3 className="h-4 w-4" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => onDecide("rejected")}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-clay/60 bg-ivory px-4 py-2 text-[15px] font-bold text-clay hover:bg-clay/10 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
            <span>Reject</span>
          </button>
        </div>
      )}
    </div>
  );
}

export function ChatPanel({
  workspaceId,
  workspaceTitle,
  researchQuestion,
  onOpenArtifact,
  onOpenTab,
}: {
  workspaceId: string;
  workspaceTitle?: string;
  researchQuestion?: string;
  onOpenArtifact: (artifact: Artifact) => void;
  onOpenTab?: (tab: WorkspaceTab) => void;
}) {
  const queryClient = useQueryClient();
  const openSourceAtCitation = useWorkspaceStore((s) => s.openSourceAtCitation);

  const [input, setInput] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [stripExpanded, setStripExpanded] = useState(false);
  const [redirectText, setRedirectText] = useState("");
  const [followups, setFollowups] = useState<string[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: messages = [] } = useQuery({
    queryKey: ["messages", workspaceId],
    queryFn: () => api.listMessages(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const { data: artifacts = [] } = useQuery({
    queryKey: ["artifacts", workspaceId],
    queryFn: () => api.listArtifacts(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const { data: sources = [] } = useQuery({
    queryKey: ["sources", workspaceId],
    queryFn: () => api.listSources(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const { data: graphData } = useQuery({
    queryKey: ["graph", workspaceId, "overview"],
    queryFn: () => api.getGraph(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const { data: expData } = useQuery({
    queryKey: ["experiments", workspaceId],
    queryFn: () => api.listExperiments(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const { data: agentEvents = [] } = useQuery({
    queryKey: ["agent-events", workspaceId],
    queryFn: () => api.listAgentEvents(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const { data: agentRuns = [] } = useQuery({
    queryKey: ["agent-runs", workspaceId],
    queryFn: () => api.listAgentRuns(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const { data: approvals = [] } = useQuery({
    queryKey: ["approvals", workspaceId],
    queryFn: () => api.listApprovals(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const artifactMap = useMemo(() => new Map(artifacts.map((a) => [a.id, a])), [artifacts]);
  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === "pending"),
    [approvals]
  );

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["messages", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["artifacts", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["agent-events", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["agent-runs", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["approvals", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["graph", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["sources", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["experiments", workspaceId] });
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isStreaming) return;
    setInput("");
    setIsStreaming(true);
    setStreamingText("");

    try {
      const res = await fetch(`${API_BASE}/workspaces/${workspaceId}/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`Chat failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let currentEvent = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (line.startsWith("event:")) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            const rawData = line.slice(5).trim();
            if (!rawData) continue;
            try {
              const payload = JSON.parse(rawData);
              if (currentEvent === "token" && payload.token) {
                setStreamingText((prev) => prev + payload.token);
              } else if (currentEvent === "done") {
                if (Array.isArray(payload.followups)) {
                  setFollowups(payload.followups);
                }
              }
            } catch {
              // ignore non-json
            }
          }
        }
      }
      refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setStreamingText("");
      setIsStreaming(false);
    }
  };

  const decideMut = useMutation({
    mutationFn: ({
      approvalId,
      decision,
      editedConfig,
    }: {
      approvalId: string;
      decision: "approved" | "rejected" | "edited";
      editedConfig?: Record<string, unknown>;
    }) =>
      api.decideApproval(approvalId, {
        decision,
        edited_payload: editedConfig,
      }),
    onSuccess: (res) => {
      refreshAll();
      const runObj = res.run as { followups?: string[] } | undefined;
      if (runObj?.followups) setFollowups(runObj.followups);
      toast.success("Decision recorded and workflow resumed");
    },
    onError: (err) => toast.error(err.message),
  });

  const latestRun = agentRuns[0];
  const latestEvent = agentEvents[agentEvents.length - 1];

  const pauseMut = useMutation({
    mutationFn: () => api.pauseRun(latestRun.id),
    onSuccess: refreshAll,
  });

  const redirectMut = useMutation({
    mutationFn: () => api.redirectRun(latestRun.id, redirectText.trim()),
    onSuccess: () => {
      setRedirectText("");
      refreshAll();
    },
  });

  const nodeCount = graphData?.nodes?.length ?? 0;
  const edgeCount = graphData?.edges?.length ?? 0;
  const expCount = expData?.experiments?.length ?? 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Message stream / Structured Research Overview */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6">
        {messages.length === 0 && !isStreaming ? (
          <div className="mx-auto max-w-4xl space-y-6">
            {/* Workspace Hero Overview */}
            <div className="rounded-[16px] border border-sage-support bg-cream p-7 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-2 rounded-full border border-sage-support bg-sage-pale px-3 py-1 text-[14px] font-bold text-forest-muted">
                    <Sparkles className="h-4 w-4" />
                    <span>Research Workspace Overview</span>
                  </div>
                  <h2 className="mt-3 text-[30px] font-bold leading-tight text-forest-deep">
                    {researchQuestion || workspaceTitle || "Begin with a research question"}
                  </h2>
                  <p className="mt-2 max-w-2xl text-[17px] leading-relaxed text-forest-deep/80">
                    Ask a question below, import academic papers or web sources, inspect your living
                    knowledge graph, or run an approval-gated reproduction experiment.
                  </p>
                </div>
                {onOpenTab && (
                  <button
                    type="button"
                    onClick={() => onOpenTab("sources")}
                    className="inline-flex items-center gap-2 rounded-[10px] bg-forest-deep px-5 py-2.5 text-[16px] font-bold text-ivory shadow-sm transition-colors hover:bg-forest-muted"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>Import Sources</span>
                  </button>
                )}
              </div>

              {/* Real Workspace Activity Overview Cards */}
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => onOpenTab?.("graph")}
                  className="group rounded-[12px] border border-sage-support bg-ivory p-4 text-left transition-all hover:border-forest-muted hover:shadow-card"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-bold uppercase tracking-wider text-forest-muted">
                      Knowledge Graph
                    </span>
                    <GitBranch className="h-5 w-5 text-forest-muted" />
                  </div>
                  <div className="mt-2 text-[24px] font-bold text-forest-deep">
                    {nodeCount} Nodes
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[14px] text-forest-deep/75">
                    <span>{edgeCount} relationships</span>
                    <ArrowRight className="h-4 w-4 opacity-60 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenTab?.("sources")}
                  className="group rounded-[12px] border border-sage-support bg-ivory p-4 text-left transition-all hover:border-forest-muted hover:shadow-card"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-bold uppercase tracking-wider text-forest-muted">
                      Sources
                    </span>
                    <BookOpen className="h-5 w-5 text-forest-muted" />
                  </div>
                  <div className="mt-2 text-[24px] font-bold text-forest-deep">
                    {sources.length} {sources.length === 1 ? "Source" : "Sources"}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[14px] text-forest-deep/75">
                    <span>{sources.length === 0 ? "Add PDFs or URLs" : "View citations"}</span>
                    <ArrowRight className="h-4 w-4 opacity-60 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenTab?.("artifacts")}
                  className="group rounded-[12px] border border-sage-support bg-ivory p-4 text-left transition-all hover:border-forest-muted hover:shadow-card"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-bold uppercase tracking-wider text-forest-muted">
                      Artifacts
                    </span>
                    <Layers className="h-5 w-5 text-forest-muted" />
                  </div>
                  <div className="mt-2 text-[24px] font-bold text-forest-deep">
                    {artifacts.length} {artifacts.length === 1 ? "Artifact" : "Artifacts"}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[14px] text-forest-deep/75">
                    <span>{artifacts.length === 0 ? "Generated via chat" : "Tables & briefs"}</span>
                    <ArrowRight className="h-4 w-4 opacity-60 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenTab?.("experiment")}
                  className="group rounded-[12px] border border-sage-support bg-ivory p-4 text-left transition-all hover:border-forest-muted hover:shadow-card"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-bold uppercase tracking-wider text-forest-muted">
                      Experiments
                    </span>
                    <FlaskConical className="h-5 w-5 text-forest-muted" />
                  </div>
                  <div className="mt-2 text-[24px] font-bold text-forest-deep">
                    {expCount} {expCount === 1 ? "Run" : "Runs"}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[14px] text-forest-deep/75">
                    <span>{expCount === 0 ? "Sandboxed runner" : "Metrics & logs"}</span>
                    <ArrowRight className="h-4 w-4 opacity-60 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              </div>
            </div>

            {/* Starter Prompts & Onboarding */}
            <div className="rounded-[16px] border border-sage-support bg-sage-pale/50 p-6">
              <div className="flex items-center gap-2 text-[18px] font-bold text-forest-deep">
                <Activity className="h-5 w-5 text-forest-muted" />
                <span>Start a Research Conversation</span>
              </div>
              <p className="mt-1 text-[16px] text-forest-deep/80">
                Select a prompt below or type your own question to coordinate the research agents:
              </p>
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {INITIAL_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => sendMessage(p)}
                    className="flex items-center justify-between gap-2 rounded-[12px] border border-sage-support bg-cream px-4 py-3 text-left text-[16px] font-medium text-forest-deep transition-all hover:border-forest-muted hover:bg-ivory hover:shadow-sm"
                  >
                    <span>{p}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-forest-muted" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-4xl space-y-5">
            {messages.map((m: ChatMessage) => (
              <div
                key={m.id}
                className={cn(
                  "flex flex-col gap-2.5",
                  m.role === "user" ? "items-end" : "items-start"
                )}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-[14px] border px-5 py-4 text-[17px] leading-relaxed shadow-card",
                    m.role === "user"
                      ? "border-forest-deep bg-forest-deep text-ivory"
                      : "border-sage-support bg-cream text-forest-deep"
                  )}
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>

                  {/* Inline citation chips */}
                  {m.citations?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-sage-support/60 pt-3">
                      {m.citations.map((c, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            openSourceAtCitation({
                              sourceId: c.source_id,
                              page: c.page || 1,
                              quote: c.quote,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-full border border-sage-support bg-sage-pale px-3 py-1 text-[14px] font-bold text-forest-deep transition-colors hover:bg-sage-support"
                        >
                          <FileText className="h-3.5 w-3.5 text-forest-muted" />
                          <span>
                            p.{c.page || 1} · {(c.source_title || c.quote).slice(0, 32)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Inline artifacts */}
                {m.artifact_ids?.map((aid) => {
                  const art = artifactMap.get(aid);
                  if (!art) return null;
                  return (
                    <div key={aid} className="w-full max-w-[96%]">
                      <ArtifactRenderer
                        artifact={art}
                        compact
                        onOpenInWorkspace={onOpenArtifact}
                      />
                    </div>
                  );
                })}
              </div>
            ))}

            {/* Streaming buffer */}
            {isStreaming && (
              <div className="flex flex-col items-start">
                <div className="min-h-[60px] max-w-[88%] rounded-[14px] border border-sage-support bg-cream px-5 py-4 text-[17px] leading-relaxed text-forest-deep shadow-card">
                  {streamingText || (
                    <span className="text-[16px] text-forest-muted">
                      Coordinating specialist agents…
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Pending approval cards */}
            {pendingApprovals.map((apr) => (
              <ApprovalCard
                key={apr.id}
                approval={apr}
                isPending={decideMut.isPending}
                onDecide={(decision, editedConfig) =>
                  decideMut.mutate({ approvalId: apr.id, decision, editedConfig })
                }
              />
            ))}
          </div>
        )}
      </div>

      {/* Suggested follow-ups */}
      {followups.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-sage-support/70 bg-ivory/90 px-6 py-2.5">
          {followups.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => sendMessage(f)}
              className="rounded-full border border-sage-support bg-sage-pale/80 px-3.5 py-1.5 text-[14px] font-bold text-forest-deep transition-colors hover:bg-sage-support"
            >
              {f}
            </button>
          ))}
        </div>
      )}

      {/* Agent Activity Strip */}
      {(latestEvent || latestRun) && (
        <div className="border-t border-sage-support bg-sage-pale/65 px-6 py-2.5 text-[15px]">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStripExpanded((v) => !v)}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
              <Bot className="h-4 w-4 shrink-0 text-forest-muted" />
              <span className="truncate font-bold text-forest-deep">
                {latestEvent
                  ? `${latestEvent.agent.replaceAll("_", " ")} · ${latestEvent.output_summary}`
                  : `Orchestrator · ${latestRun?.status}`}
              </span>
              {stripExpanded ? (
                <ChevronDown className="h-4 w-4 text-forest-muted" />
              ) : (
                <ChevronUp className="h-4 w-4 text-forest-muted" />
              )}
            </button>

            {latestRun && latestRun.status === "running" && (
              <button
                type="button"
                onClick={() => pauseMut.mutate()}
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-sage-support bg-ivory px-3 py-1 text-[14px] font-bold text-forest-deep hover:bg-sage-pale"
              >
                <Pause className="h-3.5 w-3.5" /> Pause
              </button>
            )}
          </div>

          {stripExpanded && (
            <div className="mt-2.5 space-y-2 border-t border-sage-support/70 pt-2.5">
              {agentEvents.slice(-5).map((ev) => (
                <div key={ev.id} className="flex items-center justify-between gap-3 text-[15px]">
                  <span className="text-forest-deep">
                    <strong>{ev.agent}</strong> ({ev.tool}): {ev.output_summary}
                  </span>
                  <span className="text-[14px] font-bold text-forest-muted">{ev.status}</span>
                </div>
              ))}
              {latestRun && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (redirectText.trim()) redirectMut.mutate();
                  }}
                  className="mt-2 flex gap-2"
                >
                  <input
                    type="text"
                    value={redirectText}
                    onChange={(e) => setRedirectText(e.target.value)}
                    placeholder="Redirect agent team to a new instruction…"
                    className="h-9 flex-1 rounded-[8px] border border-sage-support bg-ivory px-3 text-[15px] text-forest-deep"
                  />
                  <button
                    type="submit"
                    className="rounded-[8px] border border-sage-support bg-ivory px-3.5 text-[14px] font-bold text-forest-deep hover:bg-sage-pale"
                  >
                    Redirect
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="border-t border-sage-support bg-cream px-6 py-4"
      >
        <div className="mx-auto flex max-w-4xl items-end gap-3 rounded-[14px] border border-sage-support bg-ivory p-2.5 shadow-card focus-within:border-forest-muted">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder="Ask a research question, compare papers, or run an experiment…"
            aria-label="Research conversation input"
            className="min-h-[52px] flex-1 resize-none bg-transparent px-3 py-1.5 text-[17px] text-forest-deep placeholder:text-forest-muted/70 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isStreaming || !input.trim()}
            aria-label="Send message"
            className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-forest-deep px-5 text-[16px] font-bold text-ivory shadow-sm transition-colors hover:bg-forest-muted disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>Send</span>
            <CornerDownLeft className="h-3.5 w-3.5 opacity-75" />
          </button>
        </div>
      </form>
    </div>
  );
}
