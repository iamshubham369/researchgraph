"use client";

import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, FilePlus2, Globe, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useWorkspaceStore } from "@/store/workspaceStore";
import { cn } from "@/lib/utils";

export function SourcesPanel({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const { sourceHighlight, openSourceAtCitation, setActiveTab } = useWorkspaceStore();
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");

  const { data: sources = [], isLoading } = useQuery({
    queryKey: ["sources", workspaceId],
    queryFn: () => api.listSources(workspaceId),
    enabled: Boolean(workspaceId),
  });

  useEffect(() => {
    if (sourceHighlight?.sourceId) {
      setSelectedSourceId(sourceHighlight.sourceId);
    } else if (!selectedSourceId && sources.length > 0) {
      setSelectedSourceId(sources[0].id);
    }
  }, [sourceHighlight, sources, selectedSourceId]);

  const { data: chunks = [] } = useQuery({
    queryKey: ["chunks", selectedSourceId, sourceHighlight?.page],
    queryFn: () =>
      api.listChunks(
        selectedSourceId!,
        sourceHighlight?.sourceId === selectedSourceId ? sourceHighlight.page : undefined
      ),
    enabled: Boolean(selectedSourceId),
  });

  const onIngestSuccess = () => {
    queryClient.invalidateQueries({ queryKey: ["sources", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["graph", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["duplicates", workspaceId] });
  };

  const addDemoMut = useMutation({
    mutationFn: (demoFile: string) => api.addDemoSource(workspaceId, demoFile),
    onSuccess: () => {
      onIngestSuccess();
      toast.success("Paper ingested and graph updated");
      setActiveTab("graph");
    },
    onError: (err) => toast.error(err.message),
  });

  const uploadMut = useMutation({
    mutationFn: (file: File) => api.uploadPdfSource(workspaceId, file),
    onSuccess: () => {
      onIngestSuccess();
      toast.success("Uploaded PDF and extracted graph");
    },
    onError: (err) => toast.error(err.message),
  });

  const addUrlMut = useMutation({
    mutationFn: () => {
      const val = urlInput.trim();
      const isArxiv = /^\d{4}\.\d{4,5}(v\d+)?$/i.test(val) || val.toLowerCase().startsWith("arxiv:");
      return api.addUrlSource(
        workspaceId,
        isArxiv ? { source_type: "arxiv", arxiv_id: val } : { source_type: "url", url: val }
      );
    },
    onSuccess: () => {
      setUrlInput("");
      onIngestSuccess();
      toast.success("Source imported into graph");
    },
    onError: (err) => toast.error(err.message),
  });

  const busy = addDemoMut.isPending || uploadMut.isPending || addUrlMut.isPending;

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Import controls */}
      <div className="rounded-[12px] border border-sage-support bg-ivory p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-serif text-sm font-medium text-forest-deep">Import Sources</h3>
          {busy && (
            <span className="inline-flex items-center gap-1 text-xs text-forest-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Reading & extracting…
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => addDemoMut.mutate("crop_disease_lightweight_cnn.pdf")}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-forest-muted px-3 py-1.5 text-xs font-medium text-ivory hover:bg-forest-deep disabled:opacity-50"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>Add demo paper</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => addDemoMut.mutate("plant_leaf_efficientnet_paper.pdf")}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-sage-support bg-sage-pale px-3 py-1.5 text-xs font-medium text-forest-deep hover:bg-sage-support disabled:opacity-50"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>Add comparison paper</span>
          </button>

          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) uploadMut.mutate(f);
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-sage-support bg-ivory px-3 py-1.5 text-xs font-medium text-forest-deep hover:bg-sage-pale disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload PDF</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (urlInput.trim()) addUrlMut.mutate();
          }}
          className="mt-2.5 flex gap-2"
        >
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-forest-muted" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste article URL or arXiv ID (e.g. 2401.12345)…"
              className="h-8 w-full rounded-[8px] border border-sage-support bg-sage-pale/40 pl-8 pr-2 text-xs text-forest-deep"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !urlInput.trim()}
            className="rounded-[8px] border border-sage-support bg-sage-pale px-3 text-xs font-medium text-forest-deep hover:bg-sage-support disabled:opacity-50"
          >
            Fetch
          </button>
        </form>
      </div>

      {/* Sources list + Chunk viewer */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-5">
        <div className="overflow-y-auto rounded-[12px] border border-sage-support bg-ivory p-3 lg:col-span-2">
          <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-forest-muted">
            Library ({sources.length})
          </div>
          {isLoading ? (
            <div className="h-20 animate-pulse rounded bg-sage-pale" />
          ) : sources.length === 0 ? (
            <p className="text-xs text-forest-deep/70">No sources imported yet.</p>
          ) : (
            <ul className="space-y-2">
              {sources.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSourceId(s.id);
                      openSourceAtCitation({ sourceId: s.id, page: 1 });
                    }}
                    className={cn(
                      "w-full rounded-[10px] border p-2.5 text-left transition-colors",
                      selectedSourceId === s.id
                        ? "border-forest-muted bg-sage-pale"
                        : "border-sage-support bg-ivory hover:bg-sage-pale/40"
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase text-forest-muted">
                      <BookOpen className="h-3 w-3" />
                      <span>
                        {s.source_type} {s.year ? `· ${s.year}` : ""}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-forest-deep line-clamp-2">
                      {s.title}
                    </div>
                    {s.authors?.length > 0 && (
                      <div className="mt-0.5 text-[11px] text-forest-muted line-clamp-1">
                        {s.authors.join(", ")}
                      </div>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="overflow-y-auto rounded-[12px] border border-sage-support bg-ivory p-3.5 lg:col-span-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-forest-muted">
              Extracted Text & Citations
            </span>
            {sourceHighlight?.page && (
              <span className="rounded-full bg-sage-pale px-2 py-0.5 text-[10px] font-medium text-forest-deep">
                Page {sourceHighlight.page}
              </span>
            )}
          </div>
          {chunks.length === 0 ? (
            <p className="text-xs text-forest-deep/70">Select a source to inspect page chunks.</p>
          ) : (
            <div className="space-y-2.5">
              {chunks.map((c) => {
                const quote = sourceHighlight?.quote?.trim();
                const hasMatch = quote && c.text.toLowerCase().includes(quote.toLowerCase());
                return (
                  <div
                    key={c.chunk_id}
                    className={cn(
                      "rounded-[10px] border p-2.5 text-xs leading-relaxed",
                      hasMatch
                        ? "border-forest-muted bg-sage-pale/70"
                        : "border-sage-support bg-ivory"
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-forest-muted">
                      <span>{c.section}</span>
                      <span>
                        p.{c.page} · {c.chunk_id.split("_").slice(-2).join("_")}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-forest-deep/90">{c.text}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

