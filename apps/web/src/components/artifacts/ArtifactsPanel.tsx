"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Layers } from "lucide-react";
import { api } from "@/lib/api";
import { ArtifactRenderer } from "./ArtifactRenderer";

export function ArtifactsPanel({
  workspaceId,
  selectedArtifactId,
}: {
  workspaceId: string;
  selectedArtifactId?: string | null;
}) {
  const { data: artifacts = [], isLoading } = useQuery({
    queryKey: ["artifacts", workspaceId],
    queryFn: () => api.listArtifacts(workspaceId),
    enabled: Boolean(workspaceId),
  });

  if (isLoading) {
    return <div className="h-36 animate-pulse rounded-[16px] bg-sage-pale" />;
  }

  if (artifacts.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-[16px] border border-dashed border-sage-support bg-cream p-10 text-center shadow-card">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-[14px] border border-sage-support bg-sage-pale text-forest-muted">
          <Layers className="h-7 w-7" />
        </div>
        <h2 className="text-[24px] font-bold text-forest-deep">No artifacts generated yet</h2>
        <p className="mt-2 max-w-md text-[17px] leading-relaxed text-forest-deep/75">
          Ask ResearchGraph in chat to compare papers, map research gaps, or generate experiment
          reports, notes, and structured tables.
        </p>
      </div>
    );
  }

  const ordered = selectedArtifactId
    ? [...artifacts].sort((a, b) => (a.id === selectedArtifactId ? -1 : b.id === selectedArtifactId ? 1 : 0))
    : artifacts;

  return (
    <div className="space-y-5">
      <div className="rounded-[16px] border border-sage-support bg-cream p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[24px] font-bold text-forest-deep">Research Artifacts</h2>
            <p className="mt-0.5 text-[16px] text-forest-muted">
              Generated comparison tables, gap maps, reports, code, datasets, and research notes.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sage-support bg-sage-pale px-3.5 py-1 text-[14px] font-bold text-forest-deep">
            <FileText className="h-4 w-4 text-forest-muted" />
            {artifacts.length} {artifacts.length === 1 ? "Artifact" : "Artifacts"}
          </span>
        </div>
      </div>

      <div className="space-y-5">
        {ordered.map((art) => (
          <ArtifactRenderer key={art.id} artifact={art} />
        ))}
      </div>
    </div>
  );
}
