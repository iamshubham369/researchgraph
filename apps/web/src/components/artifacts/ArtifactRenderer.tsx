"use client";

import React, { useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowUpDown, ExternalLink } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Artifact, EvidenceRef } from "@/lib/types";
import { useWorkspaceStore } from "@/store/workspaceStore";

interface ComparisonRow {
  paper_title: string;
  year: number;
  source_id: string;
  methods: { text: string; evidence?: EvidenceRef | null };
  datasets: { text: string; evidence?: EvidenceRef | null };
  key_findings: { text: string; evidence?: EvidenceRef | null };
  limitations: { text: string; evidence?: EvidenceRef | null };
}

const colHelper = createColumnHelper<ComparisonRow>();

function EvidenceCell({
  value,
  sourceId,
}: {
  value: { text: string; evidence?: EvidenceRef | null };
  sourceId: string;
}) {
  const openSourceAtCitation = useWorkspaceStore((s) => s.openSourceAtCitation);
  return (
    <div>
      <div className="text-xs text-forest-deep">{value.text}</div>
      {value.evidence?.quote && (
        <button
          type="button"
          onClick={() =>
            openSourceAtCitation({
              sourceId: value.evidence?.source_id || sourceId,
              page: value.evidence?.page || 1,
              quote: value.evidence?.quote,
            })
          }
          className="mt-0.5 text-[10px] font-medium text-forest-muted underline"
        >
          p.{value.evidence.page || 1} evidence
        </button>
      )}
    </div>
  );
}

function ComparisonTableView({ rows }: { rows: ComparisonRow[] }) {
  const [sorting, setSorting] = useState<SortingState>([]);

  const columns = useMemo(
    () => [
      colHelper.accessor("paper_title", {
        header: "Paper",
        cell: (info) => <span className="font-medium text-forest-deep">{info.getValue()}</span>,
      }),
      colHelper.accessor("year", {
        header: "Year",
        cell: (info) => <span className="text-forest-muted">{info.getValue()}</span>,
      }),
      colHelper.accessor((r) => r.methods.text, {
        id: "methods",
        header: "Methods",
        cell: (info) => (
          <EvidenceCell value={info.row.original.methods} sourceId={info.row.original.source_id} />
        ),
      }),
      colHelper.accessor((r) => r.datasets.text, {
        id: "datasets",
        header: "Datasets",
        cell: (info) => (
          <EvidenceCell value={info.row.original.datasets} sourceId={info.row.original.source_id} />
        ),
      }),
      colHelper.accessor((r) => r.key_findings.text, {
        id: "key_findings",
        header: "Findings",
        cell: (info) => (
          <EvidenceCell
            value={info.row.original.key_findings}
            sourceId={info.row.original.source_id}
          />
        ),
      }),
      colHelper.accessor((r) => r.limitations.text, {
        id: "limitations",
        header: "Limitations",
        cell: (info) => (
          <EvidenceCell
            value={info.row.original.limitations}
            sourceId={info.row.original.source_id}
          />
        ),
      }),
    ],
    []
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="overflow-x-auto rounded-[10px] border border-sage-support bg-ivory">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-sage-support bg-sage-pale/60 text-[11px] font-medium text-forest-muted">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header) => (
                <th key={header.id} className="px-3 py-2">
                  <button
                    type="button"
                    onClick={header.column.getToggleSortingHandler()}
                    className="inline-flex items-center gap-1 hover:text-forest-deep"
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id} className="border-b border-sage-support/60 align-top">
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="px-3 py-2.5">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ArtifactRenderer({
  artifact,
  compact = false,
  onOpenInWorkspace,
}: {
  artifact: Artifact;
  compact?: boolean;
  onOpenInWorkspace?: (artifact: Artifact) => void;
}) {
  const data = artifact.data as Record<string, unknown>;

  return (
    <div
      data-testid={`artifact-${artifact.type}`}
      className="rounded-[12px] border border-sage-support bg-sage-pale/45 p-3.5"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div>
          <div className="text-[10px] font-medium uppercase tracking-wider text-forest-muted">
            {artifact.type.replaceAll("_", " ")}
          </div>
          <h4 className="font-serif text-sm font-medium text-forest-deep">{artifact.title}</h4>
        </div>
        {compact && onOpenInWorkspace && (
          <button
            type="button"
            onClick={() => onOpenInWorkspace(artifact)}
            className="inline-flex items-center gap-1 rounded-[8px] border border-sage-support bg-ivory px-2.5 py-1 text-[11px] font-medium text-forest-deep hover:bg-sage-pale"
          >
            <span>Open in workspace</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        )}
      </div>

      {artifact.type === "comparison_table" && (
        <ComparisonTableView rows={(data.rows as ComparisonRow[]) || []} />
      )}

      {artifact.type === "research_gap_map" && (
        <div className="space-y-2">
          {((data.gaps as Array<Record<string, unknown>>) || []).map((gap, idx) => (
            <div
              key={idx}
              className="rounded-[8px] border border-sage-support bg-ivory p-2.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium text-forest-deep">{String(gap.title)}</span>
                <span className="rounded-full border border-sage-support bg-sage-pale px-2 py-0.5 text-[10px] uppercase text-forest-muted">
                  {String(gap.severity || "medium")}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-forest-deep/80">{String(gap.description || "")}</p>
            </div>
          ))}
        </div>
      )}

      {artifact.type === "methodology_breakdown" && (
        <div className="space-y-2">
          {((data.stages as Array<Record<string, unknown>>) || []).map((st, idx) => (
            <div
              key={idx}
              className="rounded-[8px] border border-sage-support bg-ivory p-2.5 text-xs"
            >
              <div className="font-medium text-forest-deep">{String(st.stage)}</div>
              <p className="mt-1 text-[11px] text-forest-deep/80">{String(st.detail || "")}</p>
            </div>
          ))}
        </div>
      )}

      {artifact.type === "experiment_plan" && (
        <div className="space-y-2 rounded-[10px] border border-sage-support bg-ivory p-3 text-xs">
          <div>
            <span className="font-medium text-forest-muted">Objective:</span>{" "}
            <span>{String(data.objective || "")}</span>
          </div>
          <div>
            <span className="font-medium text-forest-muted">Model:</span>{" "}
            <span>{String(data.model || "")}</span>
          </div>
          <div>
            <span className="font-medium text-forest-muted">Dataset:</span>{" "}
            <span>{String(data.dataset || "")}</span>
          </div>
          <pre className="overflow-x-auto rounded-[8px] bg-sage-pale/60 p-2 font-mono text-[11px] text-forest-deep">
            {JSON.stringify(data.config || {}, null, 2)}
          </pre>
        </div>
      )}

      {artifact.type === "result_table_and_chart" && (
        <div className="space-y-3">
          {Array.isArray(data.runs) && data.runs.length > 0 && (
            <>
              <div className="overflow-x-auto rounded-[10px] border border-sage-support bg-ivory">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-sage-support bg-sage-pale/60 text-[11px] text-forest-muted">
                    <tr>
                      <th className="px-3 py-1.5">Run</th>
                      <th className="px-3 py-1.5">Accuracy</th>
                      <th className="px-3 py-1.5">Macro F1</th>
                      <th className="px-3 py-1.5">Latency (ms)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.runs as Array<Record<string, unknown>>).map((r, i) => (
                      <tr key={i} className="border-b border-sage-support/60">
                        <td className="px-3 py-1.5 font-medium">{String(r.name)}</td>
                        <td className="px-3 py-1.5">{Number(r.accuracy ?? 0).toFixed(3)}</td>
                        <td className="px-3 py-1.5">{Number(r.macro_f1 ?? 0).toFixed(3)}</td>
                        <td className="px-3 py-1.5">{String(r.cpu_latency_ms ?? "-")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="h-44 w-full rounded-[10px] border border-sage-support bg-ivory p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.runs as Array<Record<string, unknown>>}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#D7DFD2" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#29372E" }} />
                    <YAxis domain={[0, 1]} tick={{ fontSize: 10, fill: "#29372E" }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="accuracy" fill="#526B58" name="Accuracy" />
                    <Bar dataKey="macro_f1" fill="#8EA392" name="Macro F1" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </div>
      )}

      {artifact.type === "research_summary" && (
        <div className="rounded-[10px] border border-sage-support bg-ivory p-3 text-xs leading-relaxed text-forest-deep">
          {String(data.summary || "")}
        </div>
      )}
    </div>
  );
}

