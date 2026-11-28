"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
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
    return <div className="h-28 animate-pulse rounded-[12px] bg-sage-pale" />;
  }

  if (artifacts.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-[12px] border border-dashed border-sage-support bg-ivory/60 p-8 text-center">
        <p className="font-serif text-base font-medium text-forest-deep">No artifacts generated yet</p>
        <p className="mt-1 text-xs text-forest-deep/70">
          Ask ResearchGraph to compare papers, find research gaps, or plan an experiment.
        </p>
      </div>
    );
  }

  const ordered = selectedArtifactId
    ? [...artifacts].sort((a, b) => (a.id === selectedArtifactId ? -1 : b.id === selectedArtifactId ? 1 : 0))
    : artifacts;

  return (
    <div className="space-y-4">
      {ordered.map((art) => (
        <ArtifactRenderer key={art.id} artifact={art} />
      ))}
    </div>
  );
}

