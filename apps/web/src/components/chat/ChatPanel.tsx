"use client";

import React, { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  Edit3,
  FileText,
  Pause,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { API_BASE, api } from "@/lib/api";
import type { Approval, Artifact, ChatMessage } from "@/lib/types";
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
      className="rounded-[12px] border border-ochre bg-ivory p-3.5 shadow-float"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-ochre" />
          <span className="font-serif text-sm font-medium text-forest-deep">
            Approval required: {approval.action.replaceAll("_", " ")}
          </span>
        </div>
        <span className="rounded-full border border-ochre/60 bg-ochre/15 px-2 py-0.5 text-[10px] font-medium uppercase text-forest-deep">
          {approval.status}
        </span>
      </div>

      <p className="mb-2 text-xs text-forest-deep/85">{approval.risk_note}</p>

      <div className="space-y-1.5 rounded-[8px] border border-sage-support bg-sage-pale/45 p-2.5 text-[11px]">
        <div>
          <span className="font-medium text-forest-muted">Command:</span>{" "}
          <code className="font-mono text-forest-deep">{approval.command_preview}</code>
        </div>
        <div>
          <span className="font-medium text-forest-muted">Working dir:</span>{" "}
          <code className="font-mono text-forest-deep">{approval.working_dir}</code>
        </div>
        <div>
          <span className="font-medium text-forest-muted">Limits:</span>{" "}
          <code className="font-mono text-forest-deep">
            {JSON.stringify(approval.resource_limits)}
          </code>
        </div>
      </div>

      {editing && (
        <div className="mt-2.5 flex items-center gap-2 rounded-[8px] border border-sage-support bg-sage-pale/40 p-2 text-xs">
          <label className="text-forest-muted">Epochs:</label>
          <input
            type="number"
            min={1}
            max={20}
            value={epochs}
            onChange={(e) => setEpochs(e.target.value)}
            className="w-20 rounded border border-sage-support bg-ivory px-2 py-1 text-xs"
          />
          <button
            type="button"
            disabled={isPending}
            onClick={() => onDecide("edited", { config: { epochs: Number(epochs) || 5 } })}
            className="rounded-[6px] bg-forest-muted px-2.5 py-1 text-[11px] font-medium text-ivory"
          >
            Save & Run
          </button>
        </div>
      )}

      {approval.status === "pending" && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={() => onDecide("approved")}
            className="inline-flex items-center gap-1 rounded-[8px] bg-forest-muted px-3 py-1.5 text-xs font-medium text-ivory hover:bg-forest-deep disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Approve</span>
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center gap-1 rounded-[8px] border border-sage-support bg-sage-pale px-3 py-1.5 text-xs font-medium text-forest-deep hover:bg-sage-support disabled:opacity-50"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => onDecide("rejected")}
            className="inline-flex items-center gap-1 rounded-[8px] border border-clay/60 bg-ivory px-3 py-1.5 text-xs font-medium text-clay hover:bg-clay/10 disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" />
            <span>Reject</span>
          </button>
        </div>
      )}
    </div>
  );
}

export function ChatPanel({
  workspaceId,
  researchQuestion,
  onOpenArtifact,
}: {
  workspaceId: string;
  researchQuestion?: string;
  onOpenArtifact: (artifact: Artifact) => void;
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

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Message stream */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {messages.length === 0 && !isStreaming ? (
          <div className="mx-auto mt-10 max-w-lg rounded-[12px] border border-sage-support bg-sage-pale/45 p-6 text-center">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-sage-support bg-ivory text-forest-muted">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="font-serif text-xl font-medium text-forest-deep">
              {researchQuestion || "Begin with a research question"}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-forest-deep/75">
              Ask ResearchGraph to read and compare papers, surface gaps, or run a controlled reproduction experiment.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {INITIAL_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => sendMessage(p)}
                  className="rounded-full border border-sage-support bg-ivory px-3 py-1.5 text-xs text-forest-deep hover:bg-sage-pale"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((m: ChatMessage) => (
              <div
                key={m.id}
                className={cn(
                  "flex flex-col gap-2",
                  m.role === "user" ? "items-end" : "items-start"
                )}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-[12px] border px-4 py-3 text-sm leading-relaxed",
                    m.role === "user"
                      ? "border-forest-muted bg-forest-muted text-ivory"
                      : "border-sage-support bg-ivory text-forest-deep"
                  )}
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>

                  {/* Inline citation chips */}
                  {m.citations?.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-sage-support/60 pt-2">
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
                          className="inline-flex items-center gap-1 rounded-full border border-sage-support bg-sage-pale px-2 py-0.5 text-[11px] font-medium text-forest-deep hover:bg-sage-support"
                        >
                          <FileText className="h-3 w-3 text-forest-muted" />
                          <span>
                            p.{c.page || 1} · {(c.source_title || c.quote).slice(0, 28)}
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
                    <div key={aid} className="w-full max-w-[94%]">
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

            {/* Streaming buffer with reserved height to avoid layout jump */}
            {isStreaming && (
              <div className="flex flex-col items-start">
                <div className="min-h-[52px] max-w-[88%] rounded-[12px] border border-sage-support bg-ivory px-4 py-3 text-sm leading-relaxed text-forest-deep">
                  {streamingText || (
                    <span className="text-xs text-forest-muted">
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
          </>
        )}
      </div>

      {/* Suggested follow-ups */}
      {followups.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-sage-support/70 bg-ivory/80 px-5 py-2">
          {followups.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => sendMessage(f)}
              className="rounded-full border border-sage-support bg-sage-pale/70 px-2.5 py-1 text-[11px] font-medium text-forest-deep hover:bg-sage-support"
            >
              {f}
            </button>
          ))}
        </div>
      )}

      {/* Agent Activity Strip */}
      {(latestEvent || latestRun) && (
        <div className="border-t border-sage-support bg-sage-pale/55 px-4 py-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setStripExpanded((v) => !v)}
              className="flex min-w-0 items-center gap-2 text-left"
            >
              <Bot className="h-3.5 w-3.5 shrink-0 text-forest-muted" />
              <span className="truncate font-medium text-forest-deep">
                {latestEvent
                  ? `${latestEvent.agent.replaceAll("_", " ")} · ${latestEvent.output_summary}`
                  : `Orchestrator · ${latestRun?.status}`}
              </span>
              {stripExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-forest-muted" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5 text-forest-muted" />
              )}
            </button>

            {latestRun && latestRun.status === "running" && (
              <button
                type="button"
                onClick={() => pauseMut.mutate()}
                className="inline-flex items-center gap-1 rounded-[6px] border border-sage-support bg-ivory px-2 py-0.5 text-[11px]"
              >
                <Pause className="h-3 w-3" /> Pause
              </button>
            )}
          </div>

          {stripExpanded && (
            <div className="mt-2 space-y-1.5 border-t border-sage-support/70 pt-2">
              {agentEvents.slice(-5).map((ev) => (
                <div key={ev.id} className="flex items-center justify-between text-[11px]">
                  <span className="text-forest-deep">
                    <strong>{ev.agent}</strong> ({ev.tool}): {ev.output_summary}
                  </span>
                  <span className="text-forest-muted">{ev.status}</span>
                </div>
              ))}
              {latestRun && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (redirectText.trim()) redirectMut.mutate();
                  }}
                  className="mt-1.5 flex gap-1.5"
                >
                  <input
                    type="text"
                    value={redirectText}
                    onChange={(e) => setRedirectText(e.target.value)}
                    placeholder="Redirect agent team to a new instruction…"
                    className="h-7 flex-1 rounded-[6px] border border-sage-support bg-ivory px-2 text-[11px]"
                  />
                  <button
                    type="submit"
                    className="rounded-[6px] border border-sage-support bg-ivory px-2 text-[11px] font-medium"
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
        className="border-t border-sage-support bg-ivory px-4 py-3"
      >
        <div className="flex items-end gap-2 rounded-[12px] border border-sage-support bg-sage-pale/30 p-2">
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
            className="min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1 text-sm text-forest-deep placeholder:text-forest-muted/70 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isStreaming || !input.trim()}
            aria-label="Send message"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-forest-muted px-3.5 text-xs font-medium text-ivory hover:bg-forest-deep disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Send</span>
            <CornerDownLeft className="h-3 w-3 opacity-70" />
          </button>
        </div>
      </form>
    </div>
  );
}

