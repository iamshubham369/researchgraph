"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Command } from "cmdk";
import { useHotkeys } from "react-hotkeys-hook";
import { toast } from "sonner";
import { AppShell, type AdaptiveMode, type WorkspaceTab } from "@/components/shell/AppShell";
import { AgentsPanel } from "@/components/agents/AgentsPanel";
import { ArtifactsPanel } from "@/components/artifacts/ArtifactsPanel";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { ExperimentPanel } from "@/components/experiments/ExperimentPanel";
import { GraphCanvas } from "@/components/graph/GraphCanvas";
import { SourcesPanel } from "@/components/sources/SourcesPanel";
import { TimelinePanel } from "@/components/timeline/TimelinePanel";
import { useWorkspaceEvents } from "@/hooks/useWorkspaceEvents";
import { api } from "@/lib/api";
import type { Artifact } from "@/lib/types";
import { useWorkspaceStore } from "@/store/workspaceStore";

export function WorkspaceClient() {
  const queryClient = useQueryClient();
  const {
    activeWorkspaceId,
    activeTab,
    workspacePanelOpen,
    adaptiveMode,
    setActiveWorkspaceId,
    setActiveTab,
    setWorkspacePanelOpen,
    openWorkspaceTab,
    setAdaptiveMode,
  } = useWorkspaceStore();

  const [cmdOpen, setCmdOpen] = useState(false);
  const [newWsOpen, setNewWsOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newQuestion, setNewQuestion] = useState("");
  const [focusedArtifactId, setFocusedArtifactId] = useState<string | null>(null);

  useHotkeys(
    "mod+k",
    (e) => {
      e.preventDefault();
      setCmdOpen((v) => !v);
    },
    { enableOnFormTags: true }
  );

  const { data: workspaces = [], isFetching: workspacesFetching } = useQuery({
    queryKey: ["workspaces"],
    queryFn: api.listWorkspaces,
  });

  useEffect(() => {
    if (
      !workspacesFetching &&
      workspaces.length > 0 &&
      !workspaces.some((w) => w.id === activeWorkspaceId)
    ) {
      setActiveWorkspaceId(workspaces[0].id);
    }
  }, [workspaces, workspacesFetching, activeWorkspaceId, setActiveWorkspaceId]);

  const currentWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];

  useEffect(() => {
    if (currentWs?.adaptive_mode) {
      setAdaptiveMode(currentWs.adaptive_mode);
    }
  }, [currentWs?.id]);

  useWorkspaceEvents(currentWs?.id);

  const createWsMut = useMutation({
    mutationFn: () =>
      api.createWorkspace({
        title: newTitle.trim() || "New Research Workspace",
        research_question: newQuestion.trim(),
      }),
    onSuccess: (ws) => {
      queryClient.setQueryData<typeof workspaces>(["workspaces"], (old = []) => [
        ws,
        ...old.filter((item) => item.id !== ws.id),
      ]);
      setActiveWorkspaceId(ws.id);
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      setNewWsOpen(false);
      setNewTitle("");
      setNewQuestion("");
      toast.success(`Created "${ws.title}"`);
    },
  });

  const updateModeMut = useMutation({
    mutationFn: (mode: AdaptiveMode) => api.updateWorkspace(currentWs!.id, { adaptive_mode: mode }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["workspaces"] }),
  });

  const handleModeChange = (mode: AdaptiveMode) => {
    setAdaptiveMode(mode);
    if (currentWs) updateModeMut.mutate(mode);
    if (mode === "explore") setWorkspacePanelOpen(false);
    if (mode === "investigate") openWorkspaceTab("graph");
    if (mode === "execute") openWorkspaceTab("experiment");
    if (mode === "review") openWorkspaceTab("timeline");
  };

  const handleOpenArtifact = (artifact: Artifact) => {
    setFocusedArtifactId(artifact.id);
    openWorkspaceTab("artifacts");
  };

  return (
    <>
      <AppShell
        workspaceId={currentWs?.id}
        workspaceTitle={currentWs?.title ?? "ResearchGraph"}
        recentWorkspaces={workspaces.map((w) => ({ id: w.id, title: w.title, saved: w.saved }))}
        isSaved={Boolean(currentWs?.saved)}
        onToggleSave={() => {
          if (currentWs) {
            api.updateWorkspace(currentWs.id, { saved: !currentWs.saved }).then(() => {
              queryClient.invalidateQueries({ queryKey: ["workspaces"] });
              toast.success(currentWs.saved ? "Removed from Saved" : "Workspace saved");
            });
          }
        }}
        onNewWorkspace={() => setNewWsOpen(true)}
        onSelectWorkspace={(id) => setActiveWorkspaceId(id)}
        activeTab={activeTab}
        onTabChange={(t: WorkspaceTab) => openWorkspaceTab(t)}
        panelOpen={workspacePanelOpen}
        onPanelOpenChange={setWorkspacePanelOpen}
        adaptiveMode={adaptiveMode}
        onAdaptiveModeChange={handleModeChange}
        researchQuestion={currentWs?.research_question}
        onSaveWorkspace={
          currentWs
            ? async (patch) => {
                await api.updateWorkspace(currentWs.id, patch);
                queryClient.invalidateQueries({ queryKey: ["workspaces"] });
                toast.success("Workspace updated");
              }
            : undefined
        }
        centerContent={
          currentWs ? (
            <ChatPanel
              workspaceId={currentWs.id}
              workspaceTitle={currentWs.title}
              researchQuestion={currentWs.research_question}
              onOpenArtifact={handleOpenArtifact}
              onOpenTab={openWorkspaceTab}
            />
          ) : undefined
        }
        workspaceContent={(tab) => {
          if (!currentWs) return null;
          if (tab === "graph") return <GraphCanvas workspaceId={currentWs.id} />;
          if (tab === "sources") return <SourcesPanel workspaceId={currentWs.id} />;
          if (tab === "artifacts") {
            return (
              <ArtifactsPanel
                workspaceId={currentWs.id}
                selectedArtifactId={focusedArtifactId}
              />
            );
          }
          if (tab === "experiment") return <ExperimentPanel workspaceId={currentWs.id} />;
          if (tab === "agents") return <AgentsPanel workspaceId={currentWs.id} />;
          if (tab === "timeline") return <TimelinePanel workspaceId={currentWs.id} />;
          return (
            <div className="flex h-full flex-col items-center justify-center rounded-[12px] border border-dashed border-sage-support bg-ivory/60 p-8 text-center">
              <p className="font-serif text-base font-medium text-forest-deep capitalize">
                {tab} workspace
              </p>
              <p className="mt-1 text-xs text-forest-deep/70">
                Use the conversation or sources panel to populate {tab}.
              </p>
            </div>
          );
        }}
      />

      {/* New Workspace Modal */}
      {newWsOpen && (
        <div
          role="dialog"
          aria-label="Create workspace"
          className="fixed inset-0 z-50 flex items-center justify-center bg-forest-deep/30 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-[16px] border border-sage-support bg-cream p-6 shadow-float">
            <h2 className="text-[24px] font-bold text-forest-deep">
              New Research Workspace
            </h2>
            <p className="mt-1 text-[16px] text-forest-muted">
              Define a title and core research question to initialize your knowledge graph.
            </p>
            <div className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-[15px] font-bold text-forest-deep">Title</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Crop Disease Detection Study"
                  className="w-full rounded-[10px] border border-sage-support bg-ivory px-3.5 py-2.5 text-[16px] text-forest-deep focus:border-forest-muted focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[15px] font-bold text-forest-deep">
                  Research question
                </label>
                <textarea
                  rows={3}
                  value={newQuestion}
                  onChange={(e) => setNewQuestion(e.target.value)}
                  placeholder="Can lightweight deep-learning models improve crop disease detection?"
                  className="w-full rounded-[10px] border border-sage-support bg-ivory px-3.5 py-2.5 text-[16px] text-forest-deep focus:border-forest-muted focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setNewWsOpen(false)}
                  className="rounded-[10px] border border-sage-support bg-ivory px-4 py-2 text-[15px] font-bold text-forest-deep hover:bg-sage-pale"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => createWsMut.mutate()}
                  className="rounded-[10px] bg-forest-deep px-5 py-2 text-[15px] font-bold text-ivory hover:bg-forest-muted"
                >
                  Create Workspace
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Command Palette (Cmd/Ctrl+K) */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-forest-deep/25 pt-24 backdrop-blur-sm"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-[16px] border border-sage-support bg-cream shadow-float"
            onClick={(e) => e.stopPropagation()}
          >
            <Command className="p-3">
              <Command.Input
                autoFocus
                placeholder="Type a command or switch workspace view…"
                className="w-full border-b border-sage-support bg-transparent px-3 py-2.5 text-[16px] text-forest-deep outline-none"
              />
              <Command.List className="max-h-72 overflow-y-auto py-2 text-[16px]">
                <Command.Empty className="p-4 text-center text-[15px] text-forest-muted">
                  No matching commands
                </Command.Empty>
                {(["graph", "sources", "artifacts", "experiment", "agents", "timeline"] as const).map(
                  (t) => (
                    <Command.Item
                      key={t}
                      onSelect={() => {
                        openWorkspaceTab(t);
                        setCmdOpen(false);
                      }}
                      className="cursor-pointer rounded-[10px] px-3.5 py-2.5 capitalize text-forest-deep aria-selected:bg-sage-pale"
                    >
                      Switch to {t} tab
                    </Command.Item>
                  )
                )}
                <Command.Item
                  onSelect={() => {
                    setNewWsOpen(true);
                    setCmdOpen(false);
                  }}
                  className="cursor-pointer rounded-[10px] px-3.5 py-2.5 text-forest-deep aria-selected:bg-sage-pale"
                >
                  New research workspace
                </Command.Item>
              </Command.List>
            </Command>
          </div>
        </div>
      )}
    </>
  );
}
