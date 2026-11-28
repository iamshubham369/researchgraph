import { create } from "zustand";
import type { AdaptiveMode, WorkspaceTab } from "@/components/shell/AppShell";

export type GraphLayoutMode = "force" | "layered";
export type GraphViewMode = "graph" | "list" | "grid";

export interface SourceHighlight {
  sourceId: string;
  page: number;
  quote?: string;
}

interface WorkspaceState {
  activeWorkspaceId: string;
  activeTab: WorkspaceTab;
  workspacePanelOpen: boolean;
  adaptiveMode: AdaptiveMode;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  hoveredNodeId: string | null;
  layoutMode: GraphLayoutMode;
  viewMode: GraphViewMode;
  focusNodeId: string | null;
  focusDepth: number;
  searchQuery: string;
  typeFilter: string[];
  statusFilter: string[];
  clusterFilter: string | null;
  showRejected: boolean;
  sourceHighlight: SourceHighlight | null;

  setActiveWorkspaceId: (id: string) => void;
  setActiveTab: (tab: WorkspaceTab) => void;
  setWorkspacePanelOpen: (open: boolean) => void;
  openWorkspaceTab: (tab: WorkspaceTab) => void;
  setAdaptiveMode: (mode: AdaptiveMode) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedEdgeId: (id: string | null) => void;
  setHoveredNodeId: (id: string | null) => void;
  setLayoutMode: (mode: GraphLayoutMode) => void;
  setViewMode: (mode: GraphViewMode) => void;
  setFocusNodeId: (id: string | null) => void;
  setSearchQuery: (q: string) => void;
  toggleTypeFilter: (t: string) => void;
  toggleStatusFilter: (s: string) => void;
  setClusterFilter: (c: string | null) => void;
  setShowRejected: (v: boolean) => void;
  openSourceAtCitation: (highlight: SourceHighlight) => void;
  clearFilters: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  activeWorkspaceId: "ws_crop_disease_demo",
  activeTab: "graph",
  workspacePanelOpen: false,
  adaptiveMode: "explore",
  selectedNodeId: null,
  selectedEdgeId: null,
  hoveredNodeId: null,
  layoutMode: "force",
  viewMode: "graph",
  focusNodeId: null,
  focusDepth: 2,
  searchQuery: "",
  typeFilter: [],
  statusFilter: [],
  clusterFilter: null,
  showRejected: false,
  sourceHighlight: null,

  setActiveWorkspaceId: (id) =>
    set({
      activeWorkspaceId: id,
      selectedNodeId: null,
      selectedEdgeId: null,
      focusNodeId: null,
      clusterFilter: null,
    }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  setWorkspacePanelOpen: (open) => set({ workspacePanelOpen: open }),
  openWorkspaceTab: (tab) => set({ activeTab: tab, workspacePanelOpen: true }),
  setAdaptiveMode: (mode) => set({ adaptiveMode: mode }),
  setSelectedNodeId: (id) => set({ selectedNodeId: id, selectedEdgeId: null }),
  setSelectedEdgeId: (id) => set({ selectedEdgeId: id, selectedNodeId: null }),
  setHoveredNodeId: (id) => set({ hoveredNodeId: id }),
  setLayoutMode: (mode) => set({ layoutMode: mode }),
  setViewMode: (mode) => set({ viewMode: mode }),
  setFocusNodeId: (id) => set({ focusNodeId: id }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  toggleTypeFilter: (t) =>
    set((s) => ({
      typeFilter: s.typeFilter.includes(t)
        ? s.typeFilter.filter((x) => x !== t)
        : [...s.typeFilter, t],
    })),
  toggleStatusFilter: (st) =>
    set((s) => ({
      statusFilter: s.statusFilter.includes(st)
        ? s.statusFilter.filter((x) => x !== st)
        : [...s.statusFilter, st],
    })),
  setClusterFilter: (c) => set({ clusterFilter: c }),
  setShowRejected: (v) => set({ showRejected: v }),
  openSourceAtCitation: (highlight) =>
    set({ sourceHighlight: highlight, activeTab: "sources", workspacePanelOpen: true }),
  clearFilters: () =>
    set({
      searchQuery: "",
      typeFilter: [],
      statusFilter: [],
      clusterFilter: null,
      focusNodeId: null,
    }),
}));

