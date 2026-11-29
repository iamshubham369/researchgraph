"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Command,
  FileText,
  GitBranch,
  Quote,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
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
    x: 10,
    y: 26,
    quote: "Can lightweight depthwise-separable CNNs reach >94% macro-F1 on laptop CPU?",
    page: "Workspace Goal",
  },
  {
    id: "p",
    label: "MobileNetV2-Leaf (2024)",
    kind: "Paper",
    trust: "Confirmed",
    x: 42,
    y: 16,
    quote: "Depthwise-separable blocks cut FLOPs 6.2x while retaining 94.2% PlantVillage accuracy.",
    page: "p. 3 · §3.1",
  },
  {
    id: "m",
    label: "Knowledge Distillation",
    kind: "Method",
    trust: "Verified",
    x: 68,
    y: 44,
    quote: "Logit-matching distillation boosts unseen field macro-F1 by +2.4%.",
    page: "p. 6 · Table 2",
  },
  {
    id: "e",
    label: "CPU Quantized Run #4",
    kind: "Experiment",
    trust: "Reproduced",
    x: 32,
    y: 66,
    quote: "18.4 ms/image median latency measured on CPU after approval-gated execution.",
    page: "Run #4 · Approved",
  },
  {
    id: "l",
    label: "Midday Specular Glare",
    kind: "Limitation",
    trust: "AI Hypothesis",
    x: 72,
    y: 74,
    quote: "Accuracy drops 7.8% under uncontrolled midday glare without normalization.",
    page: "p. 9 · §5",
  },
];

const SPATIAL_EDGES: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [1, 4],
  [3, 4],
];

const QUICK_PROMPTS = [
  "Can lightweight CNNs detect crop disease on CPU?",
  "Compare block-sparse vs sliding-window attention",
  "Reproduce PlantVillage MobileNetV2 baseline",
];

const TYPING_PHRASES = [
  "living graphs,",
  "verified claims,",
  "reproducible science,",
];

export default function LandingPage() {
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [promptValue, setPromptValue] = useState(QUICK_PROMPTS[0]);
  const [selectedNode, setSelectedNode] = useState<SpatialNode>(SPATIAL_NODES[2]);

  const [phraseIdx, setPhraseIdx] = useState(0);
  const [charCount, setCharCount] = useState(TYPING_PHRASES[0].length);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const currentPhrase = TYPING_PHRASES[phraseIdx];
    let delay = isDeleting ? 42 : 72;

    if (!isDeleting && charCount === currentPhrase.length) {
      delay = 1900;
    } else if (isDeleting && charCount === 0) {
      delay = 260;
    }

    const timer = window.setTimeout(() => {
      if (!isDeleting && charCount === currentPhrase.length) {
        setIsDeleting(true);
      } else if (isDeleting && charCount === 0) {
        setIsDeleting(false);
        setPhraseIdx((prev) => (prev + 1) % TYPING_PHRASES.length);
      } else {
        setCharCount((prev) => prev + (isDeleting ? -1 : 1));
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [charCount, isDeleting, phraseIdx]);

  const typedHeadingText = TYPING_PHRASES[phraseIdx].slice(0, charCount);

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    router.push("/workspace");
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#101914] text-ivory selection:bg-ochre/30 selection:text-ivory">
      {/* Layered Botanical Aurora & Subtle Dot Matrix */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-[-220px] h-[700px] w-[1020px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(110,164,126,0.36)_0%,rgba(82,107,88,0.16)_46%,transparent_72%)] blur-3xl" />
        <div className="absolute -left-48 top-[36%] h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgba(181,137,64,0.18)_0%,transparent_68%)] blur-3xl" />
        <div className="absolute -right-32 bottom-[-160px] h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(215,223,210,0.20)_0%,transparent_70%)] blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage: "radial-gradient(rgba(232, 238, 229, 0.45) 1px, transparent 1px)",
            backgroundSize: "28px 28px",
          }}
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(16,25,20,0.30)_0%,rgba(16,25,20,0.90)_100%)]" />
      </div>

      {/* Classy Framed Glass Navbar */}
      <header className="relative z-30 mx-auto max-w-6xl px-6 pt-5">
        <nav
          aria-label="Primary"
          className="flex items-center justify-between rounded-[18px] border border-ivory/20 bg-gradient-to-r from-ivory/12 via-sage-pale/10 to-ivory/12 px-5 py-3 shadow-[0_20px_50px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(247,245,237,0.28)] backdrop-blur-xl"
        >
          <div className="flex items-center gap-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-[11px] border border-ivory/30 bg-gradient-to-br from-forest-muted to-forest-deep text-ivory shadow-inner">
                <GitBranch className="h-4 w-4" />
              </div>
              <span className="font-serif text-lg font-semibold tracking-tight text-ivory">
                ResearchGraph
              </span>
            </Link>
            <span className="hidden h-4 w-px bg-ivory/20 sm:inline-block" />
            <span className="hidden items-center gap-1.5 text-[11px] font-medium text-sage-pale/80 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#E5C98E]" />
              Local CPU · Quote-Verified
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[11px] border border-ivory/20 bg-ivory/10 px-3.5 text-xs font-medium text-sage-pale backdrop-blur-md transition-all hover:border-ivory/35 hover:bg-ivory/15 hover:text-ivory"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Settings</span>
            </button>
            <Link
              href="/workspace"
              className="inline-flex h-9 items-center gap-1.5 rounded-[11px] border border-ivory/40 bg-gradient-to-r from-ivory to-sage-pale px-4 text-xs font-semibold text-[#101914] shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-transform hover:-translate-y-0.5"
            >
              <span>Open Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </nav>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-6 pb-28">
        {/* Hero: Tight Editorial Display + Glass Command Bar + Stat Strip */}
        <section className="mx-auto max-w-4xl pb-14 pt-16 text-center">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24 }}
            className="inline-flex items-center gap-2 rounded-full border border-ivory/20 bg-ivory/10 px-4 py-1.5 text-[11px] font-medium tracking-wide text-sage-pale shadow-[0_8px_24px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(247,245,237,0.22)] backdrop-blur-md"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#E5C98E]" />
            <span>LIVING KNOWLEDGE GRAPH &amp; REPRODUCIBLE STUDIO</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.04 }}
            className="mt-6 font-serif text-5xl font-semibold leading-[1.03] tracking-[-0.03em] text-ivory sm:text-7xl"
          >
            Think in{" "}
            <span className="inline-flex items-baseline">
              <span className="bg-gradient-to-r from-sage-pale via-ivory to-[#E5C98E] bg-clip-text text-transparent">
                {typedHeadingText || "\u00A0"}
              </span>
              <span
                aria-hidden="true"
                className="ml-1 inline-block h-[0.82em] w-[3px] animate-pulse rounded-full bg-[#E5C98E] align-middle"
              />
            </span>
            <br />
            not dead PDF tabs.
          </motion.h1>

          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-sage-pale/85 sm:text-lg">
            Every claim anchored to a verified page quote. Every experiment gated by your
            approval.
          </p>

          {/* Glass Command Container */}
          <form
            onSubmit={handlePromptSubmit}
            className="mx-auto mt-9 max-w-2xl rounded-[20px] border border-ivory/25 bg-gradient-to-b from-ivory/16 to-ivory/6 p-2 shadow-[0_28px_80px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(247,245,237,0.32)] backdrop-blur-2xl"
          >
            <div className="flex items-center gap-2 px-3 py-1.5">
              <Command className="h-4 w-4 shrink-0 text-sage-pale/75" />
              <input
                type="text"
                value={promptValue}
                onChange={(e) => setPromptValue(e.target.value)}
                aria-label="Research prompt"
                className="w-full bg-transparent text-sm text-ivory placeholder:text-sage-pale/50 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[13px] bg-gradient-to-r from-ivory to-sage-pale px-5 text-xs font-semibold text-[#101914] shadow-[0_8px_20px_rgba(0,0,0,0.3)] transition-transform hover:-translate-y-0.5"
              >
                <span>Launch Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setPromptValue(q)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[11px] backdrop-blur-md transition-all",
                  promptValue === q
                    ? "border-ivory/35 bg-ivory/15 text-ivory shadow-sm"
                    : "border-ivory/15 bg-ivory/5 text-sage-pale/75 hover:border-ivory/30 hover:text-sage-pale"
                )}
              >
                {q}
              </button>
            ))}
          </div>
        </section>

        {/* Framed Interactive Spatial Graph Stage */}
        <section aria-label="Interactive spatial graph" className="mt-2">
          <div className="overflow-hidden rounded-[26px] border border-ivory/25 bg-gradient-to-br from-[#1B2A21]/90 via-[#131F18]/85 to-[#1E3025]/90 shadow-[0_40px_100px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(247,245,237,0.28)] backdrop-blur-2xl">
            {/* Stage Window Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ivory/15 bg-ivory/5 px-5 py-3">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-ivory/35" />
                <span className="h-2.5 w-2.5 rounded-full bg-ivory/35" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#E5C98E]" />
                <span className="ml-2 text-xs font-medium text-ivory">
                  Crop Disease Detection · Live Graph Canvas
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-ivory/20 bg-ivory/10 px-2.5 py-0.5 font-mono text-[10px] text-sage-pale">
                  5 Nodes · 5 Edges
                </span>
                <span className="rounded-full border border-[#E5C98E]/40 bg-ochre/15 px-2.5 py-0.5 text-[10px] font-medium text-[#E5C98E]">
                  Interactive
                </span>
              </div>
            </div>

            <div className="relative h-[430px]">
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
                      stroke={active ? "#E5C98E" : "rgba(215, 223, 210, 0.30)"}
                      strokeWidth={active ? "0.48" : "0.26"}
                      strokeDasharray={toIdx === 4 ? "1.2 1.2" : undefined}
                    />
                  );
                })}
              </svg>

              {SPATIAL_NODES.map((node) => {
                const isSelected = selectedNode.id === node.id;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setSelectedNode(node)}
                    style={{ left: `${node.x}%`, top: `${node.y}%` }}
                    className={cn(
                      "absolute w-48 -translate-y-1/2 rounded-[16px] border p-3.5 text-left transition-all backdrop-blur-xl sm:w-56",
                      isSelected
                        ? "z-20 scale-[1.03] border-ivory/65 bg-gradient-to-br from-ivory/25 to-sage-pale/15 shadow-[0_22px_50px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(247,245,237,0.4)]"
                        : "z-10 border-ivory/20 bg-gradient-to-br from-ivory/12 to-ivory/5 shadow-[0_12px_30px_rgba(0,0,0,0.36)] hover:border-ivory/40 hover:bg-ivory/18"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9px] font-semibold uppercase tracking-widest text-sage-pale/85">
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

              {/* Floating Glass Quote Dock */}
              <div className="absolute bottom-4 left-4 right-4 z-30 flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-ivory/25 bg-[#0E1711]/85 px-5 py-3.5 shadow-[0_18px_44px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(247,245,237,0.22)] backdrop-blur-2xl sm:left-5 sm:right-auto sm:max-w-xl">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-[#E5C98E]">
                    <Quote className="h-3 w-3" />
                    <span>{selectedNode.page}</span>
                    <span className="text-sage-pale/40">·</span>
                    <span className="text-sage-pale">{selectedNode.label}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ivory/90">
                    &ldquo;{selectedNode.quote}&rdquo;
                  </p>
                </div>
                <Link
                  href="/workspace"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-ivory/30 bg-ivory/10 px-3 py-1.5 text-[11px] font-medium text-ivory hover:bg-ivory/20"
                >
                  <span>Inspect</span>
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Classy Layered Glass Containers with Live Micro-Artifacts */}
        <section className="mt-16 grid gap-6 lg:grid-cols-3">
          {/* Container 01: Evidence-Anchored */}
          <div className="flex flex-col justify-between rounded-[24px] border border-ivory/25 bg-gradient-to-br from-ivory/15 via-ivory/8 to-sage-pale/5 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(247,245,237,0.28)] backdrop-blur-xl">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-[#E5C98E]">01</span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ivory/20 bg-ivory/10 px-2.5 py-0.5 text-[10px] text-sage-pale">
                  <FileText className="h-3 w-3" />
                  Quote-Verified
                </span>
              </div>
              <h2 className="mt-4 font-serif text-2xl font-medium text-ivory">
                Evidence-anchored, never guessed.
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-sage-pale/85">
                Every node and edge carries a chunk ID, page number, and verbatim quote checked at
                &ge; 90% similarity.
              </p>
            </div>

            <div className="mt-6 rounded-[14px] border border-ivory/20 bg-[#0E1711]/65 p-3.5 shadow-inner">
              <div className="flex items-center justify-between font-mono text-[10px] text-sage-pale/80">
                <span>chunk_p6_04</span>
                <span className="text-[#E5C98E]">96% match</span>
              </div>
              <div className="mt-1.5 text-[11px] text-ivory/90">
                &ldquo;Distillation boosts unseen field{" "}
                <span className="rounded bg-sage-pale/25 px-1 text-ivory">macro-F1 by +2.4%</span>
                .&rdquo;
              </div>
            </div>
          </div>

          {/* Container 02: Approval Gate */}
          <div className="flex flex-col justify-between rounded-[24px] border border-ivory/25 bg-gradient-to-br from-forest-muted/30 via-ivory/10 to-forest-deep/35 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(247,245,237,0.28)] backdrop-blur-xl">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-[#E5C98E]">02</span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ivory/20 bg-ivory/10 px-2.5 py-0.5 text-[10px] text-sage-pale">
                  <ShieldCheck className="h-3 w-3" />
                  Human-Gated
                </span>
              </div>
              <h2 className="mt-4 font-serif text-2xl font-medium text-ivory">
                Nothing runs without your sign-off.
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-sage-pale/85">
                Dependency installs and CPU reproductions pause behind an explicit LangGraph
                interrupt gate.
              </p>
            </div>

            <div className="mt-6 rounded-[14px] border border-ivory/20 bg-[#0E1711]/65 p-3.5 shadow-inner">
              <div className="flex items-center gap-2 font-mono text-[11px] text-sage-pale">
                <Terminal className="h-3.5 w-3.5 text-[#E5C98E]" />
                <span>uv run reproduce_cpu.py</span>
              </div>
              <div className="mt-2.5 flex items-center justify-between">
                <span className="text-[10px] text-[#E5C98E]">Awaiting approval</span>
                <span className="rounded-[8px] bg-ivory px-2.5 py-1 text-[10px] font-semibold text-[#101914]">
                  Approve &amp; Run
                </span>
              </div>
            </div>
          </div>

          {/* Container 03: What-If Reruns & Export */}
          <div className="flex flex-col justify-between rounded-[24px] border border-ivory/25 bg-gradient-to-br from-ochre/18 via-ivory/10 to-forest-deep/35 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(247,245,237,0.26)] backdrop-blur-xl">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-[#E5C98E]">03</span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ivory/20 bg-ivory/10 px-2.5 py-0.5 text-[10px] text-sage-pale">
                  <CheckCircle2 className="h-3 w-3" />
                  Reproducible
                </span>
              </div>
              <h2 className="mt-4 font-serif text-2xl font-medium text-ivory">
                What-if reruns to clean briefs.
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-sage-pale/85">
                Compare ablation deltas directly on the graph and export full briefs in PDF,
                Markdown, or JSON.
              </p>
            </div>

            <div className="mt-6 rounded-[14px] border border-ivory/20 bg-[#0E1711]/65 p-3.5 shadow-inner">
              <div className="flex items-center justify-between font-mono text-[11px] text-ivory">
                <span>macro_f1: 0.942</span>
                <span className="text-[#E5C98E]">+0.024 delta</span>
              </div>
              <div className="mt-2 flex gap-1.5">
                {["PDF Brief", "Markdown", "JSON Bundle"].map((fmt) => (
                  <span
                    key={fmt}
                    className="rounded-full border border-ivory/15 bg-ivory/10 px-2 py-0.5 text-[10px] text-sage-pale"
                  >
                    {fmt}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Classy Glassmorphic Closing Container */}
        <section className="mt-16 rounded-[28px] border border-ivory/25 bg-gradient-to-br from-ivory/16 via-sage-pale/10 to-forest-muted/25 px-8 py-14 text-center shadow-[0_32px_80px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(247,245,237,0.3)] backdrop-blur-2xl">
          <h2 className="mx-auto max-w-2xl font-serif text-4xl font-semibold tracking-tight text-ivory sm:text-5xl">
            Stop reading in silos.
            <br />
            <span className="text-sage-pale/85">Start proving in graphs.</span>
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-sm text-sage-pale/80">
            Open the studio to explore the Crop Disease Detection demo or start your own
            evidence-backed research workspace.
          </p>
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
