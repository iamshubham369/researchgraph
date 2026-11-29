"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Command,
  GitBranch,
  Quote,
  Settings,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { cn } from "@/lib/utils";

interface SpatialNode {
  id: string;
  label: string;
  kind: string;
  trust: string;
  x: number;
  y: number;
  quote: string;
  page: string;
}

const SPATIAL_NODES: SpatialNode[] = [
  {
    id: "q",
    label: "Edge Crop Disease CNNs",
    kind: "Question",
    trust: "Confirmed",
    x: 12,
    y: 22,
    quote: "Can lightweight depthwise-separable CNNs reach >94% macro-F1 on laptop CPU?",
    page: "Workspace Goal",
  },
  {
    id: "p",
    label: "MobileNetV2-Leaf (2024)",
    kind: "Paper",
    trust: "Confirmed",
    x: 44,
    y: 12,
    quote: "Depthwise-separable blocks cut FLOPs 6.2x while retaining 94.2% PlantVillage accuracy.",
    page: "p. 3 · §3.1",
  },
  {
    id: "m",
    label: "Knowledge Distillation",
    kind: "Method",
    trust: "Verified",
    x: 68,
    y: 42,
    quote: "Logit-matching distillation boosts unseen field macro-F1 by +2.4%.",
    page: "p. 6 · Table 2",
  },
  {
    id: "e",
    label: "CPU Quantized Run #4",
    kind: "Experiment",
    trust: "Reproduced",
    x: 34,
    y: 66,
    quote: "18.4 ms/image median latency measured on CPU after approval-gated execution.",
    page: "Run #4 · Approved",
  },
  {
    id: "l",
    label: "Midday Specular Glare",
    kind: "Limitation",
    trust: "AI Hypothesis",
    x: 74,
    y: 74,
    quote: "Accuracy drops 7.8% under uncontrolled midday glare without normalization.",
    page: "p. 9 · §5",
  },
];

const SPATIAL_EDGES: Array<[number, number, string]> = [
  [0, 1, "investigates"],
  [1, 2, "proposes"],
  [2, 3, "reproduced_by"],
  [1, 4, "notes_limitation"],
  [3, 4, "validates"],
];

const QUICK_PROMPTS = [
  "Can lightweight CNNs detect crop disease on CPU?",
  "Compare block-sparse vs sliding-window attention",
  "Reproduce PlantVillage MobileNetV2 baseline",
];

export default function LandingPage() {
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [promptValue, setPromptValue] = useState(QUICK_PROMPTS[0]);
  const [selectedNode, setSelectedNode] = useState<SpatialNode>(SPATIAL_NODES[2]);

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    router.push("/workspace");
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#101914] text-ivory selection:bg-ochre/30 selection:text-ivory">
      {/* Deep Aurora Mesh + Subtle Spatial Grid */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-[-220px] h-[680px] w-[960px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(104,158,120,0.34)_0%,rgba(82,107,88,0.14)_45%,transparent_72%)] blur-3xl" />
        <div className="absolute -left-48 top-[40%] h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgba(181,137,64,0.16)_0%,transparent_68%)] blur-3xl" />
        <div className="absolute -right-32 bottom-[-160px] h-[600px] w-[600px] rounded-full bg-[radial-gradient(circle,rgba(215,223,210,0.18)_0%,transparent_70%)] blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage: "radial-gradient(rgba(232, 238, 229, 0.45) 1px, transparent 1px)",
            backgroundSize: "28px 28px",
          }}
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(16,25,20,0.35)_0%,rgba(16,25,20,0.88)_100%)]" />
      </div>

      {/* Ultra-Clean Floating Top Bar */}
      <header className="relative z-30 mx-auto flex max-w-6xl items-center justify-between px-6 pt-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-ivory/25 bg-ivory/10 backdrop-blur-md">
            <GitBranch className="h-4 w-4 text-sage-pale" />
          </div>
          <span className="font-serif text-lg font-semibold tracking-tight text-ivory">
            ResearchGraph
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-ivory/15 bg-ivory/5 px-3.5 text-xs font-medium text-sage-pale backdrop-blur-md transition-colors hover:border-ivory/30 hover:bg-ivory/15 hover:text-ivory"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Settings</span>
          </button>
          <Link
            href="/workspace"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ivory px-4 text-xs font-semibold text-[#101914] shadow-[0_8px_28px_rgba(0,0,0,0.35)] transition-transform hover:-translate-y-0.5"
          >
            <span>Open Studio</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-6 pb-28">
        {/* Hero: Big Tight Display + Tactile Command Prompt */}
        <section className="mx-auto max-w-4xl pb-16 pt-20 text-center">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24 }}
            className="inline-flex items-center gap-2 rounded-full border border-ivory/15 bg-ivory/5 px-3.5 py-1 text-[11px] font-medium tracking-wide text-sage-pale/90 backdrop-blur-md"
          >
            <Sparkles className="h-3 w-3 text-[#E5C98E]" />
            <span>EVIDENCE-GRAPH WORKSPACE FOR RIGOROUS RESEARCH</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.04 }}
            className="mt-7 font-serif text-5xl font-semibold leading-[1.02] tracking-[-0.03em] text-ivory sm:text-7xl"
          >
            Think in{" "}
            <span className="bg-gradient-to-r from-sage-pale via-ivory to-[#E5C98E] bg-clip-text text-transparent">
              living graphs,
            </span>
            <br />
            not dead PDF tabs.
          </motion.h1>

          <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-sage-pale/80 sm:text-lg">
            Every claim anchored to a verified page quote. Every experiment gated by your
            approval.
          </p>

          {/* Raycast/Linear-style Glass Command Input */}
          <form
            onSubmit={handlePromptSubmit}
            className="mx-auto mt-10 max-w-2xl rounded-[20px] border border-ivory/25 bg-gradient-to-b from-ivory/14 to-ivory/6 p-2 shadow-[0_28px_80px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(247,245,237,0.3)] backdrop-blur-2xl"
          >
            <div className="flex items-center gap-2 px-3 py-1.5">
              <Command className="h-4 w-4 shrink-0 text-sage-pale/70" />
              <input
                type="text"
                value={promptValue}
                onChange={(e) => setPromptValue(e.target.value)}
                aria-label="Research prompt"
                className="w-full bg-transparent text-sm text-ivory placeholder:text-sage-pale/50 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[13px] bg-gradient-to-r from-ivory to-sage-pale px-5 text-xs font-semibold text-[#101914] shadow-md transition-transform hover:-translate-y-0.5"
              >
                <span>Launch Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>

          {/* Quick-fill chips */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setPromptValue(q)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[11px] transition-colors",
                  promptValue === q
                    ? "border-ivory/35 bg-ivory/15 text-ivory"
                    : "border-ivory/10 bg-transparent text-sage-pale/65 hover:border-ivory/25 hover:text-sage-pale"
                )}
              >
                {q}
              </button>
            ))}
          </div>
        </section>

        {/* Spatial Interactive Graph Canvas (True 2D Node Constellation, no card grid) */}
        <section aria-label="Interactive spatial graph" className="mt-6">
          <div className="relative h-[460px] overflow-hidden rounded-[28px] border border-ivory/20 bg-gradient-to-br from-[#19281F]/90 via-[#142019]/85 to-[#1F3126]/90 shadow-[0_40px_100px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(247,245,237,0.22)] backdrop-blur-2xl">
            {/* SVG Edges Connecting Spatial Nodes */}
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              {SPATIAL_EDGES.map(([fromIdx, toIdx]) => {
                const a = SPATIAL_NODES[fromIdx];
                const b = SPATIAL_NODES[toIdx];
                const active = selectedNode.id === a.id || selectedNode.id === b.id;
                const mx = (a.x + b.x) / 2;
                return (
                  <path
                    key={`${a.id}-${b.id}`}
                    d={`M ${a.x + 8} ${a.y + 5} C ${mx + 8} ${a.y + 5}, ${mx + 8} ${b.y + 5}, ${b.x + 8} ${b.y + 5}`}
                    fill="none"
                    stroke={active ? "#E5C98E" : "rgba(215, 223, 210, 0.32)"}
                    strokeWidth={active ? "0.45" : "0.28"}
                    strokeDasharray={toIdx === 4 ? "1.2 1.2" : undefined}
                  />
                );
              })}
            </svg>

            {/* Floating Spatial Glass Nodes */}
            {SPATIAL_NODES.map((node) => {
              const isSelected = selectedNode.id === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedNode(node)}
                  style={{ left: `${node.x}%`, top: `${node.y}%` }}
                  className={cn(
                    "absolute w-48 -translate-y-1/2 rounded-[16px] border p-3 text-left transition-all backdrop-blur-xl sm:w-56",
                    isSelected
                      ? "z-20 scale-[1.03] border-ivory/65 bg-gradient-to-br from-ivory/25 to-sage-pale/15 shadow-[0_20px_48px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(247,245,237,0.4)]"
                      : "z-10 border-ivory/20 bg-ivory/10 shadow-[0_12px_30px_rgba(0,0,0,0.35)] hover:border-ivory/40 hover:bg-ivory/15"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[9px] font-semibold uppercase tracking-widest text-sage-pale/80">
                      {node.kind}
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[9px] font-semibold",
                        node.trust === "AI Hypothesis"
                          ? "border border-ivory/35 text-ivory"
                          : "bg-ivory text-[#101914]"
                      )}
                    >
                      {node.trust}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-medium text-ivory">{node.label}</div>
                </button>
              );
            })}

            {/* Floating Glass Inspector Dock (Bottom-Left) */}
            <div className="absolute bottom-4 left-4 right-4 z-30 flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-ivory/25 bg-[#0F1812]/80 px-5 py-3.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)] backdrop-blur-2xl sm:left-5 sm:right-auto sm:max-w-xl">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-wider text-[#E5C98E]">
                  <Quote className="h-3 w-3" />
                  <span>{selectedNode.page}</span>
                  <span className="text-sage-pale/50">·</span>
                  <span className="text-sage-pale">{selectedNode.label}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ivory/90">
                  &ldquo;{selectedNode.quote}&rdquo;
                </p>
              </div>
              <Link
                href="/workspace"
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-ivory/25 bg-ivory/10 px-3 py-1.5 text-[11px] font-medium text-ivory hover:bg-ivory/20"
              >
                <span>Inspect</span>
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </section>

        {/* Fluid Editorial Hairline Bands (No Boxed Grid) */}
        <section className="mt-24 divide-y divide-ivory/10 border-y border-ivory/10">
          <div className="grid items-center gap-8 py-14 lg:grid-cols-12">
            <div className="lg:col-span-1">
              <span className="font-mono text-xs text-[#E5C98E]">01</span>
            </div>
            <div className="lg:col-span-5">
              <h2 className="font-serif text-3xl font-medium tracking-tight text-ivory">
                Verified quotes, or dropped at the gate.
              </h2>
            </div>
            <div className="lg:col-span-6">
              <p className="text-sm leading-relaxed text-sage-pale/80">
                Every node and edge carries a source chunk ID, page number, and verbatim quote
                checked at &ge; 90% fuzzy similarity. Unverified extractions never silently pollute
                your graph.
              </p>
            </div>
          </div>

          <div className="grid items-center gap-8 py-14 lg:grid-cols-12">
            <div className="lg:col-span-1">
              <span className="font-mono text-xs text-[#E5C98E]">02</span>
            </div>
            <div className="lg:col-span-5">
              <h2 className="font-serif text-3xl font-medium tracking-tight text-ivory">
                Human approval before any code runs.
              </h2>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 lg:col-span-6">
              <p className="max-w-md text-sm leading-relaxed text-sage-pale/80">
                Installations and CPU reproductions pause behind an explicit approval gate. Results,
                errors, and fixes attach directly to your graph.
              </p>
              <span className="inline-flex items-center gap-2 rounded-full border border-ivory/20 bg-ivory/5 px-3.5 py-1.5 text-xs text-sage-pale backdrop-blur-md">
                <ShieldCheck className="h-3.5 w-3.5 text-[#E5C98E]" />
                Sandboxed CPU
              </span>
            </div>
          </div>

          <div className="grid items-center gap-8 py-14 lg:grid-cols-12">
            <div className="lg:col-span-1">
              <span className="font-mono text-xs text-[#E5C98E]">03</span>
            </div>
            <div className="lg:col-span-5">
              <h2 className="font-serif text-3xl font-medium tracking-tight text-ivory">
                From messy exploration to a clean brief.
              </h2>
            </div>
            <div className="lg:col-span-6">
              <p className="text-sm leading-relaxed text-sage-pale/80">
                Compare competing methods side-by-side, rerun what-if ablations, and export full
                workspace artifacts in PDF, Markdown, or JSON.
              </p>
            </div>
          </div>
        </section>

        {/* Bold Closing CTA */}
        <section className="pt-24 text-center">
          <h2 className="mx-auto max-w-2xl font-serif text-4xl font-semibold tracking-tight text-ivory sm:text-5xl">
            Stop reading in silos.
            <br />
            <span className="text-sage-pale/80">Start proving in graphs.</span>
          </h2>
          <div className="mt-8 flex justify-center">
            <Link
              href="/workspace"
              className="inline-flex h-12 items-center gap-2 rounded-full bg-gradient-to-r from-ivory via-sage-pale to-ivory px-8 text-sm font-semibold text-[#101914] shadow-[0_20px_50px_rgba(0,0,0,0.45)] transition-transform hover:-translate-y-0.5"
            >
              <span>Enter ResearchGraph Studio</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
