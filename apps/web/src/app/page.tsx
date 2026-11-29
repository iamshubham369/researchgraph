"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FlaskConical,
  GitBranch,
  Layers,
  Settings,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { SettingsModal } from "@/components/settings/SettingsModal";

const FEATURES = [
  {
    icon: BookOpen,
    title: "Evidence-Anchored Extraction",
    description:
      "Every extracted concept, method, dataset, and limitation carries a verified quote and page reference from your PDFs and URLs.",
    badge: "90%+ fuzzy-verified",
  },
  {
    icon: GitBranch,
    title: "Living Knowledge Graph",
    description:
      "Explore organic force-directed or layered dependency graphs with cluster filtering, pin-safe layouts, and full undo/redo history.",
    badge: "Organic & Layered",
  },
  {
    icon: ShieldCheck,
    title: "Human-in-the-Loop Approvals",
    description:
      "AI hypotheses stay clearly badged until you confirm or reproduce them. Dependency installs and experiment runs wait for explicit approval.",
    badge: "Zero silent mutations",
  },
  {
    icon: FlaskConical,
    title: "Reproducible Experiments & Briefs",
    description:
      "Run sandboxed CPU reproductions, capture metrics and errors as linked nodes, compare what-if reruns, and export publication-ready briefs.",
    badge: "PDF, Markdown, JSON",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Ask & Ingest",
    detail: "Start with a research question and drop in papers, arXiv IDs, or URLs.",
  },
  {
    step: "02",
    title: "Cluster & Verify",
    detail: "Inspect evidence-backed edges, accept or reject hypotheses, and compare methods.",
  },
  {
    step: "03",
    title: "Approve & Reproduce",
    detail: "Gate code execution behind explicit approvals and link results back to the graph.",
  },
  {
    step: "04",
    title: "Synthesize & Export",
    detail: "Generate structured comparison artifacts and export your living research brief.",
  },
];

export default function LandingPage() {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div className="min-h-screen bg-ivory text-forest-deep">
      {/* Solid Ivory Header */}
      <header className="border-b border-sage-support bg-ivory">
        <nav
          aria-label="Primary"
          className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-forest-muted bg-forest-muted text-ivory">
              <GitBranch className="h-4 w-4" />
            </div>
            <div className="flex items-center gap-2.5">
              <span className="font-serif text-lg font-semibold tracking-tight text-forest-deep">
                ResearchGraph
              </span>
              <span className="hidden rounded-full border border-sage-support bg-sage-pale px-3 py-1 text-xs font-medium text-forest-deep sm:inline-block">
                Living Research Studio
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-forest-muted bg-transparent px-4 text-sm font-medium text-forest-deep transition-colors duration-200 hover:bg-sage-pale"
            >
              <Settings className="h-4 w-4 text-forest-muted" />
              <span>Settings</span>
            </button>
            <Link
              href="/workspace"
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-forest-muted bg-forest-muted px-4 text-sm font-semibold text-ivory transition-colors duration-200 hover:border-forest-deep hover:bg-forest-deep"
            >
              <span>Open Studio</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </nav>
      </header>

      {/* Main Content */}
      <main>
        {/* Hero Section (flat --ivory) */}
        <section className="bg-ivory py-16">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-sage-support bg-sage-pale px-3.5 py-1.5 text-xs font-medium text-forest-deep">
                <Sparkles className="h-3.5 w-3.5 text-forest-muted" />
                <span>Conversation-first · Evidence-verified · Local-first</span>
              </div>

              <h1 className="mt-6 font-serif text-4xl font-semibold leading-[1.15] tracking-tight text-forest-deep sm:text-5xl">
                Turn scattered papers into a living,{" "}
                <span className="text-forest-muted">reproducible</span> knowledge graph.
              </h1>

              <p className="mt-6 max-w-xl text-base leading-[1.6] text-forest-deep">
                ResearchGraph pairs a focused AI research conversation with a full-space living
                graph, verifiable source quotes, gated experiment reproductions, and structured
                comparison briefs.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  href="/workspace"
                  className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-forest-muted bg-forest-muted px-6 text-sm font-semibold text-ivory transition-colors duration-200 hover:border-forest-deep hover:bg-forest-deep"
                >
                  <span>Launch Workspace</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/workspace"
                  className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-forest-muted bg-transparent px-5 text-sm font-medium text-forest-deep transition-colors duration-200 hover:bg-sage-pale"
                >
                  <Layers className="h-4 w-4 text-forest-muted" />
                  <span>Explore Demo Study</span>
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-6 text-sm text-forest-deep">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-forest-muted" />
                  Every edge backed by source quote
                </span>
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-forest-muted" />
                  Approval-gated execution
                </span>
              </div>
            </div>

            {/* Hero Preview Card (solid --ivory, --sage-support border, shadow-hero, inner --sage-pale) */}
            <div className="lg:col-span-6">
              <div className="rounded-[12px] border border-sage-support bg-ivory p-6 shadow-hero">
                <div className="mb-4 flex items-center justify-between border-b border-sage-support pb-4">
                  <div className="flex items-center gap-2">
                    <GitBranch className="h-4 w-4 text-forest-muted" />
                    <span className="text-sm font-medium text-forest-deep">
                      Crop Disease Detection Study
                    </span>
                  </div>
                  <span className="rounded-full border border-sage-support bg-sage-pale px-3 py-1 text-xs font-medium text-forest-deep">
                    Living Graph Preview
                  </span>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-[12px] border border-dashed border-forest-muted bg-sage-pale p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-forest-deep">
                        Question
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-forest-muted px-2.5 py-0.5 text-xs font-medium text-ivory">
                        Confirmed
                      </span>
                    </div>
                    <div className="text-sm font-medium leading-snug text-forest-deep">
                      Can lightweight CNNs detect crop leaf disease at edge latency?
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-dashed border-sage-support bg-sage-pale p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-forest-deep">
                        Paper
                      </span>
                      <span className="rounded-full border border-sage-support bg-ivory px-2.5 py-0.5 text-xs font-medium text-forest-deep">
                        AI Hypothesis
                      </span>
                    </div>
                    <div className="text-sm font-medium leading-snug text-forest-deep">
                      Lightweight Depthwise-Separable Convolutional Networks (2024)
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-sage-support bg-sage-pale p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-forest-deep">
                        Method
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-forest-deep px-2.5 py-0.5 text-xs font-medium text-ivory">
                        Verified
                      </span>
                    </div>
                    <div className="text-sm font-medium leading-snug text-forest-deep">
                      Knowledge Distillation + MobileNetV2 Backbone
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-dashed border-sage-support bg-sage-pale p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-forest-deep">
                        Limitation
                      </span>
                      <span className="rounded-full border border-sage-support bg-ivory px-2.5 py-0.5 text-xs font-medium text-forest-deep">
                        1 evidence ref
                      </span>
                    </div>
                    <div className="text-sm font-medium leading-snug text-forest-deep">
                      Accuracy drops under uncontrolled field lighting conditions
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between rounded-[12px] border border-sage-support bg-sage-pale px-4 py-3 text-xs text-forest-deep">
                  <span>13 linked nodes · 15 evidence-verified edges</span>
                  <Link
                    href="/workspace"
                    className="font-semibold text-forest-muted underline underline-offset-4 hover:text-forest-deep"
                  >
                    Inspect full graph →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities Section (flat --sage-pale, cards solid --ivory) */}
        <section className="border-t border-sage-support bg-sage-pale py-16">
          <div className="mx-auto max-w-6xl px-6">
            <div className="mb-8">
              <p className="text-xs font-semibold uppercase tracking-widest text-forest-muted">
                Core Capabilities
              </p>
              <h2 className="mt-2 font-serif text-3xl font-semibold text-forest-deep">
                Built for rigorous, verifiable research
              </h2>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="flex flex-col justify-between rounded-[12px] border border-sage-support bg-ivory p-6"
                  >
                    <div>
                      <div className="mb-4 flex items-center justify-between gap-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-sage-support bg-sage-pale text-forest-muted">
                          <Icon className="h-5 w-5" />
                        </div>
                        <span className="rounded-full border border-sage-support bg-sage-pale px-3 py-1 text-xs font-medium text-forest-deep">
                          {feat.badge}
                        </span>
                      </div>
                      <h3 className="font-serif text-lg font-medium text-forest-deep">
                        {feat.title}
                      </h3>
                      <p className="mt-2 text-base leading-[1.6] text-forest-deep">
                        {feat.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* End-to-End Research Loop Section (flat --ivory, step cards solid --sage-pale) */}
        <section className="border-t border-sage-support bg-ivory py-16">
          <div className="mx-auto max-w-6xl px-6">
            <div className="rounded-[12px] border border-sage-support bg-ivory p-8">
              <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-serif text-2xl font-semibold text-forest-deep sm:text-3xl">
                    End-to-end research loop
                  </h2>
                  <p className="mt-2 text-base leading-[1.6] text-forest-deep">
                    From raw paper PDF to reproduced metrics in one unified workspace.
                  </p>
                </div>
                <Link
                  href="/workspace"
                  className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-forest-muted bg-forest-muted px-5 text-sm font-semibold text-ivory transition-colors duration-200 hover:border-forest-deep hover:bg-forest-deep"
                >
                  <span>Start Researching</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {WORKFLOW_STEPS.map((item) => (
                  <div
                    key={item.step}
                    className="rounded-[12px] border border-sage-support bg-sage-pale p-5"
                  >
                    <div className="font-mono text-xs font-semibold text-forest-muted">
                      {item.step}
                    </div>
                    <div className="mt-2 font-serif text-base font-medium text-forest-deep">
                      {item.title}
                    </div>
                    <p className="mt-2 text-base leading-[1.6] text-forest-deep">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
