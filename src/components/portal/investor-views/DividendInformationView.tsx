"use client";

import { useEffect, useState } from "react";
import { fetchInvestorDividends, type InvestorDividendItem } from "@/lib/cms-api";
import {
  Coins,
  ArrowDownToLine,
  Download,
  Quote,
  ShieldCheck,
  CheckCircle2,
  Loader2,
} from "lucide-react";

export function DividendInformationView() {
  const [dividends, setDividends] = useState<InvestorDividendItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<string>("All");

  useEffect(() => {
    let active = true;
    fetchInvestorDividends()
      .then((data) => {
        if (active) {
          setDividends(data);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load dividend records.");
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const years = Array.from(new Set(dividends.map((d) => d.financial_year.toString()))).sort(
    (a, b) => Number(b) - Number(a)
  );

  const filteredDividends = dividends.filter((d) =>
    selectedYear === "All" ? true : d.financial_year.toString() === selectedYear
  );

  const exportDividendsCSV = () => {
    if (dividends.length === 0) return;
    const headers = [
      "Financial Year",
      "Period",
      "Entitlement / Rate",
      "Payout Policy",
      "Status",
      "Payment Date",
      "Record Date",
      "Document",
    ];
    const rows = filteredDividends.map((r) => [
      r.financial_year,
      r.period,
      r.dividend_rate || (r.gross_amount ? `${r.gross_amount} ${r.currency}` : "—"),
      r.payout_policy,
      r.status,
      r.payment_date ? new Date(r.payment_date).toISOString().split("T")[0] : "—",
      r.record_date ? new Date(r.record_date).toISOString().split("T")[0] : "—",
      r.document_filename || "—",
    ]);
    const csvContent =
      "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "EDEN_BOUNTY_Dividend_Statements.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadNotice = (d: InvestorDividendItem) => {
    if (d.document_url) {
      window.open(d.document_url, "_blank", "noopener,noreferrer");
    } else {
      alert(`Supporting dividend voucher or notice for ${d.period} FY ${d.financial_year} is being generated.`);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl uppercase">
              Dividend Information &amp; Policy
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Verified shareholder distributions, payout schedules, and statutory distribution vouchers assigned to your stakeholder holdings.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center gap-2 rounded border border-line bg-panel-2 px-3 py-1.5 font-mono text-xs text-ink-subtle">
            <ShieldCheck className="h-4 w-4 text-brand" />
            <span>Investor Ownership Enforced</span>
          </div>
          {dividends.length > 0 && (
            <button
              type="button"
              onClick={exportDividendsCSV}
              className="inline-flex items-center gap-2 rounded border border-line-strong bg-panel px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
            >
              <ArrowDownToLine className="h-4 w-4" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Corporate Policy Statement Banner */}
      <div className="relative overflow-hidden rounded-lg border border-line-strong bg-gradient-to-br from-neutral-900 to-neutral-950 p-6 sm:p-8 text-white shadow-md">
        <Quote className="h-10 w-10 text-brand/30 absolute right-6 top-6 pointer-events-none" />
        <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-brand">
          Corporate Dividend Policy
        </p>
        <blockquote className="mt-3 text-sm sm:text-base leading-relaxed text-neutral-200 italic max-w-4xl">
          &ldquo;Dividend distributions are determined based on verified operational performance and board approval. All declarations reflect actual financial outcomes rather than projected returns.&rdquo;
        </blockquote>
        <div className="mt-6 flex flex-wrap items-center gap-6 border-t border-white/10 pt-4 text-xs font-mono text-neutral-400">
          <span>
            Payout: <strong className="text-emerald-400 font-semibold">Based on actuals</strong>
          </span>
          <span>
            Approval Authority: <strong className="text-white">Board of Directors</strong>
          </span>
          <span>
            Payment Instrument: <strong className="text-white">Direct Commercial Wire / Cash Voucher</strong>
          </span>
        </div>
      </div>

      {/* Dividend Statements & Schedule */}
      {isLoading ? (
        <div className="p-16 flex flex-col items-center justify-center gap-3 text-ink-subtle text-xs">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
          <span>Retrieving your authorized dividend distribution records...</span>
        </div>
      ) : errorMsg ? (
        <div className="p-6 rounded-[2px] bg-red-500/10 border border-red-500/30 text-xs text-red-400">
          <p className="font-semibold">Unable to load dividend statements</p>
          <p className="mt-1">{errorMsg}</p>
        </div>
      ) : dividends.length === 0 ? (
        <div className="rounded-lg border border-line-strong bg-paper p-12 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-panel-2 border border-line text-ink-subtle">
            <Coins className="h-7 w-7 text-brand" />
          </div>
          <div>
            <h3 className="font-heading font-semibold text-ink text-base">No Dividend Records Registered</h3>
            <p className="text-xs text-ink-subtle mt-1 max-w-md mx-auto">
              Dividend distributions declared for your holdings will be registered here following Board of Directors authorization.
            </p>
          </div>
          <div className="pt-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[2px] bg-panel-2 border border-line font-mono text-[11px] text-ink-muted">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand" />
              <span>Entitlement Registry Active · Payout: Based on actuals</span>
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-line-strong bg-paper overflow-hidden shadow-sm space-y-4">
          <div className="bg-panel-2 px-5 py-4 border-b border-line flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-ink">
                Authorized Shareholder Dividend Schedule
              </h2>
              <p className="text-xs text-ink-subtle">
                Individual records verified by Board of Directors · Payout: Based on actuals
              </p>
            </div>

            {years.length > 1 && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-ink-muted font-mono">Filter Year:</span>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="rounded border border-line bg-panel px-3 py-1.5 text-xs text-ink font-mono focus:border-brand focus:outline-none"
                >
                  <option value="All">All Years</option>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      FY {y}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="overflow-x-auto [scrollbar-width:thin]">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-line bg-panel font-mono text-[0.7rem] uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3 font-semibold text-ink">Financial Year</th>
                  <th className="px-4 py-3 font-semibold text-ink">Period</th>
                  <th className="px-4 py-3 font-semibold text-ink">Entitlement / Rate</th>
                  <th className="px-4 py-3 font-semibold text-ink">Payout Policy</th>
                  <th className="px-4 py-3 font-semibold text-ink">Payment Date</th>
                  <th className="px-4 py-3 font-semibold text-ink">Record Date</th>
                  <th className="px-4 py-3 font-semibold text-ink">Status</th>
                  <th className="px-4 py-3 text-right font-semibold text-ink">Voucher / Notice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono">
                {filteredDividends.map((row) => (
                  <tr key={row.id} className="hover:bg-panel/60 transition-colors">
                    <td className="px-4 py-3.5 font-semibold text-ink">FY {row.financial_year}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[0.62rem] font-bold uppercase ${
                          row.period === "Final"
                            ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20"
                            : "bg-amber-500/10 text-amber-500 border border-amber-500/20"
                        }`}
                      >
                        {row.period}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-ink font-semibold">
                      {row.dividend_rate || (row.gross_amount ? `${row.gross_amount} ${row.currency}` : "—")}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-ink-muted">
                      <span className="font-semibold text-emerald-500">{row.payout_policy}</span>
                    </td>
                    <td className="px-4 py-3.5 text-ink whitespace-nowrap">
                      {row.payment_date
                        ? new Date(row.payment_date).toLocaleDateString("en-MY", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })
                        : "—"}
                    </td>
                    <td className="px-4 py-3.5 text-ink-muted whitespace-nowrap">
                      {row.record_date
                        ? new Date(row.record_date).toLocaleDateString("en-MY", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })
                        : "—"}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center gap-1 text-[10px] uppercase font-bold text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded-[2px]">
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      {row.document_url ? (
                        <button
                          type="button"
                          onClick={() => handleDownloadNotice(row)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[2px] bg-panel-2 border border-line text-xs font-heading font-medium text-ink hover:text-brand hover:border-brand transition-colors"
                        >
                          <Download className="h-3 w-3 text-brand" />
                          <span>PDF Voucher</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-ink-subtle italic">Direct Settlement</span>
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
