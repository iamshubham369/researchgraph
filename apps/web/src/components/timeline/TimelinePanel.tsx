"use client";

import React, { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Upload } from "lucide-react";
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
    <div className="space-y-4">
      <div className="rounded-[12px] border border-sage-support bg-ivory p-3.5">
        <h3 className="font-serif text-sm font-medium text-forest-deep">
          Export & Re-import Workspace
        </h3>
        <p className="mt-0.5 text-[11px] text-forest-muted">
          Download portable research reports or a full re-importable project.json snapshot.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportMut.mutate("markdown")}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-sage-support bg-sage-pale px-3 py-1.5 text-xs font-medium text-forest-deep hover:bg-sage-support"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Export Markdown</span>
          </button>
          <button
            type="button"
            onClick={() => exportMut.mutate("pdf")}
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-forest-muted px-3 py-1.5 text-xs font-medium text-ivory hover:bg-forest-deep"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={() => exportMut.mutate("json")}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-sage-support bg-ivory px-3 py-1.5 text-xs font-medium text-forest-deep hover:bg-sage-pale"
          >
            <Download className="h-3.5 w-3.5" />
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
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-sage-support bg-ivory px-3 py-1.5 text-xs font-medium text-forest-deep hover:bg-sage-pale"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import project.json</span>
          </button>
        </div>
      </div>

      <div className="rounded-[12px] border border-sage-support bg-ivory p-3.5">
        <h3 className="font-serif text-sm font-medium text-forest-deep">
          Research Provenance Timeline ({timeline.length})
        </h3>
        <div className="mt-2.5 max-h-[380px] space-y-2 overflow-y-auto">
          {timeline.length === 0 ? (
            <p className="text-xs text-forest-muted">No timeline events yet.</p>
          ) : (
            timeline.map((item, idx) => (
              <div
                key={idx}
                className="rounded-[8px] border border-sage-support/70 bg-sage-pale/30 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-forest-deep">{item.title}</span>
                  <span className="rounded-full border border-sage-support bg-ivory px-2 py-0.5 text-[10px] text-forest-muted">
                    {item.kind}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-forest-deep/80">{item.detail}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

