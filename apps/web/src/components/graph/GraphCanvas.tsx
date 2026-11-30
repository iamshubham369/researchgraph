"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Background,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore,
  type Connection,
  type Edge,
  type Node,
  type NodeTypes,
  type EdgeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Eye,
  Filter,
  Focus,
  GitMerge,
  Grid,
  LayoutGrid,
  List,
  Maximize2,
  Pin,
  PinOff,
  Plus,
  Redo2,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { EdgeStatus, GraphEdge, GraphNode, NodeType } from "@/lib/types";
import { useWorkspaceStore } from "@/store/workspaceStore";
import { computeForceLayout, computeLayeredLayout, type NodeDimension } from "./layout";
import { ResearchEdge, type ResearchFlowEdgeData } from "./ResearchEdge";
import { ResearchNode, type ResearchFlowNodeData } from "./ResearchNode";
import { TiptapNoteEditor } from "../notes/TiptapNoteEditor";
import { cn } from "@/lib/utils";

const nodeTypes: NodeTypes = {
  research: ResearchNode,
};

const edgeTypes: EdgeTypes = {
  research: ResearchEdge,
};

const ALL_NODE_TYPES = [
  "paper",
  "question",
  "concept",
  "method",
  "dataset",
  "code",
  "experiment",
  "result",
  "finding",
  "limitation",
  "note",
];

const MINIMAP_TOKEN: Record<NodeType, { fill: string; stroke: string }> = {
  paper: { fill: "#F7F5ED", stroke: "#526B58" },
  website: { fill: "#F7F5ED", stroke: "#526B58" },
  dataset: { fill: "#E8EEE5", stroke: "#526B58" },
  code: { fill: "#EFF3EC", stroke: "#526B58" },
  concept: { fill: "#E8EEE5", stroke: "#526B58" },
  method: { fill: "#EFF3EC", stroke: "#526B58" },
  question: { fill: "#F7F5ED", stroke: "#29372E" },
  experiment: { fill: "#E8EEE5", stroke: "#29372E" },
  result: { fill: "#F7F5ED", stroke: "#526B58" },
  finding: { fill: "#E8EEE5", stroke: "#526B58" },
  limitation: { fill: "#F7F5ED", stroke: "#B58940" },
  note: { fill: "#F7F5ED", stroke: "#526B58" },
};

function GraphLayoutController({
  visibleNodes,
  visibleEdges,
  layoutMode,
  onLayoutComputed,
}: {
  visibleNodes: GraphNode[];
  visibleEdges: GraphEdge[];
  layoutMode: "force" | "layered";
  onLayoutComputed: (
    next: Record<string, { x: number; y: number }>,
    dims: Record<string, NodeDimension>
  ) => void;
}) {
  const { getInternalNode, fitView } = useReactFlow();
  const measuredSignature = useStore((s) =>
    Array.from(s.nodeLookup.values())
      .map(
        (n) =>
          `${n.id}:${Math.round(n.measured?.width ?? 0)}x${Math.round(n.measured?.height ?? 0)}`
      )
      .join("|")
  );
  const lastLayoutKeyRef = useRef<string>("");

  const layoutKey = useMemo(
    () => `${layoutMode}::${visibleNodes.map((n) => n.id).join(",")}::${visibleEdges.length}`,
    [layoutMode, visibleNodes, visibleEdges.length]
  );

  useEffect(() => {
    if (visibleNodes.length === 0) return;
    if (lastLayoutKeyRef.current === layoutKey) return;

    let cancelled = false;
    const dims: Record<string, NodeDimension> = {};
    let allMeasured = true;
    for (const vn of visibleNodes) {
      const rn = getInternalNode(vn.id);
      if (rn?.measured?.width && rn?.measured?.height) {
        dims[vn.id] = { width: rn.measured.width, height: rn.measured.height };
      } else {
        allMeasured = false;
        break;
      }
    }
    if (!allMeasured) return;

    const run = async () => {
      const next =
        layoutMode === "layered"
          ? await computeLayeredLayout(visibleNodes, visibleEdges, dims)
          : computeForceLayout(visibleNodes, visibleEdges, dims);
      if (cancelled) return;
      lastLayoutKeyRef.current = layoutKey;
      onLayoutComputed(next, dims);
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() => {
        fitView({ padding: 0.15, duration: reducedMotion ? 0 : 250 });
      });
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [measuredSignature, layoutKey, layoutMode, visibleNodes, visibleEdges, getInternalNode, fitView, onLayoutComputed]);

  return null;
}

export function GraphCanvas({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const {
    selectedNodeId,
    selectedEdgeId,
    hoveredNodeId,
    layoutMode,
    viewMode,
    focusNodeId,
    focusDepth,
    searchQuery,
    typeFilter,
    statusFilter,
    clusterFilter,
    showRejected,
    setSelectedNodeId,
    setSelectedEdgeId,
    setHoveredNodeId,
    setLayoutMode,
    setViewMode,
    setFocusNodeId,
    setSearchQuery,
    toggleTypeFilter,
    setClusterFilter,
    setShowRejected,
    openSourceAtCitation,
    clearFilters,
  } = useWorkspaceStore();

  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [addNodeOpen, setAddNodeOpen] = useState(false);
  const [newNodeType, setNewNodeType] = useState<string>("concept");
  const [newNodeTitle, setNewNodeTitle] = useState("");
  const [newNodeSummary, setNewNodeSummary] = useState("");
  const [rfInstance, setRfInstance] = useState<{ fitView: (opts?: { padding?: number; duration?: number }) => void } | null>(null);

  const { data: graphData, isLoading, isError, refetch } = useQuery({
    queryKey: [
      "graph",
      workspaceId,
      focusNodeId,
      focusDepth,
      typeFilter.join(","),
      statusFilter.join(","),
      clusterFilter,
      showRejected,
    ],
    queryFn: () =>
      api.getGraph(workspaceId, {
        focus: focusNodeId,
        depth: focusDepth,
        types: typeFilter,
        status: statusFilter,
        cluster: clusterFilter,
        includeRejected: showRejected,
      }),
    enabled: Boolean(workspaceId),
  });

  const { data: duplicates = [] } = useQuery({
    queryKey: ["duplicates", workspaceId],
    queryFn: () => api.listDuplicates(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const rawNodes = graphData?.nodes ?? [];
  const rawEdges = graphData?.edges ?? [];
  const clusters = graphData?.clusters ?? [];

  // Search filter client-side for instant responsiveness
  const visibleNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rawNodes;
    return rawNodes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q) ||
        n.type.toLowerCase().includes(q)
    );
  }, [rawNodes, searchQuery]);

  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);
  const visibleEdges = useMemo(
    () => rawEdges.filter((e) => visibleNodeIds.has(e.source_id) && visibleNodeIds.has(e.target_id)),
    [rawEdges, visibleNodeIds]
  );

  const [measuredDims, setMeasuredDims] = useState<Record<string, NodeDimension>>({});

  const handleLayoutComputed = useCallback(
    (next: Record<string, { x: number; y: number }>, dims: Record<string, NodeDimension>) => {
      setPositions(next);
      setMeasuredDims(dims);
    },
    []
  );

  const invalidateGraph = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["graph", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["duplicates", workspaceId] });
  }, [queryClient, workspaceId]);

  const patchNodeMut = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<GraphNode> }) => api.patchNode(id, body),
    onSuccess: invalidateGraph,
  });

  const deleteNodeMut = useMutation({
    mutationFn: (id: string) => api.deleteNode(id),
    onSuccess: () => {
      setSelectedNodeId(null);
      invalidateGraph();
      toast("Node removed", {
        action: {
          label: "Undo",
          onClick: () => undoMut.mutate(),
        },
      });
    },
  });

  const edgeStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: EdgeStatus }) =>
      api.patchEdgeStatus(id, status),
    onSuccess: () => {
      invalidateGraph();
      toast.success("Edge status updated");
    },
  });

  const createEdgeMut = useMutation({
    mutationFn: (conn: Connection) =>
      api.createEdge({
        workspace_id: workspaceId,
        source_id: conn.source!,
        target_id: conn.target!,
        type: "discusses",
        origin: "user",
        status: "accepted",
      }),
    onSuccess: () => {
      invalidateGraph();
      toast.success("Connected nodes");
    },
  });

  const undoMut = useMutation({
    mutationFn: () => api.undoGraph(workspaceId),
    onSuccess: (res) => {
      if (res.undone) {
        invalidateGraph();
        toast.success("Undid last graph change");
      }
    },
  });

  const redoMut = useMutation({
    mutationFn: () => api.redoGraph(workspaceId),
    onSuccess: (res) => {
      if (res.redone) {
        invalidateGraph();
        toast.success("Redid graph change");
      }
    },
  });

  const resolveDupMut = useMutation({
    mutationFn: ({ aliasId, action }: { aliasId: string; action: "merge" | "dismiss" }) =>
      api.resolveDuplicate(workspaceId, aliasId, action),
    onSuccess: invalidateGraph,
  });

  const createNodeMut = useMutation({
    mutationFn: () =>
      api.createNode({
        workspace_id: workspaceId,
        type: newNodeType,
        title: newNodeTitle.trim(),
        summary: newNodeSummary.trim(),
      }),
    onSuccess: (created) => {
      invalidateGraph();
      setSelectedNodeId(created.id);
      setAddNodeOpen(false);
      setNewNodeTitle("");
      setNewNodeSummary("");
      toast.success(`Added ${created.type} node "${created.title}"`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create node"),
  });

  // Neighborhood highlight set on hover
  const neighborIds = useMemo(() => {
    if (!hoveredNodeId) return null;
    const set = new Set<string>([hoveredNodeId]);
    for (const e of visibleEdges) {
      if (e.source_id === hoveredNodeId) set.add(e.target_id);
      if (e.target_id === hoveredNodeId) set.add(e.source_id);
    }
    return set;
  }, [hoveredNodeId, visibleEdges]);

  const rfNodes: Node<ResearchFlowNodeData>[] = useMemo(
    () =>
      visibleNodes.map((n) => {
        const pos = n.pinned
          ? { x: n.x, y: n.y }
          : positions[n.id] ?? { x: n.x || 120, y: n.y || 120 };
        const dims = measuredDims[n.id];
        return {
          id: n.id,
          type: "research",
          position: pos,
          selected: n.id === selectedNodeId,
          ...(dims ? { measured: dims } : {}),
          data: {
            node: n,
            dimmed: neighborIds ? !neighborIds.has(n.id) : false,
            highlighted: neighborIds ? neighborIds.has(n.id) : false,
          },
        };
      }),
    [visibleNodes, positions, measuredDims, selectedNodeId, neighborIds]
  );

  const rfEdges: Edge<ResearchFlowEdgeData>[] = useMemo(() => {
    const posById = new Map(rfNodes.map((rn) => [rn.id, rn.position]));
    return visibleEdges.map((e) => {
      const srcPos = posById.get(e.source_id);
      const tgtPos = posById.get(e.target_id);
      const srcWidth = measuredDims[e.source_id]?.width ?? 240;
      const tgtWidth = measuredDims[e.target_id]?.width ?? 240;
      const srcCenterX = (srcPos?.x ?? 0) + srcWidth / 2;
      const tgtCenterX = (tgtPos?.x ?? 0) + tgtWidth / 2;
      const sourceOnLeft = srcCenterX <= tgtCenterX;

      return {
        id: e.id,
        source: e.source_id,
        target: e.target_id,
        sourceHandle: sourceOnLeft ? "right" : "left",
        targetHandle: sourceOnLeft ? "left" : "right",
        type: "research",
        selected: e.id === selectedEdgeId,
        data: {
          edge: e,
          dimmed: neighborIds
            ? !(neighborIds.has(e.source_id) && neighborIds.has(e.target_id))
            : false,
        },
      };
    });
  }, [visibleEdges, rfNodes, measuredDims, selectedEdgeId, neighborIds]);

  const selectedNode = useMemo(
    () => rawNodes.find((n) => n.id === selectedNodeId) ?? null,
    [rawNodes, selectedNodeId]
  );
  const selectedEdge = useMemo(
    () => rawEdges.find((e) => e.id === selectedEdgeId) ?? null,
    [rawEdges, selectedEdgeId]
  );

  // Cluster bounding pills rendered in toolbar/panel
  const onNodeDragStop = useCallback(
    (_: React.MouseEvent | MouseEvent | TouchEvent, rfNode: Node<ResearchFlowNodeData>) => {
      setPositions((prev) => ({
        ...prev,
        [rfNode.id]: rfNode.position,
      }));
      patchNodeMut.mutate({
        id: rfNode.id,
        body: {
          x: Math.round(rfNode.position.x),
          y: Math.round(rfNode.position.y),
          pinned: true,
        },
      });
    },
    [patchNodeMut]
  );

  const onConnect = useCallback(
    (conn: Connection) => {
      if (conn.source && conn.target && conn.source !== conn.target) {
        createEdgeMut.mutate(conn);
      }
    },
    [createEdgeMut]
  );

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center rounded-[12px] border border-sage-support bg-ivory/70">
        <div className="space-y-2 text-center">
          <div className="mx-auto h-6 w-40 animate-pulse rounded bg-sage-support/70" />
          <p className="text-xs text-forest-muted">Loading living research graph…</p>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-[12px] border border-clay/40 bg-ivory p-6 text-center">
        <p className="text-sm font-medium text-clay">Could not load research graph</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-3 rounded-[10px] border border-sage-support bg-sage-pale px-3 py-1.5 text-xs font-medium text-forest-deep"
        >
          Retry
        </button>
      </div>
    );
  }

  const foundCluster = clusterFilter ? clusters.find((c) => c.id === clusterFilter) : null;
  const activeClusterLabel = foundCluster
    ? `${foundCluster.label} (${foundCluster.node_ids.length})`
    : `All clusters (${clusters.length})`;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-2">
      {/* Single Graph Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[14px] border border-sage-support bg-cream px-4 py-2.5 shadow-card">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-muted" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search nodes…"
              aria-label="Search graph nodes"
              className="h-10 w-44 rounded-[10px] border border-sage-support bg-ivory pl-9 pr-3 text-[15px] text-forest-deep placeholder:text-forest-muted/70 focus:border-forest-muted focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by cluster"
              title={activeClusterLabel}
              value={clusterFilter ?? ""}
              onChange={(e) => setClusterFilter(e.target.value || null)}
              className="h-10 max-w-[190px] truncate rounded-[10px] border border-sage-support bg-ivory px-3 text-[15px] text-forest-deep focus:border-forest-muted focus:outline-none"
            >
              <option value="">All clusters ({clusters.length})</option>
              {clusters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} ({c.node_ids.length})
                </option>
              ))}
            </select>
            <span
              title={`${visibleNodes.length} visible nodes`}
              className="inline-flex h-8 shrink-0 items-center rounded-full border border-sage-support bg-sage-pale px-3 text-[14px] font-bold text-forest-deep"
            >
              {visibleNodes.length} nodes
            </span>
          </div>

          {focusNodeId && (
            <button
              type="button"
              onClick={() => setFocusNodeId(null)}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-forest-muted bg-sage-pale px-3 text-[15px] font-bold text-forest-deep"
            >
              <Focus className="h-4 w-4" />
              <span>Exit focus</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Add Node */}
          <button
            type="button"
            onClick={() => setAddNodeOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-forest-deep px-3.5 text-[15px] font-bold text-ivory shadow-sm transition-colors hover:bg-forest-muted"
          >
            <Plus className="h-4 w-4" />
            <span>Add Node</span>
          </button>

          {/* View mode: Graph / List / Grid */}
          <div className="flex h-10 items-center rounded-[10px] border border-sage-support bg-sage-pale/60 p-1">
            {(
              [
                { id: "graph", icon: LayoutGrid, label: "Graph" },
                { id: "list", icon: List, label: "List" },
                { id: "grid", icon: Grid, label: "Grid" },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  aria-label={`${v.label} view`}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[15px] font-bold transition-colors",
                    viewMode === v.id
                      ? "bg-ivory text-forest-deep shadow-sm"
                      : "text-forest-deep/75 hover:text-forest-deep"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>

          {/* Layout mode & Fit to Screen */}
          {viewMode === "graph" && (
            <>
              <button
                type="button"
                onClick={() => setLayoutMode(layoutMode === "force" ? "layered" : "force")}
                className="inline-flex h-10 items-center rounded-[10px] border border-sage-support bg-ivory px-3.5 text-[15px] font-bold text-forest-deep hover:bg-sage-pale"
              >
                Layout: {layoutMode === "force" ? "Organic" : "Layered"}
              </button>
              <button
                type="button"
                onClick={() => rfInstance?.fitView({ padding: 0.15, duration: 250 })}
                title="Fit graph to screen"
                aria-label="Fit to screen"
                className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-sage-support bg-ivory px-3 text-[15px] font-bold text-forest-deep hover:bg-sage-pale"
              >
                <Maximize2 className="h-4 w-4 text-forest-muted" />
                <span>Fit</span>
              </button>
            </>
          )}

          {/* Type Filters Popover */}
          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                aria-label="Filter node types"
                className={cn(
                  "inline-flex h-10 items-center gap-1.5 rounded-[10px] border px-3.5 text-[15px] font-bold transition-colors",
                  typeFilter.length > 0
                    ? "border-forest-muted bg-forest-muted text-ivory"
                    : "border-sage-support bg-ivory text-forest-deep hover:bg-sage-pale"
                )}
              >
                <Filter className="h-4 w-4" />
                <span>{typeFilter.length > 0 ? `Filters (${typeFilter.length})` : "Filters"}</span>
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={6}
                className="z-50 w-72 rounded-[12px] border border-sage-support bg-ivory p-3 shadow-float"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-forest-deep">Node types</span>
                  {(typeFilter.length > 0 || searchQuery || clusterFilter || focusNodeId) && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="text-[11px] font-medium text-forest-deep underline"
                    >
                      Reset all
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_NODE_TYPES.map((t) => {
                    const active = typeFilter.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleTypeFilter(t)}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize transition-colors",
                          active
                            ? "border-forest-muted bg-forest-muted text-ivory"
                            : "border-sage-support bg-sage-pale/60 text-forest-deep hover:bg-sage-pale"
                        )}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>

          <button
            type="button"
            aria-pressed={showRejected}
            onClick={() => setShowRejected(!showRejected)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-medium transition-colors",
              showRejected
                ? "border-forest-muted bg-forest-muted text-ivory"
                : "border-sage-support bg-ivory text-forest-deep hover:bg-sage-pale"
            )}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Show rejected</span>
          </button>

          {duplicates.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDuplicates((v) => !v)}
              className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-ochre bg-ochre/15 px-2.5 text-xs font-medium text-forest-deep"
            >
              <GitMerge className="h-3.5 w-3.5" />
              <span>Duplicates ({duplicates.length})</span>
            </button>
          )}

          <button
            type="button"
            aria-label="Undo graph change"
            onClick={() => undoMut.mutate()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-sage-support bg-ivory text-forest-deep hover:bg-sage-pale"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Redo graph change"
            onClick={() => redoMut.mutate()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-sage-support bg-ivory text-forest-deep hover:bg-sage-pale"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Duplicate review queue */}
      {showDuplicates && duplicates.length > 0 && (
        <div className="rounded-[12px] border border-ochre/70 bg-ivory p-3 shadow-float">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-serif text-sm font-medium text-forest-deep">
              Possible Duplicate Entities
            </h3>
            <button type="button" onClick={() => setShowDuplicates(false)} aria-label="Close duplicates">
              <X className="h-4 w-4 text-forest-muted" />
            </button>
          </div>
          <div className="space-y-2">
            {duplicates.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-[8px] border border-sage-support bg-sage-pale/40 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-medium">{d.node.title}</span>
                  <span className="mx-1.5 text-forest-muted">↔</span>
                  <span className="font-medium">{d.candidate.title}</span>
                  <span className="ml-2 text-[11px] text-forest-muted">
                    ({Math.round(d.similarity * 100)}% match)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => resolveDupMut.mutate({ aliasId: d.id, action: "merge" })}
                    className="rounded-[6px] bg-forest-muted px-2 py-1 text-[11px] font-medium text-ivory"
                  >
                    Merge
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveDupMut.mutate({ aliasId: d.id, action: "dismiss" })}
                    className="rounded-[6px] border border-sage-support bg-ivory px-2 py-1 text-[11px] font-medium text-forest-deep"
                  >
                    Keep separate
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Graph / List / Grid Container */}
      <div
        data-testid="graph-canvas-container"
        className="relative min-h-0 flex-1 overflow-hidden rounded-[12px] border border-sage-support bg-ivory"
      >
        {visibleNodes.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center">
            <p className="font-serif text-base font-medium text-forest-deep">No graph nodes yet</p>
            <p className="mt-1 max-w-sm text-xs text-forest-deep/70">
              Import a paper in the Sources tab or ask ResearchGraph to analyze a topic to build your living graph.
            </p>
          </div>
        ) : viewMode === "list" ? (
          <div className="h-full overflow-auto p-3">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-sage-support text-[11px] uppercase text-forest-muted">
                <tr>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Trust</th>
                  <th className="py-2 pr-3">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {visibleNodes.map((n) => (
                  <tr
                    key={n.id}
                    onClick={() => setSelectedNodeId(n.id)}
                    className="cursor-pointer border-b border-sage-support/60 hover:bg-sage-pale/40"
                  >
                    <td className="py-2 pr-3 font-medium text-forest-deep">{n.title}</td>
                    <td className="py-2 pr-3 capitalize text-forest-muted">{n.type}</td>
                    <td className="py-2 pr-3 text-forest-muted">{n.trust_level}</td>
                    <td className="py-2 pr-3 text-forest-muted">{n.evidence?.length ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid h-full grid-cols-2 gap-3 overflow-auto p-4 lg:grid-cols-3">
            {visibleNodes.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setSelectedNodeId(n.id)}
                className="flex flex-col items-start rounded-[10px] border border-sage-support bg-sage-pale/40 p-3 text-left hover:border-forest-muted"
              >
                <span className="text-[10px] font-medium uppercase tracking-wider text-forest-muted">
                  {n.type} · {n.trust_level}
                </span>
                <span className="mt-1 font-medium text-xs text-forest-deep line-clamp-2">
                  {n.title}
                </span>
                <span className="mt-1.5 text-[11px] text-forest-deep/70 line-clamp-3">
                  {n.summary}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <ReactFlowProvider>
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              connectionMode={ConnectionMode.Loose}
              onInit={(inst) => setRfInstance(inst)}
              onNodeClick={(_, n) => setSelectedNodeId(n.id)}
              onEdgeClick={(_, e) => setSelectedEdgeId(e.id)}
              onNodeMouseEnter={(_, n) => setHoveredNodeId(n.id)}
              onNodeMouseLeave={() => setHoveredNodeId(null)}
              onNodeDragStop={onNodeDragStop}
              onConnect={onConnect}
              fitView
              fitViewOptions={{ padding: 0.15 }}
              minZoom={0.2}
              maxZoom={1.8}
            >
              <GraphLayoutController
                visibleNodes={visibleNodes}
                visibleEdges={visibleEdges}
                layoutMode={layoutMode}
                onLayoutComputed={handleLayoutComputed}
              />
              <Background color="#D7DFD2" gap={20} />
              <Controls
                position="bottom-left"
                className="!m-4 !rounded-[10px] !border !border-sage-support !bg-ivory !shadow-none"
              />
              <MiniMap
                position="bottom-right"
                style={{ width: 160, height: 100 }}
                className="!mb-8 !mr-4 !rounded-[10px] !border !border-sage-support !bg-ivory !shadow-none"
                nodeColor={(n) => {
                  const nodeType = (n.data as ResearchFlowNodeData | undefined)?.node?.type ?? "concept";
                  return (MINIMAP_TOKEN[nodeType] ?? MINIMAP_TOKEN.concept).fill;
                }}
                nodeStrokeColor={(n) => {
                  const nodeType = (n.data as ResearchFlowNodeData | undefined)?.node?.type ?? "concept";
                  return (MINIMAP_TOKEN[nodeType] ?? MINIMAP_TOKEN.concept).stroke;
                }}
                nodeStrokeWidth={2}
                maskColor="rgba(215, 223, 210, 0.45)"
              />
            </ReactFlow>
          </ReactFlowProvider>
        )}

        {/* Edge Provenance Popover */}
        {selectedEdge && (
          <div
            role="dialog"
            aria-label="Edge provenance"
            className="absolute bottom-3 left-3 z-20 w-80 rounded-[12px] border border-sage-support bg-ivory p-3.5 shadow-float"
          >
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-sage-pale px-2 py-0.5 text-[11px] font-medium text-forest-deep">
                  {selectedEdge.type}
                </span>
                <span className="text-[11px] text-forest-muted">
                  {selectedEdge.origin} · {Math.round(selectedEdge.confidence * 100)}%
                </span>
              </div>
              <button type="button" onClick={() => setSelectedEdgeId(null)} aria-label="Close edge popover">
                <X className="h-4 w-4 text-forest-muted" />
              </button>
            </div>

            {selectedEdge.evidence?.length > 0 ? (
              <div className="mb-3 space-y-1.5">
                {selectedEdge.evidence.map((ev, idx) => (
                  <div
                    key={idx}
                    className="rounded-[8px] border border-sage-support bg-sage-pale/40 p-2 text-[11px] text-forest-deep"
                  >
                    <p className="italic">“{ev.quote}”</p>
                    {ev.source_id && ev.page && (
                      <button
                        type="button"
                        onClick={() =>
                          openSourceAtCitation({
                            sourceId: ev.source_id!,
                            page: ev.page!,
                            quote: ev.quote,
                          })
                        }
                        className="mt-1 text-[10px] font-medium text-forest-muted underline"
                      >
                        Open source p.{ev.page}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mb-3 text-[11px] text-forest-muted">
                System/user link ({selectedEdge.origin}).
              </p>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => edgeStatusMut.mutate({ id: selectedEdge.id, status: "accepted" })}
                className="flex-1 rounded-[8px] border border-sage-support bg-sage-pale px-2 py-1 text-[11px] font-medium text-forest-deep hover:bg-sage-support"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => edgeStatusMut.mutate({ id: selectedEdge.id, status: "verified" })}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-[8px] bg-forest-muted px-2 py-1 text-[11px] font-medium text-ivory"
              >
                <Check className="h-3 w-3" />
                Verify
              </button>
              <button
                type="button"
                onClick={() => edgeStatusMut.mutate({ id: selectedEdge.id, status: "rejected" })}
                className="rounded-[8px] border border-clay/50 bg-ivory px-2 py-1 text-[11px] font-medium text-clay"
              >
                Reject
              </button>
            </div>
          </div>
        )}

        {/* Node Inspector Drawer */}
        {selectedNode && (
          <aside
            aria-label="Node inspector"
            className="absolute right-4 top-4 bottom-4 z-20 flex w-96 max-w-[calc(100%-2rem)] flex-col overflow-y-auto rounded-[16px] border border-sage-support bg-cream p-5 shadow-float"
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <span className="text-[14px] font-bold uppercase tracking-wider text-forest-muted">
                  {selectedNode.type} · {selectedNode.trust_level.replaceAll("_", " ")}
                </span>
                <h3 className="mt-1 text-[22px] font-bold leading-snug text-forest-deep">
                  {selectedNode.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                aria-label="Close inspector"
                className="rounded-[8px] p-1.5 text-forest-muted hover:bg-sage-pale hover:text-forest-deep"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFocusNodeId(focusNodeId === selectedNode.id ? null : selectedNode.id)}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-sage-support bg-sage-pale px-3 py-1.5 text-[15px] font-bold text-forest-deep hover:bg-sage-support"
              >
                <Focus className="h-4 w-4" />
                <span>{focusNodeId === selectedNode.id ? "Unfocus" : "Focus"}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  patchNodeMut.mutate({
                    id: selectedNode.id,
                    body: { pinned: !selectedNode.pinned },
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-sage-support bg-ivory px-3 py-1.5 text-[15px] font-bold text-forest-deep hover:bg-sage-pale"
              >
                {selectedNode.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                <span>{selectedNode.pinned ? "Unpin" : "Pin"}</span>
              </button>
              {selectedNode.trust_level === "ai_hypothesis" && (
                <button
                  type="button"
                  onClick={() =>
                    patchNodeMut.mutate({
                      id: selectedNode.id,
                      body: { trust_level: "user_confirmed" },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-forest-deep px-3 py-1.5 text-[15px] font-bold text-ivory hover:bg-forest-muted"
                >
                  <Check className="h-4 w-4" />
                  Confirm
                </button>
              )}
              <button
                type="button"
                onClick={() => deleteNodeMut.mutate(selectedNode.id)}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-clay/60 bg-ivory px-3 py-1.5 text-[15px] font-bold text-clay hover:bg-clay/10"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
            </div>

            <div className="mb-4">
              <div className="mb-1.5 text-[14px] font-bold uppercase tracking-wider text-forest-muted">
                Summary & Notes
              </div>
              <TiptapNoteEditor
                value={selectedNode.summary}
                onSave={(summary) => patchNodeMut.mutate({ id: selectedNode.id, body: { summary } })}
              />
            </div>

            <div className="mb-4">
              <div className="mb-1.5 text-[14px] font-bold uppercase tracking-wider text-forest-muted">
                Evidence Quotes ({selectedNode.evidence?.length ?? 0})
              </div>
              {selectedNode.evidence?.length ? (
                <div className="space-y-2">
                  {selectedNode.evidence.map((ev, idx) => (
                    <div
                      key={idx}
                      className="rounded-[10px] border border-sage-support bg-sage-pale/45 p-3 text-[15px]"
                    >
                      <p className="italic leading-relaxed text-forest-deep">“{ev.quote}”</p>
                      {ev.source_id && ev.page && (
                        <button
                          type="button"
                          onClick={() =>
                            openSourceAtCitation({
                              sourceId: ev.source_id!,
                              page: ev.page!,
                              quote: ev.quote,
                            })
                          }
                          className="mt-1 text-[10px] font-medium text-forest-muted underline"
                        >
                          View in source (page {ev.page})
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-forest-muted">No attached quotes.</p>
              )}
            </div>

            <div>
              <div className="mb-1.5 text-[14px] font-bold uppercase tracking-wider text-forest-muted">
                Connections
              </div>
              <ul className="space-y-1.5 text-[15px]">
                {rawEdges
                  .filter((e) => e.source_id === selectedNode.id || e.target_id === selectedNode.id)
                  .map((e) => {
                    const otherId = e.source_id === selectedNode.id ? e.target_id : e.source_id;
                    const other = rawNodes.find((n) => n.id === otherId);
                    return (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedEdgeId(e.id)}
                          className="w-full rounded-[8px] border border-sage-support/80 bg-ivory px-3 py-2 text-left text-[15px] hover:bg-sage-pale/70"
                        >
                          <span className="font-bold text-forest-muted">{e.type}</span>{" "}
                          <span className="text-forest-deep">{other?.title ?? otherId}</span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </div>
          </aside>
        )}

        {/* Add Node Modal */}
        {addNodeOpen && (
          <div
            role="dialog"
            aria-label="Add graph node"
            className="fixed inset-0 z-50 flex items-center justify-center bg-forest-deep/30 p-4 backdrop-blur-sm"
            onClick={() => setAddNodeOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-[16px] border border-sage-support bg-cream p-6 shadow-float"
            >
              <h3 className="text-[22px] font-bold text-forest-deep">Add Knowledge Node</h3>
              <p className="mt-1 text-[15px] text-forest-muted">
                Add a paper, dataset, code artifact, finding, or experiment directly to the graph.
              </p>
              <div className="mt-4 space-y-3.5">
                <div>
                  <label className="mb-1 block text-[15px] font-bold text-forest-deep">Type</label>
                  <select
                    value={newNodeType}
                    onChange={(e) => setNewNodeType(e.target.value)}
                    className="w-full rounded-[10px] border border-sage-support bg-ivory px-3 py-2 text-[16px] capitalize text-forest-deep focus:border-forest-muted focus:outline-none"
                  >
                    {ALL_NODE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[15px] font-bold text-forest-deep">Title</label>
                  <input
                    type="text"
                    value={newNodeTitle}
                    onChange={(e) => setNewNodeTitle(e.target.value)}
                    placeholder="e.g. PlantVillage Dataset"
                    className="w-full rounded-[10px] border border-sage-support bg-ivory px-3 py-2 text-[16px] text-forest-deep focus:border-forest-muted focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[15px] font-bold text-forest-deep">Summary</label>
                  <textarea
                    rows={3}
                    value={newNodeSummary}
                    onChange={(e) => setNewNodeSummary(e.target.value)}
                    placeholder="Optional notes or description…"
                    className="w-full rounded-[10px] border border-sage-support bg-ivory px-3 py-2 text-[16px] text-forest-deep focus:border-forest-muted focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setAddNodeOpen(false)}
                    className="rounded-[10px] border border-sage-support bg-ivory px-4 py-2 text-[15px] font-bold text-forest-deep hover:bg-sage-pale"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!newNodeTitle.trim() || createNodeMut.isPending}
                    onClick={() => createNodeMut.mutate()}
                    className="rounded-[10px] bg-forest-deep px-4 py-2 text-[15px] font-bold text-ivory hover:bg-forest-muted disabled:opacity-50"
                  >
                    Create Node
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

