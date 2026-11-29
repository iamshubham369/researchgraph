"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ExternalLink, RefreshCw, RotateCcw, Server, SlidersHorizontal, X } from "lucide-react";
import { API_BASE } from "@/lib/api";
import { useWorkspaceStore, type GraphLayoutMode, type GraphViewMode } from "@/store/workspaceStore";
import type { AdaptiveMode } from "@/components/shell/AppShell";
import { cn } from "@/lib/utils";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  workspaceTitle?: string;
  researchQuestion?: string;
  onSaveWorkspace?: (patch: { title: string; research_question: string }) => Promise<void> | void;
}

export function SettingsModal({
  open,
  onClose,
  workspaceTitle,
  researchQuestion,
  onSaveWorkspace,
}: SettingsModalProps) {
  const {
    layoutMode,
    viewMode,
    showRejected,
    adaptiveMode,
    setLayoutMode,
    setViewMode,
    setShowRejected,
    setAdaptiveMode,
  } = useWorkspaceStore();

  const [titleDraft, setTitleDraft] = useState(workspaceTitle ?? "");
  const [questionDraft, setQuestionDraft] = useState(researchQuestion ?? "");
  const [savingWs, setSavingWs] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [healthStatus, setHealthStatus] = useState<"checking" | "online" | "offline">("checking");

  useEffect(() => {
    setTitleDraft(workspaceTitle ?? "");
    setQuestionDraft(researchQuestion ?? "");
  }, [workspaceTitle, researchQuestion, open]);

  const checkHealth = async () => {
    setHealthStatus("checking");
    try {
      const res = await fetch(`${API_BASE}/health`, { cache: "no-store" });
      setHealthStatus(res.ok ? "online" : "offline");
    } catch {
      setHealthStatus("offline");
    }
  };

  useEffect(() => {
    if (!open) return;
    checkHealth();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSaveWorkspace = async () => {
    if (!onSaveWorkspace) return;
    setSavingWs(true);
    try {
      await onSaveWorkspace({
        title: titleDraft.trim() || workspaceTitle || "Untitled Workspace",
        research_question: questionDraft.trim(),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSavingWs(false);
    }
  };

  const handleReset = () => {
    setLayoutMode("force");
    setViewMode("graph");
    setShowRejected(false);
    setAdaptiveMode("explore");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-deep/35 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Workspace settings"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[16px] border border-sage-support bg-ivory text-forest-deep shadow-float"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-sage-support bg-sage-pale/70 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-forest-muted" />
            <h2 className="font-serif text-base font-medium text-forest-deep">
              Studio Settings
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="rounded-[8px] p-1 text-forest-deep/70 hover:bg-sage-support/60 hover:text-forest-deep"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {/* Active Workspace section */}
          {onSaveWorkspace && (
            <section className="space-y-2.5 rounded-[12px] border border-sage-support bg-sage-tint/70 p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-forest-deep/80">
                Active Workspace
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-forest-deep/80">
                  Title
                </label>
                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  className="h-9 w-full rounded-[8px] border border-sage-support bg-ivory px-2.5 text-xs text-forest-deep"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-forest-deep/80">
                  Research Question
                </label>
                <textarea
                  rows={2}
                  value={questionDraft}
                  onChange={(e) => setQuestionDraft(e.target.value)}
                  className="w-full rounded-[8px] border border-sage-support bg-ivory p-2.5 text-xs text-forest-deep"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-forest-muted">
                  {savedNotice ? (
                    <span className="inline-flex items-center gap-1 font-medium text-forest-deep">
                      <CheckCircle2 className="h-3.5 w-3.5 text-forest-muted" />
                      Saved
                    </span>
                  ) : (
                    "Updates workspace metadata"
                  )}
                </span>
                <button
                  type="button"
                  disabled={savingWs}
                  onClick={handleSaveWorkspace}
                  className="h-8 rounded-[8px] bg-forest-muted px-3 text-xs font-medium text-ivory hover:bg-forest-deep disabled:opacity-60"
                >
                  {savingWs ? "Saving…" : "Save workspace"}
                </button>
              </div>
            </section>
          )}

          {/* Graph & View Preferences */}
          <section className="space-y-3 rounded-[12px] border border-sage-support bg-ivory p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-forest-deep/80">
              Graph &amp; Studio Preferences
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-forest-deep">Graph Layout</div>
                <div className="text-[11px] text-forest-deep/70">
                  Organic force-directed or layered hierarchy
                </div>
              </div>
              <div className="flex rounded-[8px] border border-sage-support bg-sage-pale/60 p-0.5">
                {(["force", "layered"] as GraphLayoutMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setLayoutMode(mode)}
                    className={cn(
                      "rounded-[6px] px-2.5 py-1 text-[11px] font-medium capitalize transition-colors",
                      layoutMode === mode
                        ? "border border-sage-support bg-ivory text-forest-deep"
                        : "text-forest-deep/75 hover:text-forest-deep"
                    )}
                  >
                    {mode === "force" ? "Organic" : "Layered"}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-forest-deep">Default View</div>
                <div className="text-[11px] text-forest-deep/70">
                  Canvas, structured table, or card grid
                </div>
              </div>
              <div className="flex rounded-[8px] border border-sage-support bg-sage-pale/60 p-0.5">
                {(["graph", "list", "grid"] as GraphViewMode[]).map((vm) => (
                  <button
                    key={vm}
                    type="button"
                    onClick={() => setViewMode(vm)}
                    className={cn(
                      "rounded-[6px] px-2.5 py-1 text-[11px] font-medium capitalize transition-colors",
                      viewMode === vm
                        ? "border border-sage-support bg-ivory text-forest-deep"
                        : "text-forest-deep/75 hover:text-forest-deep"
                    )}
                  >
                    {vm}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-forest-deep">Adaptive Mode</div>
                <div className="text-[11px] text-forest-deep/70">
                  Current orchestrator workflow stage
                </div>
              </div>
              <select
                aria-label="Adaptive mode preference"
                value={adaptiveMode}
                onChange={(e) => setAdaptiveMode(e.target.value as AdaptiveMode)}
                className="h-8 rounded-[8px] border border-sage-support bg-ivory px-2 text-[11px] font-medium capitalize text-forest-deep"
              >
                <option value="explore">Explore</option>
                <option value="investigate">Investigate</option>
                <option value="execute">Execute</option>
                <option value="review">Review</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-forest-deep">Show Rejected Edges</div>
                <div className="text-[11px] text-forest-deep/70">
                  Display rejected relations on the graph canvas
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showRejected}
                onClick={() => setShowRejected(!showRejected)}
                className={cn(
                  "h-7 rounded-full border px-3 text-[11px] font-medium transition-colors",
                  showRejected
                    ? "border-forest-muted bg-forest-muted text-ivory"
                    : "border-sage-support bg-sage-pale text-forest-deep"
                )}
              >
                {showRejected ? "Visible" : "Hidden"}
              </button>
            </div>
          </section>

          {/* Backend Connection */}
          <section className="space-y-2.5 rounded-[12px] border border-sage-support bg-sage-pale/40 p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-forest-deep/80">
                <Server className="h-3.5 w-3.5 text-forest-muted" />
                <span>API Connection</span>
              </div>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-medium",
                  healthStatus === "online"
                    ? "bg-forest-muted text-ivory"
                    : healthStatus === "offline"
                    ? "bg-clay/20 text-clay"
                    : "bg-sage-support text-forest-deep"
                )}
              >
                {healthStatus === "online"
                  ? "Connected"
                  : healthStatus === "offline"
                  ? "Offline"
                  : "Checking…"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <code className="truncate rounded bg-ivory px-2 py-1 font-mono text-[11px] text-forest-deep/85">
                {API_BASE}
              </code>
              <button
                type="button"
                onClick={checkHealth}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[8px] border border-sage-support bg-ivory px-2.5 text-[11px] font-medium text-forest-deep hover:bg-sage-pale"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Recheck</span>
              </button>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-sage-support bg-sage-pale/50 px-5 py-3 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-sage-support bg-ivory px-2.5 text-[11px] font-medium text-forest-deep hover:bg-sage-pale"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset defaults</span>
            </button>
            <Link
              href="/"
              onClick={onClose}
              className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-sage-support bg-ivory px-2.5 text-[11px] font-medium text-forest-deep hover:bg-sage-pale"
            >
              <ExternalLink className="h-3 w-3" />
              <span>Landing page</span>
            </Link>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-[8px] bg-forest-muted px-3.5 text-xs font-medium text-ivory hover:bg-forest-deep"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
