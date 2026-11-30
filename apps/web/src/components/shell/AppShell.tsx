"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { SettingsModal } from "@/components/settings/SettingsModal";
import {
  Activity,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FlaskConical,
  FolderPlus,
  GitBranch,
  Layers,
  Menu,
  MessageSquare,
  PanelRightOpen,
  Search,
  Settings,
  Sparkles,
  X,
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
  workspaceId?: string;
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
  workspaceId,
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

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wsSearch, setWsSearch] = useState("");

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(workspaceTitle);
  const [savingTitle, setSavingTitle] = useState(false);

  useEffect(() => {
    setTitleDraft(workspaceTitle);
  }, [workspaceTitle]);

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

  const filteredWorkspaces = useMemo(() => {
    const q = wsSearch.trim().toLowerCase();
    if (!q) return recentWorkspaces;
    return recentWorkspaces.filter((w) => w.title.toLowerCase().includes(q));
  }, [recentWorkspaces, wsSearch]);

  const savedWorkspaces = useMemo(
    () => filteredWorkspaces.filter((w) => w.saved),
    [filteredWorkspaces]
  );

  const handleCommitTitle = async () => {
    const trimmed = titleDraft.trim();
    setEditingTitle(false);
    if (!trimmed || trimmed === workspaceTitle || !onSaveWorkspace) {
      setTitleDraft(workspaceTitle);
      return;
    }
    setSavingTitle(true);
    try {
      await onSaveWorkspace({
        title: trimmed,
        research_question: researchQuestion ?? "",
      });
    } finally {
      setSavingTitle(false);
    }
  };

  const sidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col">
      {/* Brand Header */}
      <div className="flex items-center justify-between gap-2 border-b border-sage-support/80 pb-4">
        <Link
          href="/"
          className={cn(
            "flex items-center gap-3 rounded-[12px] p-1.5 transition-colors hover:bg-sage-support/40",
            sidebarCollapsed && !isMobile && "mx-auto"
          )}
          title="ResearchGraph Home"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-forest-deep text-ivory shadow-sm">
            <GitBranch className="h-5 w-5" />
          </div>
          {(!sidebarCollapsed || isMobile) && (
            <div className="min-w-0">
              <div className="truncate text-[19px] font-bold leading-tight text-forest-deep">
                ResearchGraph
              </div>
              <div className="text-[14px] text-forest-muted">Academic Studio</div>
            </div>
          )}
        </Link>

        {!isMobile ? (
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-sage-support bg-ivory text-forest-deep transition-colors hover:bg-sage-support/60"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-sage-support bg-ivory text-forest-deep"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Primary Action */}
      <div className="pt-4">
        <button
          type="button"
          onClick={() => {
            onNewWorkspace?.();
            if (isMobile) setMobileMenuOpen(false);
          }}
          title="New workspace"
          className={cn(
            "flex w-full items-center justify-center gap-2.5 rounded-[12px] bg-forest-deep px-3.5 py-2.5 text-[16px] font-bold text-ivory shadow-sm transition-colors hover:bg-forest-muted",
            sidebarCollapsed && !isMobile && "px-0"
          )}
        >
          <FolderPlus className="h-5 w-5 shrink-0" />
          {(!sidebarCollapsed || isMobile) && <span>New Workspace</span>}
        </button>
      </div>

      {/* Search Workspaces */}
      {(!sidebarCollapsed || isMobile) && (
        <div className="mt-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-muted" />
            <input
              type="search"
              value={wsSearch}
              onChange={(e) => setWsSearch(e.target.value)}
              placeholder="Search workspaces..."
              aria-label="Search workspaces"
              className="h-10 w-full rounded-[10px] border border-sage-support bg-ivory pl-9 pr-3 text-[15px] text-forest-deep placeholder:text-forest-muted/70 focus:border-forest-muted focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Navigation Sections */}
      <nav className="mt-5 flex-1 space-y-6 overflow-y-auto pr-1">
        {/* Recent Workspaces */}
        <div>
          {(!sidebarCollapsed || isMobile) && (
            <div className="mb-2 flex items-center gap-2 px-2 text-[14px] font-bold uppercase tracking-wider text-forest-muted">
              <Clock className="h-4 w-4" />
              <span>Recent</span>
            </div>
          )}
          {filteredWorkspaces.length === 0 ? (
            (!sidebarCollapsed || isMobile) && (
              <p className="px-2 text-[15px] text-forest-deep/65">
                {wsSearch ? "No matching workspaces" : "No recent workspaces yet"}
              </p>
            )
          ) : (
            <ul className="space-y-1.5">
              {filteredWorkspaces.map((ws) => {
                const isActive = ws.id === workspaceId;
                return (
                  <li key={ws.id}>
                    <button
                      type="button"
                      title={ws.title}
                      onClick={() => {
                        onSelectWorkspace?.(ws.id);
                        if (isMobile) setMobileMenuOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-[16px] transition-colors",
                        isActive
                          ? "bg-forest-muted font-bold text-ivory shadow-sm"
                          : "text-forest-deep hover:bg-sage-support/60",
                        sidebarCollapsed && !isMobile && "justify-center px-0"
                      )}
                    >
                      <GitBranch className="h-4 w-4 shrink-0" />
                      {(!sidebarCollapsed || isMobile) && (
                        <span className="min-w-0 flex-1 truncate">{ws.title}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Saved Workspaces */}
        <div className="border-t border-sage-support/70 pt-4">
          {(!sidebarCollapsed || isMobile) && (
            <div className="mb-2 flex items-center gap-2 px-2 text-[14px] font-bold uppercase tracking-wider text-forest-muted">
              <Bookmark className="h-4 w-4" />
              <span>Saved</span>
            </div>
          )}
          {savedWorkspaces.length === 0 ? (
            (!sidebarCollapsed || isMobile) && (
              <p className="px-2 text-[15px] text-forest-deep/65">
                Saved snapshots appear here
              </p>
            )
          ) : (
            <ul className="space-y-1.5">
              {savedWorkspaces.map((ws) => {
                const isActive = ws.id === workspaceId;
                return (
                  <li key={ws.id}>
                    <button
                      type="button"
                      title={ws.title}
                      onClick={() => {
                        onSelectWorkspace?.(ws.id);
                        if (isMobile) setMobileMenuOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-[16px] transition-colors",
                        isActive
                          ? "bg-forest-muted font-bold text-ivory shadow-sm"
                          : "text-forest-deep hover:bg-sage-support/60",
                        sidebarCollapsed && !isMobile && "justify-center px-0"
                      )}
                    >
                      <BookmarkCheck className="h-4 w-4 shrink-0" />
                      {(!sidebarCollapsed || isMobile) && (
                        <span className="min-w-0 flex-1 truncate">{ws.title}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </nav>

      {/* Bottom Settings */}
      <div className="mt-auto border-t border-sage-support pt-3">
        <button
          type="button"
          title="Settings"
          onClick={() => {
            setSettingsOpen(true);
            if (isMobile) setMobileMenuOpen(false);
          }}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[16px] font-medium text-forest-deep transition-colors hover:bg-sage-support/60",
            sidebarCollapsed && !isMobile && "justify-center px-0"
          )}
        >
          <Settings className="h-5 w-5 shrink-0 text-forest-muted" />
          {(!sidebarCollapsed || isMobile) && <span>Settings</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-ivory text-forest-deep">
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={cn(
          "hidden shrink-0 flex-col border-r border-sage-support bg-sage-pale/75 p-4 transition-all duration-200 lg:flex",
          sidebarCollapsed ? "w-[76px]" : "w-[272px]"
        )}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-forest-deep/35 backdrop-blur-sm"
            />
            <motion.aside
              aria-label="Mobile navigation"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.22 }}
              className="relative z-10 flex h-full w-[280px] flex-col border-r border-sage-support bg-sage-pale p-4 shadow-float"
            >
              {sidebarContent(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-sage-support bg-cream px-5 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-sage-support bg-ivory text-forest-deep lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            {editingTitle && onSaveWorkspace ? (
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={handleCommitTitle}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCommitTitle();
                    if (e.key === "Escape") {
                      setTitleDraft(workspaceTitle);
                      setEditingTitle(false);
                    }
                  }}
                  aria-label="Edit workspace title"
                  className="w-full max-w-md rounded-[10px] border border-forest-muted bg-ivory px-3 py-1.5 text-[24px] font-bold text-forest-deep focus:outline-none"
                />
              </div>
            ) : (
              <div className="flex min-w-0 items-center gap-2.5">
                <h1
                  className="truncate text-[26px] font-bold leading-tight text-forest-deep sm:text-[30px]"
                  title={workspaceTitle}
                >
                  {workspaceTitle}
                </h1>
                {onSaveWorkspace && (
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    aria-label="Rename workspace"
                    title="Rename workspace"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-forest-muted transition-colors hover:bg-sage-pale hover:text-forest-deep"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}

            {/* Save Status Indicator & Save Button */}
            <div className="hidden items-center gap-2 sm:flex">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[14px] font-medium",
                  isSaved
                    ? "border-forest-muted/40 bg-sage-pale text-forest-deep"
                    : "border-sage-support bg-ivory text-forest-muted"
                )}
              >
                {savingTitle ? (
                  "Saving..."
                ) : isSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-forest-muted" />
                    <span>Saved</span>
                  </>
                ) : (
                  "Draft"
                )}
              </span>

              {onToggleSave && (
                <button
                  type="button"
                  onClick={onToggleSave}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border px-3.5 text-[15px] font-bold transition-colors",
                    isSaved
                      ? "border-forest-muted bg-forest-muted text-ivory hover:bg-forest-deep"
                      : "border-sage-support bg-ivory text-forest-deep hover:bg-sage-pale"
                  )}
                >
                  <Bookmark className="h-4 w-4" />
                  <span>{isSaved ? "Saved" : "Save"}</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Explore / Investigate / Execute / Review Navigation */}
            <div
              role="group"
              aria-label="Workspace state"
              className="flex items-center rounded-[12px] border border-sage-support bg-sage-pale p-1"
            >
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onAdaptiveModeChange?.(m.id)}
                  className={cn(
                    "rounded-[9px] px-3 py-1.5 text-[15px] font-bold transition-all",
                    adaptiveMode === m.id
                      ? "bg-forest-deep text-ivory shadow-sm"
                      : "text-forest-deep/80 hover:bg-ivory/70 hover:text-forest-deep"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setOpen(!panelOpen)}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-sage-support bg-ivory px-4 text-[15px] font-bold text-forest-deep shadow-sm transition-colors hover:bg-sage-pale"
            >
              {panelOpen ? (
                <>
                  <MessageSquare className="h-4 w-4 text-forest-muted" />
                  <span>Back to chat</span>
                </>
              ) : (
                <>
                  <PanelRightOpen className="h-4 w-4 text-forest-muted" />
                  <span>Workspace</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Workspace Tab Strip */}
        <div
          role="tablist"
          aria-label="Workspace views"
          className="flex shrink-0 items-center overflow-x-auto border-b border-sage-support bg-sage-tint px-5 py-2"
        >
          <div className="flex items-center gap-2">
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
                    "flex h-10 shrink-0 items-center gap-2 rounded-[10px] px-4 text-[16px] font-bold transition-all",
                    selected
                      ? "bg-forest-muted text-ivory shadow-sm"
                      : "text-forest-deep/85 hover:bg-ivory hover:text-forest-deep"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content Stack: Central Conversation + Full-Space Contextual Drawer */}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main className="flex min-w-0 flex-1 flex-col bg-ivory">
            {centerContent ?? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-[14px] border border-sage-support bg-sage-pale text-forest-muted shadow-card">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h2 className="text-[24px] font-bold text-forest-deep">
                  Begin with a research question
                </h2>
                <p className="mt-2 max-w-lg text-[17px] leading-relaxed text-forest-deep/80">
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
                className="absolute inset-0 z-30 flex min-h-0 flex-col bg-sage-pale/60 backdrop-blur-[2px]"
              >
                <div
                  className={cn(
                    "flex min-h-0 flex-1 flex-col",
                    activeTab === "graph" ? "overflow-hidden p-4" : "overflow-auto p-6"
                  )}
                >
                  {workspaceContent ? (
                    workspaceContent(activeTab)
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center rounded-[14px] border border-dashed border-sage-support bg-cream p-10 text-center shadow-card">
                      <p className="text-[22px] font-bold text-forest-deep">
                        Empty {activeTab} view
                      </p>
                      <p className="mt-2 max-w-md text-[16px] text-forest-deep/75">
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
