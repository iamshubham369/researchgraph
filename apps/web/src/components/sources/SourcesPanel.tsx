"use client";

import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Calendar, ExternalLink, FilePlus2, Globe, Loader2, Upload, User } from "lucide-react";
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
    <div className="flex h-full flex-col gap-5">
      {/* Import controls */}
      <div className="rounded-[16px] border border-sage-support bg-cream p-5 shadow-card">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[24px] font-bold text-forest-deep">Research Sources</h2>
            <p className="mt-0.5 text-[16px] text-forest-muted">
              Import PDFs, web articles, or arXiv papers to extract quote-verified knowledge nodes.
            </p>
          </div>
          {busy && (
            <span className="inline-flex items-center gap-2 rounded-full border border-sage-support bg-sage-pale px-3.5 py-1.5 text-[15px] font-bold text-forest-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Reading & extracting…
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => addDemoMut.mutate("crop_disease_lightweight_cnn.pdf")}
            className="inline-flex items-center gap-2 rounded-[10px] bg-forest-deep px-4 py-2 text-[15px] font-bold text-ivory shadow-sm hover:bg-forest-muted disabled:opacity-50"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>Add demo paper</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => addDemoMut.mutate("plant_leaf_efficientnet_paper.pdf")}
            className="inline-flex items-center gap-2 rounded-[10px] border border-sage-support bg-sage-pale px-4 py-2 text-[15px] font-bold text-forest-deep hover:bg-sage-support disabled:opacity-50"
          >
            <FilePlus2 className="h-4 w-4" />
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
            className="inline-flex items-center gap-2 rounded-[10px] border border-sage-support bg-ivory px-4 py-2 text-[15px] font-bold text-forest-deep hover:bg-sage-pale disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            <span>Upload PDF</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (urlInput.trim()) addUrlMut.mutate();
          }}
          className="mt-3.5 flex gap-2.5"
        >
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-muted" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste article URL or arXiv ID (e.g. 2401.12345)…"
              className="h-11 w-full rounded-[10px] border border-sage-support bg-ivory pl-10 pr-3.5 text-[16px] text-forest-deep placeholder:text-forest-muted/70 focus:border-forest-muted focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !urlInput.trim()}
            className="rounded-[10px] border border-sage-support bg-sage-pale px-5 text-[15px] font-bold text-forest-deep hover:bg-sage-support disabled:opacity-50"
          >
            Fetch
          </button>
        </form>
      </div>

      {/* Sources list + Chunk viewer */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-5">
        <div className="overflow-y-auto rounded-[16px] border border-sage-support bg-cream p-5 shadow-card lg:col-span-2">
          <div className="mb-3 text-[15px] font-bold uppercase tracking-wider text-forest-muted">
            Source Library ({sources.length})
          </div>
          {isLoading ? (
            <div className="h-24 animate-pulse rounded-[12px] bg-sage-pale" />
          ) : sources.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-sage-support bg-ivory p-6 text-center">
              <BookOpen className="mx-auto mb-2 h-8 w-8 text-forest-muted" />
              <p className="text-[17px] font-bold text-forest-deep">No sources imported yet</p>
              <p className="mt-1 text-[15px] text-forest-deep/75">
                Upload a PDF or paste an arXiv ID above to begin extracting claims.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {sources.map((s) => {
                const selected = selectedSourceId === s.id;
                return (
                  <li key={s.id}>
                    <div
                      className={cn(
                        "rounded-[12px] border p-4 transition-all",
                        selected
                          ? "border-forest-muted bg-sage-pale/70 shadow-sm"
                          : "border-sage-support bg-ivory hover:bg-sage-pale/35"
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-sage-support bg-cream px-2.5 py-0.5 text-[14px] font-bold uppercase text-forest-muted">
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>{s.source_type}</span>
                        </span>
                        {s.year && (
                          <span className="inline-flex items-center gap-1 text-[14px] font-medium text-forest-muted">
                            <Calendar className="h-3.5 w-3.5" />
                            {s.year}
                          </span>
                        )}
                      </div>

                      <h3 className="mt-2 text-[18px] font-bold leading-snug text-forest-deep">
                        {s.title}
                      </h3>

                      {s.authors?.length > 0 && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-[15px] text-forest-muted">
                          <User className="h-3.5 w-3.5 shrink-0" />
                          <span className="line-clamp-1">{s.authors.join(", ")}</span>
                        </div>
                      )}

                      {s.abstract && (
                        <p className="mt-2 line-clamp-2 text-[15px] leading-relaxed text-forest-deep/80">
                          {s.abstract}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-sage-support/70 pt-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSourceId(s.id);
                            openSourceAtCitation({ sourceId: s.id, page: 1 });
                          }}
                          className={cn(
                            "rounded-[8px] px-3 py-1.5 text-[14px] font-bold transition-colors",
                            selected
                              ? "bg-forest-deep text-ivory"
                              : "border border-sage-support bg-cream text-forest-deep hover:bg-sage-pale"
                          )}
                        >
                          {selected ? "Inspecting Chunks" : "Inspect Citations"}
                        </button>
                        {s.url && (
                          <a
                            href={s.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-[8px] border border-sage-support bg-cream px-3 py-1.5 text-[14px] font-bold text-forest-muted hover:text-forest-deep"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Open URL</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="overflow-y-auto rounded-[16px] border border-sage-support bg-cream p-5 shadow-card lg:col-span-3">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[15px] font-bold uppercase tracking-wider text-forest-muted">
              Extracted Text & Citations
            </span>
            {sourceHighlight?.page && (
              <span className="rounded-full bg-sage-pale px-3 py-1 text-[14px] font-bold text-forest-deep">
                Page {sourceHighlight.page}
              </span>
            )}
          </div>
          {chunks.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-sage-support bg-ivory p-8 text-center">
              <p className="text-[17px] font-bold text-forest-deep">Select a source</p>
              <p className="mt-1 text-[15px] text-forest-deep/75">
                Choose any source from the library to inspect page-level chunks and verified quotes.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {chunks.map((c) => {
                const quote = sourceHighlight?.quote?.trim();
                const hasMatch = quote && c.text.toLowerCase().includes(quote.toLowerCase());
                return (
                  <div
                    key={c.chunk_id}
                    className={cn(
                      "rounded-[12px] border p-4 text-[16px] leading-relaxed",
                      hasMatch
                        ? "border-forest-muted bg-sage-pale/70 shadow-sm"
                        : "border-sage-support bg-ivory"
                    )}
                  >
                    <div className="mb-2 flex items-center justify-between text-[14px] font-bold text-forest-muted">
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
