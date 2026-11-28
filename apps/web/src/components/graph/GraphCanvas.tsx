"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeTypes,
  type EdgeTypes,
  Panel,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Eye,
  Focus,
  GitMerge,
  Grid,
  LayoutGrid,
  List,
  Pin,
  PinOff,
  Redo2,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { EdgeStatus, GraphEdge, GraphNode } from "@/lib/types";
import { useWorkspaceStore } from "@/store/workspaceStore";
import { computeForceLayout, computeLayeredLayout } from "./layout";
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

  // Recompute layout when node set or layoutMode changes (respecting pinned coordinates)
  useEffect(() => {
    let cancelled = false;
    if (visibleNodes.length === 0) {
      setPositions({});
      return;
    }
    const run = async () => {
      const next =
        layoutMode === "layered"
          ? await computeLayeredLayout(visibleNodes, visibleEdges)
          : computeForceLayout(visibleNodes, visibleEdges);
      if (!cancelled) {
        setPositions(next);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [visibleNodes, visibleEdges, layoutMode]);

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
        return {
          id: n.id,
          type: "research",
          position: pos,
          selected: n.id === selectedNodeId,
          data: {
            node: n,
            dimmed: neighborIds ? !neighborIds.has(n.id) : false,
            highlighted: neighborIds ? neighborIds.has(n.id) : false,
          },
        };
      }),
    [visibleNodes, positions, selectedNodeId, neighborIds]
  );

  const rfEdges: Edge<ResearchFlowEdgeData>[] = useMemo(
    () =>
      visibleEdges.map((e) => ({
        id: e.id,
        source: e.source_id,
        target: e.target_id,
        type: "research",
        selected: e.id === selectedEdgeId,
        data: {
          edge: e,
          dimmed: neighborIds
            ? !(neighborIds.has(e.source_id) && neighborIds.has(e.target_id))
            : false,
        },
      })),
    [visibleEdges, selectedEdgeId, neighborIds]
  );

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

  return (
    <div className="relative flex h-full flex-col gap-2.5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-sage-support bg-ivory px-3 py-2">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-forest-muted" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search nodes…"
              aria-label="Search graph nodes"
              className="h-7 w-40 rounded-[8px] border border-sage-support bg-sage-pale/40 pl-8 pr-2 text-xs text-forest-deep placeholder:text-forest-muted/70"
            />
          </div>

          <select
            aria-label="Filter by cluster"
            value={clusterFilter ?? ""}
            onChange={(e) => setClusterFilter(e.target.value || null)}
            className="h-7 rounded-[8px] border border-sage-support bg-ivory px-2 text-xs text-forest-deep"
          >
            <option value="">All clusters ({clusters.length})</option>
            {clusters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} ({c.node_ids.length})
              </option>
            ))}
          </select>

          {focusNodeId && (
            <button
              type="button"
              onClick={() => setFocusNodeId(null)}
              className="inline-flex items-center gap-1 rounded-[8px] border border-forest-muted bg-sage-pale px-2 py-1 text-[11px] font-medium text-forest-deep"
            >
              <Focus className="h-3 w-3" />
              <span>Exit focus</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* View mode: Graph / List / Grid */}
          <div className="flex items-center rounded-[8px] border border-sage-support bg-sage-pale/50 p-0.5">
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
                    "inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[11px] font-medium",
                    viewMode === v.id
                      ? "bg-ivory text-forest-deep border border-sage-support"
                      : "text-forest-muted hover:text-forest-deep"
                  )}
                >
                  <Icon className="h-3 w-3" />
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>

          {/* Layout mode */}
          {viewMode === "graph" && (
            <button
              type="button"
              onClick={() => setLayoutMode(layoutMode === "force" ? "layered" : "force")}
              className="rounded-[8px] border border-sage-support bg-ivory px-2.5 py-1 text-[11px] font-medium text-forest-deep hover:bg-sage-pale"
            >
              Layout: {layoutMode === "force" ? "Organic" : "Layered"}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowRejected(!showRejected)}
            className={cn(
              "inline-flex items-center gap-1 rounded-[8px] border px-2 py-1 text-[11px] font-medium",
              showRejected
                ? "border-forest-muted bg-sage-pale text-forest-deep"
                : "border-sage-support bg-ivory text-forest-muted"
            )}
          >
            <Eye className="h-3 w-3" />
            <span>Rejected</span>
          </button>

          {duplicates.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDuplicates((v) => !v)}
              className="inline-flex items-center gap-1 rounded-[8px] border border-ochre bg-ochre/15 px-2 py-1 text-[11px] font-medium text-forest-deep"
            >
              <GitMerge className="h-3 w-3" />
              <span>Duplicates ({duplicates.length})</span>
            </button>
          )}

          <button
            type="button"
            aria-label="Undo graph change"
            onClick={() => undoMut.mutate()}
            className="rounded-[8px] border border-sage-support bg-ivory p-1.5 text-forest-deep hover:bg-sage-pale"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Redo graph change"
            onClick={() => redoMut.mutate()}
            className="rounded-[8px] border border-sage-support bg-ivory p-1.5 text-forest-deep hover:bg-sage-pale"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Type filter pills */}
      <div className="flex flex-wrap items-center gap-1 px-1">
        {ALL_NODE_TYPES.map((t) => {
          const active = typeFilter.includes(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => toggleTypeFilter(t)}
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize transition-colors",
                active
                  ? "border-forest-muted bg-forest-muted text-ivory"
                  : "border-sage-support bg-ivory text-forest-muted hover:bg-sage-pale"
              )}
            >
              {t}
            </button>
          );
        })}
        {(typeFilter.length > 0 || searchQuery || clusterFilter || focusNodeId) && (
          <button
            type="button"
            onClick={clearFilters}
            className="ml-1 text-[10px] font-medium text-forest-muted underline"
          >
            Reset
          </button>
        )}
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
      <div className="relative min-h-[380px] flex-1 overflow-hidden rounded-[12px] border border-sage-support bg-ivory">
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
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodeClick={(_, n) => setSelectedNodeId(n.id)}
            onEdgeClick={(_, e) => setSelectedEdgeId(e.id)}
            onNodeMouseEnter={(_, n) => setHoveredNodeId(n.id)}
            onNodeMouseLeave={() => setHoveredNodeId(null)}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            fitView
            minZoom={0.2}
            maxZoom={1.8}
          >
            <Background color="#D7DFD2" gap={20} />
            <Controls />
            <MiniMap
              nodeColor="#526B58"
              maskColor="rgba(232, 238, 229, 0.5)"
              className="!border !border-sage-support !bg-ivory"
            />
            {clusters.length > 0 && (
              <Panel position="top-left" className="flex flex-wrap gap-1.5">
                {clusters.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setClusterFilter(clusterFilter === c.id ? null : c.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[10px] font-medium transition-colors",
                      clusterFilter === c.id
                        ? "border-forest-muted bg-forest-muted text-ivory"
                        : "border-sage-support bg-sage-pale/90 text-forest-deep"
                    )}
                  >
                    {c.label}
                  </button>
                ))}
              </Panel>
            )}
          </ReactFlow>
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
            className="absolute right-3 top-3 bottom-3 z-20 flex w-80 flex-col overflow-y-auto rounded-[12px] border border-sage-support bg-ivory p-4 shadow-float"
          >
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-medium uppercase tracking-wider text-forest-muted">
                  {selectedNode.type} · {selectedNode.trust_level}
                </span>
                <h3 className="mt-0.5 font-serif text-base font-medium leading-snug text-forest-deep">
                  {selectedNode.title}
                </h3>
              </div>
              <button type="button" onClick={() => setSelectedNodeId(null)} aria-label="Close inspector">
                <X className="h-4 w-4 text-forest-muted" />
              </button>
            </div>

            <div className="mb-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setFocusNodeId(focusNodeId === selectedNode.id ? null : selectedNode.id)}
                className="inline-flex items-center gap-1 rounded-[8px] border border-sage-support bg-sage-pale px-2 py-1 text-[11px] font-medium text-forest-deep"
              >
                <Focus className="h-3 w-3" />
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
                className="inline-flex items-center gap-1 rounded-[8px] border border-sage-support bg-ivory px-2 py-1 text-[11px] font-medium text-forest-deep"
              >
                {selectedNode.pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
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
                  className="inline-flex items-center gap-1 rounded-[8px] bg-forest-muted px-2 py-1 text-[11px] font-medium text-ivory"
                >
                  <Check className="h-3 w-3" />
                  Confirm
                </button>
              )}
              <button
                type="button"
                onClick={() => deleteNodeMut.mutate(selectedNode.id)}
                className="inline-flex items-center gap-1 rounded-[8px] border border-clay/50 bg-ivory px-2 py-1 text-[11px] font-medium text-clay"
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
            </div>

            <div className="mb-3">
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-forest-muted">
                Summary & Notes
              </div>
              <TiptapNoteEditor
                value={selectedNode.summary}
                onSave={(summary) => patchNodeMut.mutate({ id: selectedNode.id, body: { summary } })}
              />
            </div>

            <div className="mb-3">
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-forest-muted">
                Evidence Quotes ({selectedNode.evidence?.length ?? 0})
              </div>
              {selectedNode.evidence?.length ? (
                <div className="space-y-1.5">
                  {selectedNode.evidence.map((ev, idx) => (
                    <div
                      key={idx}
                      className="rounded-[8px] border border-sage-support bg-sage-pale/40 p-2 text-[11px]"
                    >
                      <p className="italic text-forest-deep">“{ev.quote}”</p>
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
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-forest-muted">
                Connections
              </div>
              <ul className="space-y-1 text-xs">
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
                          className="w-full rounded-[6px] border border-sage-support/70 bg-ivory px-2 py-1 text-left text-[11px] hover:bg-sage-pale/60"
                        >
                          <span className="font-medium text-forest-muted">{e.type}</span>{" "}
                          <span className="text-forest-deep">{other?.title ?? otherId}</span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

