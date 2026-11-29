"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { SettingsModal } from "@/components/settings/SettingsModal";
import {
  Activity,
  BookOpen,
  Bookmark,
  Bot,
  Clock,
  FlaskConical,
  FolderPlus,
  GitBranch,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  Settings,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type WorkspaceTab =
  | "graph"
  | "sources"
  | "artifacts"
  | "experiment"
  | "agents"
  | "timeline";

export type AdaptiveMode = "explore" | "investigate" | "execute" | "review";

interface AppShellProps {
  workspaceTitle?: string;
  recentWorkspaces?: Array<{ id: string; title: string; saved?: boolean }>;
  isSaved?: boolean;
  onToggleSave?: () => void;
  onNewWorkspace?: () => void;
  onSelectWorkspace?: (id: string) => void;
  centerContent?: React.ReactNode;
  workspaceContent?: (activeTab: WorkspaceTab) => React.ReactNode;
  activeTab?: WorkspaceTab;
  onTabChange?: (tab: WorkspaceTab) => void;
  panelOpen?: boolean;
  onPanelOpenChange?: (open: boolean) => void;
  adaptiveMode?: AdaptiveMode;
  onAdaptiveModeChange?: (mode: AdaptiveMode) => void;
  researchQuestion?: string;
  onSaveWorkspace?: (patch: { title: string; research_question: string }) => Promise<void> | void;
}

const TABS: Array<{ id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "graph", label: "Graph", icon: GitBranch },
  { id: "sources", label: "Sources", icon: BookOpen },
  { id: "artifacts", label: "Artifacts", icon: Layers },
  { id: "experiment", label: "Experiment", icon: FlaskConical },
  { id: "agents", label: "Agents", icon: Bot },
  { id: "timeline", label: "Timeline", icon: Activity },
];

const MODES: Array<{ id: AdaptiveMode; label: string }> = [
  { id: "explore", label: "Explore" },
  { id: "investigate", label: "Investigate" },
  { id: "execute", label: "Execute" },
  { id: "review", label: "Review" },
];

export function AppShell({
  workspaceTitle = "Untitled Research Workspace",
  recentWorkspaces = [],
  isSaved = false,
  onToggleSave,
  onNewWorkspace,
  onSelectWorkspace,
  centerContent,
  workspaceContent,
  activeTab: controlledTab,
  onTabChange,
  panelOpen: controlledOpen,
  onPanelOpenChange,
  adaptiveMode = "explore",
  onAdaptiveModeChange,
  researchQuestion,
  onSaveWorkspace,
}: AppShellProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [internalTab, setInternalTab] = useState<WorkspaceTab>("graph");
  const [internalOpen, setInternalOpen] = useState(false);

  const activeTab = controlledTab ?? internalTab;
  const panelOpen = controlledOpen ?? internalOpen;

  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onPanelOpenChange?.(next);
  };

  const openTab = (tab: WorkspaceTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
    setOpen(true);
  };

  useEffect(() => {
    if (!panelOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panelOpen]);

  return (
    <div className="flex h-screen min-w-[1024px] w-full overflow-hidden bg-ivory text-forest-deep">
      {/* Left Navigation */}
      <aside
        aria-label="Primary navigation"
        className="flex w-60 shrink-0 flex-col border-r border-sage-support bg-sage-pale/70 px-3 py-4"
      >
        <Link href="/" className="mb-5 flex items-center gap-2.5 rounded-[10px] px-2 py-1 hover:bg-sage-support/40">
          <div className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-sage-support bg-forest-muted text-ivory">
            <GitBranch className="h-4 w-4" />
          </div>
          <div>
            <div className="font-serif text-base font-semibold tracking-tight text-forest-deep">
              ResearchGraph
            </div>
            <div className="text-[11px] text-forest-muted">Living Research Studio</div>
          </div>
        </Link>

        <button
          type="button"
          onClick={onNewWorkspace}
          className="mb-4 flex w-full items-center gap-2 rounded-[10px] border border-forest-muted bg-forest-muted px-3 py-2 text-sm font-medium text-ivory transition-colors hover:bg-forest-deep"
        >
          <FolderPlus className="h-4 w-4" />
          <span>New workspace</span>
        </button>

        <nav className="flex-1 space-y-5 overflow-y-auto px-1">
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-forest-muted">
              <Clock className="h-3.5 w-3.5" />
              <span>Recent</span>
            </div>
            {recentWorkspaces.length === 0 ? (
              <p className="px-2 text-xs text-forest-deep/60">No recent workspaces yet</p>
            ) : (
              <ul className="space-y-1">
                {recentWorkspaces.map((ws) => (
                  <li key={ws.id}>
                    <button
                      type="button"
                      onClick={() => onSelectWorkspace?.(ws.id)}
                      className="w-full truncate rounded-[10px] px-2 py-1.5 text-left text-sm text-forest-deep hover:bg-sage-support/50"
                    >
                      {ws.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-forest-muted">
              <Bookmark className="h-3.5 w-3.5" />
              <span>Saved</span>
            </div>
            {recentWorkspaces.filter((w) => w.saved).length === 0 ? (
              <p className="px-2 text-xs text-forest-deep/60">Saved snapshots appear here</p>
            ) : (
              <ul className="space-y-1">
                {recentWorkspaces
                  .filter((w) => w.saved)
                  .map((ws) => (
                    <li key={ws.id}>
                      <button
                        type="button"
                        onClick={() => onSelectWorkspace?.(ws.id)}
                        className="w-full truncate rounded-[10px] px-2 py-1.5 text-left text-sm text-forest-deep hover:bg-sage-support/50"
                      >
                        {ws.title}
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </nav>

        <div className="mt-auto border-t border-sage-support pt-3">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex w-full items-center gap-2 rounded-[10px] px-2 py-2 text-sm text-forest-deep/80 hover:bg-sage-support/50"
          >
            <Settings className="h-4 w-4 text-forest-muted" />
            <span>Settings</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area: Full-Width Chat + Full-Space Right Slider Drawer */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Row 1) */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-sage-support bg-ivory px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <h1 className="truncate font-serif text-lg font-medium text-forest-deep">
              {workspaceTitle}
            </h1>
            {onToggleSave && (
              <button
                type="button"
                onClick={onToggleSave}
                className="shrink-0 rounded-full border border-sage-support bg-ivory px-2.5 py-0.5 text-xs font-medium text-forest-deep hover:bg-sage-pale"
              >
                {isSaved ? "Saved" : "Save"}
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div
              role="group"
              aria-label="Workspace state"
              className="flex h-9 items-center rounded-[10px] border border-sage-support bg-sage-pale p-0.5"
            >
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onAdaptiveModeChange?.(m.id)}
                  className={cn(
                    "h-7 rounded-[8px] px-2.5 text-xs font-medium transition-colors",
                    adaptiveMode === m.id
                      ? "border border-sage-support bg-ivory text-forest-deep"
                      : "text-forest-deep/75 hover:text-forest-deep"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setOpen(!panelOpen)}
              className="flex h-9 items-center gap-1.5 rounded-[10px] border border-sage-support bg-sage-pale px-3 text-xs font-medium text-forest-deep hover:bg-sage-support/60"
            >
              {panelOpen ? (
                <>
                  <PanelRightClose className="h-3.5 w-3.5" />
                  <span>Back to chat</span>
                </>
              ) : (
                <>
                  <PanelRightOpen className="h-3.5 w-3.5" />
                  <span>Workspace</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Workspace Tab Strip (Row 2) */}
        <div
          role="tablist"
          aria-label="Workspace views"
          className="flex shrink-0 items-center border-b border-sage-support bg-sage-tint px-4 py-1.5"
        >
          <div className="flex items-center gap-1">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = panelOpen && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => openTab(tab.id)}
                  className={cn(
                    "flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-medium transition-colors",
                    selected
                      ? "border border-forest-muted bg-forest-muted text-ivory"
                      : "text-forest-deep/80 hover:bg-sage-pale hover:text-forest-deep"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content Stack: Central Conversation underneath + Full-Space Right Slider */}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main className="flex min-w-0 flex-1 flex-col bg-ivory">
            {centerContent ?? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-[12px] border border-sage-support bg-sage-pale text-forest-muted">
                  <Sparkles className="h-5 w-5" />
                </div>
                <h2 className="font-serif text-xl font-medium text-forest-deep">
                  Begin with a research question
                </h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-forest-deep/75">
                  Ask a question, import a paper PDF or URL, or compare methodologies. Your living
                  knowledge graph and artifacts evolve alongside the conversation.
                </p>
              </div>
            )}
          </main>

          <AnimatePresence>
            {panelOpen && (
              <motion.section
                key="workspace-slider"
                aria-label="Contextual workspace"
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 z-30 flex min-h-0 flex-col bg-sage-pale"
              >
                <div
                  className={cn(
                    "flex min-h-0 flex-1 flex-col",
                    activeTab === "graph" ? "overflow-hidden p-3" : "overflow-auto p-4"
                  )}
                >
                  {workspaceContent ? (
                    workspaceContent(activeTab)
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center rounded-[12px] border border-dashed border-sage-support bg-ivory p-8 text-center">
                      <p className="font-serif text-base font-medium text-forest-deep">
                        Empty {activeTab} view
                      </p>
                      <p className="mt-1 text-xs text-forest-deep/75">
                        Add a source or start a research prompt to populate this workspace view.
                      </p>
                    </div>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>
      </div>
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        workspaceTitle={workspaceTitle}
        researchQuestion={researchQuestion}
        onSaveWorkspace={onSaveWorkspace}
      />
    </div>
  );
}
