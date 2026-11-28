"use client";

import React from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
} from "@xyflow/react";
import { Check } from "lucide-react";
import type { GraphEdge } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface ResearchFlowEdgeData extends Record<string, unknown> {
  edge: GraphEdge;
  dimmed?: boolean;
}

export function ResearchEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps) {
  const { edge, dimmed } = (data || {}) as ResearchFlowEdgeData;
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const status = edge?.status ?? "suggested";
  const isDashed = status === "suggested";
  const isRejected = status === "rejected";
  const isVerified = status === "verified";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: isRejected ? "#A65D4E" : selected ? "#29372E" : "#526B58",
          strokeWidth: selected ? 2.2 : 1.5,
          strokeDasharray: isDashed ? "5 4" : undefined,
          opacity: dimmed ? 0.18 : isRejected ? 0.45 : 0.85,
        }}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: "absolute",
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: "all",
          }}
          className={cn(
            "nodrag nopan inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-opacity",
            isVerified
              ? "border-forest-muted bg-forest-muted text-ivory"
              : isRejected
              ? "border-clay/50 bg-ivory text-clay"
              : isDashed
              ? "border-dashed border-sage-support bg-ivory/95 text-forest-muted"
              : "border-sage-support bg-sage-pale text-forest-deep",
            dimmed && "opacity-20"
          )}
        >
          {isVerified && <Check className="h-2.5 w-2.5" />}
          <span>{edge?.type}</span>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

