import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from "d3-force";
import ELK from "elkjs/lib/elk.bundled.js";
import type { GraphEdge, GraphNode } from "@/lib/types";

export interface PositionedPoint {
  id: string;
  x: number;
  y: number;
}

export interface NodeDimension {
  width: number;
  height: number;
}

const DEFAULT_NODE_WIDTH = 240;
const DEFAULT_NODE_HEIGHT = 132;
const RECT_PADDING = 28;

interface ForceSimNode extends SimulationNodeDatum {
  id: string;
  pinned: boolean;
  width: number;
  height: number;
}

/**
 * Resolve any remaining AABB overlaps between nodes with at least `gap` px padding.
 * Pinned nodes are never moved.
 */
function separateOverlaps(
  boxes: Array<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    pinned: boolean;
  }>,
  gap: number = RECT_PADDING
): void {
  for (let iter = 0; iter < 80; iter++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        if (a.pinned && b.pinned) continue;

        const aCx = a.x + a.width / 2;
        const aCy = a.y + a.height / 2;
        const bCx = b.x + b.width / 2;
        const bCy = b.y + b.height / 2;

        const reqX = (a.width + b.width) / 2 + gap;
        const reqY = (a.height + b.height) / 2 + gap;
        const dx = bCx - aCx;
        const dy = bCy - aCy;

        const overlapX = reqX - Math.abs(dx);
        const overlapY = reqY - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapX < overlapY) {
            const dir = dx >= 0 ? 1 : -1;
            const shift = overlapX + 1;
            if (a.pinned) {
              b.x += dir * shift;
            } else if (b.pinned) {
              a.x -= dir * shift;
            } else {
              a.x -= dir * (shift / 2);
              b.x += dir * (shift / 2);
            }
          } else {
            const dir = dy >= 0 ? 1 : -1;
            const shift = overlapY + 1;
            if (a.pinned) {
              b.y += dir * shift;
            } else if (b.pinned) {
              a.y -= dir * shift;
            } else {
              a.y -= dir * (shift / 2);
              b.y += dir * (shift / 2);
            }
          }
        }
      }
    }
    if (!moved) break;
  }
}

export function computeForceLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  dimensions?: Record<string, NodeDimension>
): Record<string, { x: number; y: number }> {
  if (nodes.length === 0) return {};

  const simNodes: ForceSimNode[] = nodes.map((n, idx) => {
    const dim = dimensions?.[n.id] ?? {
      width: DEFAULT_NODE_WIDTH,
      height: DEFAULT_NODE_HEIGHT,
    };
    const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2;
    const hasCoords = Math.abs(n.x) > 1 || Math.abs(n.y) > 1;
    const startX = hasCoords ? n.x : 360 + Math.cos(angle) * 260;
    const startY = hasCoords ? n.y : 260 + Math.sin(angle) * 200;
    return {
      id: n.id,
      pinned: n.pinned,
      width: dim.width,
      height: dim.height,
      x: startX + dim.width / 2,
      y: startY + dim.height / 2,
      fx: n.pinned ? startX + dim.width / 2 : undefined,
      fy: n.pinned ? startY + dim.height / 2 : undefined,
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
        .distance(290)
        .strength(0.5)
    )
    .force("charge", forceManyBody().strength(-750))
    .force("center", forceCenter(420, 300))
    .force("x", forceX(420).strength(0.08))
    .force("y", forceY(300).strength(0.08))
    .force(
      "collide",
      forceCollide<ForceSimNode>(
        (d) => Math.hypot(d.width / 2 + RECT_PADDING / 2, d.height / 2 + RECT_PADDING / 2)
      ).iterations(4)
    )
    .stop();

  for (let i = 0; i < 220; i++) {
    sim.tick();
  }

  const boxes = simNodes.map((sn) => ({
    id: sn.id,
    x: (sn.x ?? 0) - sn.width / 2,
    y: (sn.y ?? 0) - sn.height / 2,
    width: sn.width,
    height: sn.height,
    pinned: sn.pinned,
  }));

  separateOverlaps(boxes, RECT_PADDING);

  const out: Record<string, { x: number; y: number }> = {};
  for (const box of boxes) {
    out[box.id] = {
      x: Math.round(box.x),
      y: Math.round(box.y),
    };
  }
  return out;
}

const elk = new ELK();

export async function computeLayeredLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  dimensions?: Record<string, NodeDimension>
): Promise<Record<string, { x: number; y: number }>> {
  if (nodes.length === 0) return {};
  const nodeIds = new Set(nodes.map((n) => n.id));

  const graph = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": "48",
      "elk.layered.spacing.nodeNodeBetweenLayers": "96",
    },
    children: nodes.map((n) => {
      const dim = dimensions?.[n.id] ?? {
        width: DEFAULT_NODE_WIDTH,
        height: DEFAULT_NODE_HEIGHT,
      };
      return {
        id: n.id,
        width: dim.width,
        height: dim.height,
      };
    }),
    edges: edges
      .filter((e) => nodeIds.has(e.source_id) && nodeIds.has(e.target_id))
      .map((e) => ({
        id: e.id,
        sources: [e.source_id],
        targets: [e.target_id],
      })),
  };

  const laidOut = await elk.layout(graph);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const boxes = (laidOut.children || []).map((child) => {
    const orig = nodeMap.get(child.id);
    const dim = dimensions?.[child.id] ?? {
      width: DEFAULT_NODE_WIDTH,
      height: DEFAULT_NODE_HEIGHT,
    };
    return {
      id: child.id,
      x: orig?.pinned ? orig.x : Math.round(child.x ?? 0),
      y: orig?.pinned ? orig.y : Math.round(child.y ?? 0),
      width: dim.width,
      height: dim.height,
      pinned: Boolean(orig?.pinned),
    };
  });

  separateOverlaps(boxes, RECT_PADDING);

  const out: Record<string, { x: number; y: number }> = {};
  for (const box of boxes) {
    out[box.id] = { x: Math.round(box.x), y: Math.round(box.y) };
  }
  return out;
}

