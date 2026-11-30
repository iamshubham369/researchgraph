"use client";

import React, { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Clock, Download, FileText, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { API_BASE, api } from "@/lib/api";
import { useWorkspaceStore } from "@/store/workspaceStore";

export function TimelinePanel({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const importRef = useRef<HTMLInputElement>(null);
  const setActiveWorkspaceId = useWorkspaceStore((s) => s.setActiveWorkspaceId);

  const { data: timeline = [] } = useQuery({
    queryKey: ["timeline", workspaceId],
    queryFn: () => api.getTimeline(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const exportMut = useMutation({
    mutationFn: (fmt: "markdown" | "pdf" | "json") => api.exportWorkspace(workspaceId, fmt),
    onSuccess: (res) => {
      toast.success(`Exported ${res.format} bundle`);
      window.open(`${API_BASE}${res.download_url}`, "_blank");
    },
    onError: (e) => toast.error(e.message),
  });

  const importMut = useMutation({
    mutationFn: (bundle: Record<string, unknown>) => api.importWorkspace(bundle),
    onSuccess: (ws) => {
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      setActiveWorkspaceId(ws.id);
      toast.success(`Imported workspace "${ws.title}"`);
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      {/* Export & Re-import Controls */}
      <div className="rounded-[16px] border border-sage-support bg-cream p-6 shadow-card">
        <h2 className="text-[24px] font-bold text-forest-deep">
          Export & Re-import Workspace
        </h2>
        <p className="mt-1 text-[16px] text-forest-muted">
          Download portable research briefs in Markdown or PDF, or export a full re-importable{" "}
          <code>project.json</code> snapshot.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={exportMut.isPending}
            onClick={() => exportMut.mutate("markdown")}
            className="inline-flex items-center gap-2 rounded-[10px] border border-sage-support bg-sage-pale px-4 py-2.5 text-[15px] font-bold text-forest-deep hover:bg-sage-support disabled:opacity-50"
          >
            <FileText className="h-4 w-4" />
            <span>Export Markdown</span>
          </button>
          <button
            type="button"
            disabled={exportMut.isPending}
            onClick={() => exportMut.mutate("pdf")}
            className="inline-flex items-center gap-2 rounded-[10px] bg-forest-deep px-4 py-2.5 text-[15px] font-bold text-ivory shadow-sm hover:bg-forest-muted disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            disabled={exportMut.isPending}
            onClick={() => exportMut.mutate("json")}
            className="inline-flex items-center gap-2 rounded-[10px] border border-sage-support bg-ivory px-4 py-2.5 text-[15px] font-bold text-forest-deep hover:bg-sage-pale disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>Export project.json</span>
          </button>

          <input
            ref={importRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const txt = await f.text();
              importMut.mutate(JSON.parse(txt));
            }}
          />
          <button
            type="button"
            disabled={importMut.isPending}
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-[10px] border border-forest-muted/50 bg-ivory px-4 py-2.5 text-[15px] font-bold text-forest-deep hover:bg-sage-pale disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            <span>Import project.json</span>
          </button>
        </div>
      </div>

      {/* Vertical Research Provenance Timeline */}
      <div className="rounded-[16px] border border-sage-support bg-cream p-6 shadow-card">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[24px] font-bold text-forest-deep">
              Research Provenance Timeline
            </h2>
            <p className="mt-0.5 text-[16px] text-forest-muted">
              Connected history of source ingestions, agent runs, graph edits, and experiment milestones.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sage-support bg-sage-pale px-3.5 py-1 text-[14px] font-bold text-forest-deep">
            <Activity className="h-4 w-4 text-forest-muted" />
            {timeline.length} events
          </span>
        </div>

        {timeline.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-sage-support bg-ivory p-10 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-[14px] border border-sage-support bg-sage-pale text-forest-muted">
              <Sparkles className="h-7 w-7" />
            </div>
            <h3 className="text-[20px] font-bold text-forest-deep">No timeline events yet</h3>
            <p className="mt-1.5 max-w-md text-[16px] leading-relaxed text-forest-deep/75">
              Import a paper in Sources, ask a research question in Chat, or run an experiment to
              record your first provenance milestone.
            </p>
          </div>
        ) : (
          <div className="relative ml-3 max-h-[520px] space-y-4 overflow-y-auto border-l-2 border-sage-support pl-6 pr-2">
            {timeline.map((item, idx) => (
              <div
                key={idx}
                className="relative rounded-[12px] border border-sage-support bg-ivory p-4 shadow-sm"
              >
                <span className="absolute -left-[33px] top-5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-forest-muted bg-cream" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[18px] font-bold text-forest-deep">{item.title}</span>
                  <div className="flex items-center gap-2">
                    {item.ts && (
                      <span className="inline-flex items-center gap-1 text-[14px] text-forest-muted">
                        <Clock className="h-3.5 w-3.5" />
                        {new Date(item.ts).toLocaleString()}
                      </span>
                    )}
                    <span className="rounded-full border border-sage-support bg-sage-pale px-3 py-0.5 text-[14px] font-bold capitalize text-forest-deep">
                      {item.kind}
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 text-[16px] leading-relaxed text-forest-deep/85">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
