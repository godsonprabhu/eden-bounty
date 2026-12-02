"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine, Download, TrendingUp } from "lucide-react";
import { fetchInvestorContent, type InvestorContentItem } from "@/lib/cms-api";
import {
  InvestorSectionEmpty,
  InvestorSectionError,
  InvestorSectionLoading,
} from "./InvestorSectionState";

function formatMetricLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function FinancialHighlightsView() {
  const [items, setItems] = useState<InvestorContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const reload = () => {
    setLoading(true);
    setError(null);
    setRefreshTick((n) => n + 1);
  };

  useEffect(() => {
    let active = true;
    fetchInvestorContent("highlights")
      .then((data) => {
        if (active) setItems(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load financial highlights.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const exportCSV = () => {
    if (items.length === 0) return;
    const headers = ["Financial Year", "Title", "Category", "Metric", "Value"];
    const rows: string[][] = [];
    for (const item of items) {
      const year = item.financial_year ? String(item.financial_year) : "—";
      const cat = item.category || "—";
      const metrics = item.metrics && typeof item.metrics === "object" ? Object.entries(item.metrics) : [];
      if (metrics.length === 0) {
        rows.push([year, item.title, cat, "—", "—"]);
      } else {
        for (const [k, v] of metrics) {
          rows.push([year, item.title, cat, formatMetricLabel(k), String(v ?? "—")]);
        }
      }
    }
    const csv = [headers.join(","), ...rows.map((r) => r.map(escapeCsvCell).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "EDEN_BOUNTY_Financial_Highlights.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold uppercase tracking-tight text-ink sm:text-2xl">
              Financial Highlights
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Published financial position, operating performance, and verified corporate metrics.
          </p>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={exportCSV}
            className="inline-flex cursor-pointer items-center gap-2 self-start rounded border border-line-strong bg-panel px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
          >
            <ArrowDownToLine className="h-4 w-4" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        )}
      </div>

      {loading ? (
        <InvestorSectionLoading label="Loading financial highlights..." />
      ) : error ? (
        <InvestorSectionError message={error} onRetry={reload} />
      ) : items.length === 0 ? (
        <InvestorSectionEmpty
          title="No financial highlights published"
          description="Verified financial performance figures will appear here once published by EDEN BOUNTY."
        />
      ) : (
        <div className="space-y-6">
          {items.map((item) => {
            const metrics = item.metrics && typeof item.metrics === "object" ? Object.entries(item.metrics) : [];
            return (
              <div key={item.id} className="overflow-hidden rounded-lg border border-line-strong bg-paper shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel-2 px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-brand" aria-hidden="true" />
                    <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-ink">
                      {item.title}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.financial_year && (
                      <span className="rounded border border-line bg-panel px-2 py-0.5 font-mono text-[0.65rem] text-ink-subtle">
                        FY {item.financial_year}
                      </span>
                    )}
                    {item.category && (
                      <span className="rounded border border-brand/20 bg-brand/10 px-2 py-0.5 font-mono text-[0.65rem] font-semibold text-brand">
                        {item.category}
                      </span>
                    )}
                  </div>
                </div>
                <div className="space-y-4 p-5">
                  {item.description && <p className="text-xs leading-relaxed text-ink-muted">{item.description}</p>}
                  {metrics.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {metrics.map(([key, val]) => (
                        <div key={key} className="rounded border border-line bg-panel p-3.5">
                          <p className="font-mono text-[0.65rem] uppercase tracking-wider text-ink-subtle">
                            {formatMetricLabel(key)}
                          </p>
                          <p className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                            {String(val ?? "—")}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  {item.has_document && item.document_url && (
                    <div className="pt-1">
                      <a
                        href={item.document_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded border border-line-strong bg-panel px-3 py-1.5 font-mono text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{item.document_filename || "Download Supporting Document"}</span>
                      </a>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
