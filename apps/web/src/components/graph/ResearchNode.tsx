"use client";

import React from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Code2,
  Database,
  FileText,
  FlaskConical,
  Globe,
  HelpCircle,
  Lightbulb,
  Pin,
  Wrench,
} from "lucide-react";
import type { GraphNode, NodeType, TrustLevel } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface ResearchFlowNodeData extends Record<string, unknown> {
  node: GraphNode;
  dimmed?: boolean;
  highlighted?: boolean;
}

const NODE_STYLE: Record<
  NodeType,
  {
    icon: React.ComponentType<{ className?: string }>;
    shapeClass: string;
    surfaceClass: string;
    badgeClass: string;
    label: string;
  }
> = {
  paper: {
    icon: BookOpen,
    shapeClass: "rounded-[12px] border-l-4 border-l-forest-deep",
    surfaceClass: "bg-cream border-sage-support",
    badgeClass: "text-forest-deep",
    label: "Paper",
  },
  website: {
    icon: Globe,
    shapeClass: "rounded-[12px] border-l-4 border-l-forest-muted",
    surfaceClass: "bg-cream border-sage-support",
    badgeClass: "text-forest-muted",
    label: "Website",
  },
  dataset: {
    icon: Database,
    shapeClass: "rounded-[10px] border-2",
    surfaceClass: "bg-[#EEF4F0] border-[#4A7C59]/60",
    badgeClass: "text-[#3B6448]",
    label: "Dataset",
  },
  code: {
    icon: Code2,
    shapeClass: "rounded-[10px] border-2",
    surfaceClass: "bg-[#F0F2F5] border-[#4E6478]/50",
    badgeClass: "text-[#3B4F61]",
    label: "Code",
  },
  concept: {
    icon: Lightbulb,
    shapeClass: "rounded-[20px] px-4",
    surfaceClass: "bg-sage-pale border-sage-support",
    badgeClass: "text-forest-muted",
    label: "Concept",
  },
  method: {
    icon: Wrench,
    shapeClass: "rounded-[12px]",
    surfaceClass: "bg-[#EFF4EE] border-forest-muted/50",
    badgeClass: "text-forest-muted",
    label: "Method",
  },
  question: {
    icon: HelpCircle,
    shapeClass: "rounded-[12px] border-dashed border-2",
    surfaceClass: "bg-ivory border-forest-deep/70",
    badgeClass: "text-forest-deep",
    label: "Question",
  },
  experiment: {
    icon: FlaskConical,
    shapeClass: "rounded-[12px] border-2",
    surfaceClass: "bg-[#F8F3E8] border-ochre/70",
    badgeClass: "text-[#8A6424]",
    label: "Experiment",
  },
  result: {
    icon: BarChart3,
    shapeClass: "rounded-[12px] border-l-4 border-l-[#4A7C59]",
    surfaceClass: "bg-cream border-[#4A7C59]/60",
    badgeClass: "text-[#3B6448]",
    label: "Result",
  },
  finding: {
    icon: CheckCircle2,
    shapeClass: "rounded-[12px]",
    surfaceClass: "bg-[#E7F0EA] border-forest-muted/60",
    badgeClass: "text-forest-deep",
    label: "Finding",
  },
  limitation: {
    icon: AlertTriangle,
    shapeClass: "rounded-[12px] border-dashed border-2",
    surfaceClass: "bg-[#FAF0ED] border-clay/60",
    badgeClass: "text-clay",
    label: "Limitation",
  },
  note: {
    icon: FileText,
    shapeClass: "rounded-[10px]",
    surfaceClass: "bg-cream border-sage-support",
    badgeClass: "text-forest-muted",
    label: "Note",
  },
};

const TRUST_BADGE: Record<TrustLevel, { text: string; cls: string }> = {
  verified: { text: "Verified", cls: "bg-forest-deep text-ivory" },
  reproduced: { text: "Reproduced", cls: "bg-forest-muted text-ivory" },
  user_confirmed: { text: "Confirmed", cls: "bg-sage-support text-forest-deep" },
  ai_hypothesis: {
    text: "AI Hypothesis",
    cls: "bg-sage-pale text-forest-deep border border-sage-support",
  },
  unverified: { text: "Unverified", cls: "bg-ochre/25 text-forest-deep border border-ochre/50" },
};

export function ResearchNode({ data, selected }: NodeProps) {
  const { node, dimmed, highlighted } = data as ResearchFlowNodeData;
  const style = NODE_STYLE[node.type] ?? NODE_STYLE.concept;
  const Icon = style.icon;
  const trust = TRUST_BADGE[node.trust_level] ?? TRUST_BADGE.ai_hypothesis;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: dimmed ? 0.32 : 1, scale: 1 }}
      transition={{ duration: 0.22 }}
      data-testid={`graph-node-${node.type}`}
      className={cn(
        "box-border w-[264px] min-w-[240px] max-w-[280px] min-h-[118px] border px-4 py-3 text-left shadow-card transition-shadow",
        style.shapeClass,
        style.surfaceClass,
        selected && "ring-2 ring-forest-deep shadow-float",
        highlighted && "border-forest-deep"
      )}
    >
      <Handle
        id="left"
        type="target"
        position={Position.Left}
        className="!h-3 !w-3 !border-2 !border-ivory !bg-forest-muted"
      />
      {/* Top row: type + pin + trust badge */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className={cn("flex items-center gap-1.5 text-[14px] font-bold uppercase tracking-wider", style.badgeClass)}>
          <Icon className="h-4 w-4 shrink-0" />
          <span className="truncate">{style.label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {node.pinned && (
            <Pin
              className="h-3.5 w-3.5 shrink-0 text-forest-deep"
              aria-label="Pinned position"
            />
          )}
          <span
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[14px] font-bold leading-tight",
              trust.cls
            )}
          >
            {trust.text}
          </span>
        </div>
      </div>

      {/* Title */}
      <div
        title={node.title}
        className="line-clamp-2 text-[16px] font-bold leading-snug text-forest-deep"
      >
        {node.title}
      </div>

      {node.evidence?.length > 0 && (
        <div className="mt-2 text-[14px] font-medium text-forest-muted">
          {node.evidence.length} {node.evidence.length === 1 ? "evidence ref" : "evidence refs"}
        </div>
      )}
      <Handle
        id="right"
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !border-2 !border-ivory !bg-forest-muted"
      />
    </motion.div>
  );
}

