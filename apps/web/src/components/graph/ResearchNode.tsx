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
    label: string;
  }
> = {
  paper: {
    icon: BookOpen,
    shapeClass: "rounded-[10px] border-l-4 border-l-forest-muted",
    surfaceClass: "bg-ivory border-sage-support",
    label: "Paper",
  },
  website: {
    icon: Globe,
    shapeClass: "rounded-[10px]",
    surfaceClass: "bg-ivory border-sage-support",
    label: "Website",
  },
  dataset: {
    icon: Database,
    shapeClass: "rounded-[6px] border-2",
    surfaceClass: "bg-sage-pale border-sage-support",
    label: "Dataset",
  },
  code: {
    icon: Code2,
    shapeClass: "rounded-[8px] font-mono",
    surfaceClass: "bg-sage-tint border-sage-support",
    label: "Code",
  },
  concept: {
    icon: Lightbulb,
    shapeClass: "rounded-full px-4",
    surfaceClass: "bg-sage-pale border-sage-support",
    label: "Concept",
  },
  method: {
    icon: Wrench,
    shapeClass: "rounded-[12px]",
    surfaceClass: "bg-sage-tint border-forest-muted/40",
    label: "Method",
  },
  question: {
    icon: HelpCircle,
    shapeClass: "rounded-[12px] border-dashed border-2",
    surfaceClass: "bg-ivory border-forest-muted",
    label: "Question",
  },
  experiment: {
    icon: FlaskConical,
    shapeClass: "rounded-[10px] border-2",
    surfaceClass: "bg-sage-pale border-forest-muted",
    label: "Experiment",
  },
  result: {
    icon: BarChart3,
    shapeClass: "rounded-[10px]",
    surfaceClass: "bg-ivory border-forest-muted/70",
    label: "Result",
  },
  finding: {
    icon: CheckCircle2,
    shapeClass: "rounded-[12px]",
    surfaceClass: "bg-sage-pale border-forest-muted/50",
    label: "Finding",
  },
  limitation: {
    icon: AlertTriangle,
    shapeClass: "rounded-[10px] border-dashed",
    surfaceClass: "bg-ivory border-ochre/70",
    label: "Limitation",
  },
  note: {
    icon: FileText,
    shapeClass: "rounded-[8px]",
    surfaceClass: "bg-ivory border-sage-support",
    label: "Note",
  },
};

const TRUST_BADGE: Record<TrustLevel, { text: string; cls: string }> = {
  verified: { text: "Verified", cls: "bg-forest-muted text-ivory" },
  reproduced: { text: "Reproduced", cls: "bg-forest-muted/90 text-ivory" },
  user_confirmed: { text: "Confirmed", cls: "bg-sage-support text-forest-deep" },
  ai_hypothesis: { text: "AI Hypothesis", cls: "bg-sage-pale text-forest-muted border border-sage-support" },
  unverified: { text: "Unverified", cls: "bg-ochre/20 text-forest-deep" },
};

export function ResearchNode({ data, selected }: NodeProps) {
  const { node, dimmed, highlighted } = data as ResearchFlowNodeData;
  const style = NODE_STYLE[node.type] ?? NODE_STYLE.concept;
  const Icon = style.icon;
  const trust = TRUST_BADGE[node.trust_level] ?? TRUST_BADGE.ai_hypothesis;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: dimmed ? 0.32 : 1, scale: 1 }}
      transition={{ duration: 0.22 }}
      data-testid={`graph-node-${node.type}`}
      className={cn(
        "min-w-[170px] max-w-[230px] border px-3 py-2 text-left transition-colors",
        style.shapeClass,
        style.surfaceClass,
        selected && "ring-2 ring-forest-muted",
        highlighted && "border-forest-deep"
      )}
    >
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !bg-forest-muted" />
      <div className="mb-1 flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-forest-muted">
          <Icon className="h-3 w-3 shrink-0" />
          {style.label}
        </span>
        <div className="flex items-center gap-1">
          {node.pinned && (
            <Pin className="h-3 w-3 text-forest-muted" aria-label="Pinned position" />
          )}
          <span className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-medium", trust.cls)}>
            {trust.text}
          </span>
        </div>
      </div>

      <div className="line-clamp-2 text-xs font-medium leading-snug text-forest-deep">
        {node.title}
      </div>

      {node.evidence?.length > 0 && (
        <div className="mt-1 text-[10px] text-forest-muted">
          {node.evidence.length} {node.evidence.length === 1 ? "evidence ref" : "evidence refs"}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !bg-forest-muted" />
    </motion.div>
  );
}

