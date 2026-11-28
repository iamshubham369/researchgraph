import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  type SimulationNodeDatum,
} from "d3-force";
import ELK from "elkjs/lib/elk.bundled.js";
import type { GraphEdge, GraphNode } from "@/lib/types";

export interface PositionedPoint {
  id: string;
  x: number;
  y: number;
}

interface ForceSimNode extends SimulationNodeDatum {
  id: string;
  pinned: boolean;
}

export function computeForceLayout(
  nodes: GraphNode[],
  edges: GraphEdge[]
): Record<string, { x: number; y: number }> {
  if (nodes.length === 0) return {};

  const simNodes: ForceSimNode[] = nodes.map((n, idx) => {
    const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2;
    const hasCoords = Math.abs(n.x) > 1 || Math.abs(n.y) > 1;
    const startX = hasCoords ? n.x : Math.cos(angle) * 220;
    const startY = hasCoords ? n.y : Math.sin(angle) * 180;
    return {
      id: n.id,
      pinned: n.pinned,
      x: startX,
      y: startY,
      fx: n.pinned ? startX : undefined,
      fy: n.pinned ? startY : undefined,
    };
  });

  const nodeIds = new Set(simNodes.map((n) => n.id));
  const simLinks = edges
    .filter((e) => nodeIds.has(e.source_id) && nodeIds.has(e.target_id))
    .map((e) => ({ source: e.source_id, target: e.target_id }));

  const sim = forceSimulation<ForceSimNode>(simNodes)
    .force(
      "link",
      forceLink<ForceSimNode, { source: string; target: string }>(simLinks)
        .id((d) => d.id)
        .distance(165)
        .strength(0.6)
    )
    .force("charge", forceManyBody().strength(-420))
    .force("center", forceCenter(360, 260))
    .force("collide", forceCollide(92))
    .stop();

  for (let i = 0; i < 160; i++) {
    sim.tick();
  }

  const out: Record<string, { x: number; y: number }> = {};
  for (const sn of simNodes) {
    out[sn.id] = {
      x: Math.round(sn.x ?? 0),
      y: Math.round(sn.y ?? 0),
    };
  }
  return out;
}

const elk = new ELK();

export async function computeLayeredLayout(
  nodes: GraphNode[],
  edges: GraphEdge[]
): Promise<Record<string, { x: number; y: number }>> {
  if (nodes.length === 0) return {};
  const nodeIds = new Set(nodes.map((n) => n.id));

  const graph = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": "44",
      "elk.layered.spacing.nodeNodeBetweenLayers": "88",
    },
    children: nodes.map((n) => ({
      id: n.id,
      width: 210,
      height: 76,
    })),
    edges: edges
      .filter((e) => nodeIds.has(e.source_id) && nodeIds.has(e.target_id))
      .map((e) => ({
        id: e.id,
        sources: [e.source_id],
        targets: [e.target_id],
      })),
  };

  const laidOut = await elk.layout(graph);
  const out: Record<string, { x: number; y: number }> = {};
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  for (const child of laidOut.children || []) {
    const orig = nodeMap.get(child.id);
    if (orig?.pinned) {
      out[child.id] = { x: orig.x, y: orig.y };
    } else {
      out[child.id] = { x: Math.round(child.x ?? 0), y: Math.round(child.y ?? 0) };
    }
  }
  return out;
}

