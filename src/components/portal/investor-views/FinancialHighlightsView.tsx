"use client";

import { FINANCIAL_HIGHLIGHTS_DATA } from "@/data/investorData";
import { Table, ArrowDownToLine, TrendingUp, BarChart3, Info } from "lucide-react";

export function FinancialHighlightsView() {
  const { periods, financialStatements, marketPriceDates, marketPriceMetrics, valuationDates, valuationMetrics, notes } = FINANCIAL_HIGHLIGHTS_DATA;

  const exportCSV = () => {
    const headers = ["Metric", ...periods.map((p) => p.year)];
    const rows = financialStatements.map((m) => [m.name, m.y2026, m.y2025, m.y2024, m.y2023, m.y2022]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "EDEN_BOUNTY_Financial_Highlights.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-10">
      {/* Section Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl uppercase">
              Financial Highlights
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Consolidated financial position, operating performance, share price history, and valuation ratios.
          </p>
        </div>
        <button
          onClick={exportCSV}
          className="inline-flex items-center gap-2 self-start rounded border border-line-strong bg-panel px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
        >
          <ArrowDownToLine className="h-4 w-4" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Table 1: Financial Performance Highlights */}
      <div className="rounded-lg border border-line-strong bg-paper overflow-hidden shadow-sm">
        <div className="bg-panel-2 px-5 py-3 border-b border-line flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-brand" />
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Statement of Comprehensive Income & Financial Position
            </h2>
          </div>
        </div>

        <div className="overflow-x-auto [scrollbar-width:thin]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-panel font-mono text-[0.72rem] uppercase tracking-wider text-ink-muted">
                <th className="px-5 py-3.5 font-semibold text-ink">Period As of</th>
                {periods.map((p) => (
                  <th key={p.year} className="px-5 py-3.5 text-right font-semibold text-ink">
                    <div>{p.year}</div>
                    <div className="text-[0.65rem] font-normal text-ink-subtle">{p.date}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line font-mono text-xs">
              {financialStatements.map((row) => (
                <tr
                  key={row.name}
                  className={row.isTotal ? "bg-panel-2/60 font-semibold text-ink" : "hover:bg-panel/50 text-ink-muted"}
                >
                  <td className={`px-5 py-3 ${row.isTotal ? "font-bold text-ink" : "text-ink"}`}>
                    {row.name}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums">{row.y2026}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{row.y2025}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{row.y2024}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{row.y2023}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{row.y2022}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Grid of Tables 2 & 3 */}
      <div className="grid gap-8 lg:grid-cols-2">
        {/* Table 2: Share Price & Market Capitalisation */}
        <div className="rounded-lg border border-line-strong bg-paper overflow-hidden shadow-sm">
          <div className="bg-panel-2 px-5 py-3 border-b border-line flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-brand" />
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Market Capitalisation & Trading
            </h2>
          </div>
          <div className="overflow-x-auto [scrollbar-width:thin]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-panel font-mono text-[0.72rem] uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3 font-semibold text-ink">As of</th>
                  {marketPriceDates.map((d) => (
                    <th key={d} className="px-3 py-3 text-right font-normal text-ink-subtle text-[0.68rem]">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono text-xs">
                {marketPriceMetrics.map((row) => (
                  <tr key={row.name} className="hover:bg-panel/50">
                    <td className="px-4 py-3 font-medium text-ink">{row.name}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{row.d2026}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{row.d2025}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{row.d2024}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{row.d2023}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{row.d2022}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Table 3: Valuation Ratios */}
        <div className="rounded-lg border border-line-strong bg-paper overflow-hidden shadow-sm">
          <div className="bg-panel-2 px-5 py-3 border-b border-line flex items-center gap-2">
            <Table className="h-4 w-4 text-brand" />
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Key Valuation Ratios
            </h2>
          </div>
          <div className="overflow-x-auto [scrollbar-width:thin]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-panel font-mono text-[0.72rem] uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3 font-semibold text-ink">As of</th>
                  {valuationDates.map((d) => (
                    <th key={d} className="px-3 py-3 text-right font-normal text-ink-subtle text-[0.68rem]">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono text-xs">
                {valuationMetrics.map((row) => (
                  <tr key={row.name} className="hover:bg-panel/50">
                    <td className="px-4 py-3 font-medium text-ink">{row.name}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{row.d2026}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{row.d2025}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{row.d2024}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{row.d2023}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink">{row.d2022}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Footnotes */}
      <div className="rounded border border-line bg-panel p-4 text-xs text-ink-subtle flex items-start gap-2.5">
        <Info className="h-4 w-4 text-brand shrink-0 mt-0.5" />
        <div className="space-y-1">
          {notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      </div>
    </div>
  );
}
