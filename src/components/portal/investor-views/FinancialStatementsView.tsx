"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Search } from "lucide-react";
import { fetchInvestorContent, type InvestorContentItem } from "@/lib/cms-api";
import {
  InvestorSectionEmpty,
  InvestorSectionError,
  InvestorSectionLoading,
} from "./InvestorSectionState";

export function FinancialStatementsView() {
  const [items, setItems] = useState<InvestorContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchYear, setSearchYear] = useState<string>("");
  const [refreshTick, setRefreshTick] = useState(0);

  const reload = () => {
    setLoading(true);
    setError(null);
    setRefreshTick((n) => n + 1);
  };

  useEffect(() => {
    let active = true;
    fetchInvestorContent("statements")
      .then((data) => {
        if (active) setItems(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load financial statements.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const filtered = items.filter((item) =>
    searchYear.trim()
      ? String(item.financial_year ?? "").includes(searchYear.trim()) ||
        item.title.toLowerCase().includes(searchYear.trim().toLowerCase())
      : true
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold uppercase tracking-tight text-ink sm:text-2xl">
              Financial Statements and Changes in Operation
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Published quarterly and annual financial statements issued to verified investors.
          </p>
        </div>

        <div className="relative w-full sm:w-56">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
          <input
            type="text"
            value={searchYear}
            onChange={(e) => setSearchYear(e.target.value)}
            placeholder="Filter by year (e.g. 2026)"
            className="w-full rounded border border-line-strong bg-panel py-2 pl-9 pr-3 text-xs text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <InvestorSectionLoading label="Loading financial statements..." />
      ) : error ? (
        <InvestorSectionError message={error} onRetry={reload} />
      ) : filtered.length === 0 ? (
        <InvestorSectionEmpty
          title="No financial statements available"
          description={
            searchYear.trim()
              ? "No financial statements match your filter."
              : "Published financial statements will appear here when available."
          }
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line-strong bg-paper shadow-sm">
          <div className="overflow-x-auto [scrollbar-width:thin]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-panel font-mono text-[0.72rem] uppercase tracking-wider text-ink-muted">
                  <th className="px-5 py-3.5 font-semibold text-ink">Year</th>
                  <th className="px-5 py-3.5 font-semibold text-ink">Statement Title</th>
                  <th className="px-5 py-3.5 font-semibold text-ink">Category</th>
                  <th className="px-5 py-3.5 text-right font-semibold text-ink">Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-panel/60">
                    <td className="px-5 py-4 font-mono font-semibold text-ink">
                      {item.financial_year ?? "—"}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-start gap-2">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                        <div>
                          <p className="font-semibold text-ink">{item.title}</p>
                          {item.description && (
                            <p className="mt-0.5 text-ink-muted">{item.description}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4 font-mono text-ink-subtle">
                      {item.category || "—"}
                    </td>
                    <td className="px-5 py-4 text-right">
                      {item.has_document && item.document_url ? (
                        <a
                          href={item.document_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded border border-line-strong bg-panel px-3 py-1.5 font-mono text-[0.7rem] font-semibold text-ink transition hover:border-brand hover:text-brand"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Download{item.document_size ? ` (${item.document_size})` : ""}</span>
                        </a>
                      ) : (
                        <span className="font-mono text-ink-subtle">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
