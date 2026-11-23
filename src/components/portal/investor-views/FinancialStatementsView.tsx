"use client";

import { useState } from "react";
import { FINANCIAL_STATEMENTS_DATA, type QuarterDocument } from "@/data/investorData";
import { FileText, Download, Eye, Search } from "lucide-react";

export function FinancialStatementsView() {
  const [searchYear, setSearchYear] = useState<string>("");
  const [selectedDoc, setSelectedDoc] = useState<{ title: string; year: number; quarter: string; type: string } | null>(null);

  const filteredData = FINANCIAL_STATEMENTS_DATA.filter((row) =>
    searchYear ? row.year.toString().includes(searchYear) : true
  );

  const handleOpenDoc = (year: number, quarter: string, type: "Financial Statement" | "Changes in Operation") => {
    setSelectedDoc({
      title: `${year} ${quarter} ${type}`,
      year,
      quarter,
      type,
    });
  };

  const renderCell = (year: number, quarter: string, doc: QuarterDocument) => (
    <>
      <td className="px-3 py-3 text-center border-l border-line">
        {doc.hasFS ? (
          <button
            onClick={() => handleOpenDoc(year, quarter, "Financial Statement")}
            title={`View ${year} ${quarter} Financial Statement`}
            className="inline-flex items-center justify-center text-rose-500 hover:text-rose-600 transition p-1 hover:bg-rose-500/10 rounded"
          >
            <FileText className="h-4 w-4" />
          </button>
        ) : (
          <span className="text-ink-subtle">—</span>
        )}
      </td>
      <td className="px-3 py-3 text-center border-l border-line">
        {doc.hasChanges ? (
          <button
            onClick={() => handleOpenDoc(year, quarter, "Changes in Operation")}
            title={`View ${year} ${quarter} Changes in Operation`}
            className="inline-flex items-center justify-center text-rose-500 hover:text-rose-600 transition p-1 hover:bg-rose-500/10 rounded"
          >
            <FileText className="h-4 w-4" />
          </button>
        ) : (
          <span className="text-ink-subtle">—</span>
        )}
      </td>
    </>
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl uppercase">
              Financial Statements and Changes in Operation
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Complete historical registry of audited quarterly reports, changes in operations, and annual accounts.
          </p>
        </div>

        {/* Year Search */}
        <div className="relative w-full sm:w-56">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-subtle" />
          <input
            type="text"
            value={searchYear}
            onChange={(e) => setSearchYear(e.target.value)}
            placeholder="Filter by year (e.g. 2026)"
            className="w-full rounded border border-line-strong bg-panel py-2 pl-9 pr-3 text-xs text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none"
          />
        </div>
      </div>

      {/* Main Matrix Table */}
      <div className="rounded-lg border border-line-strong bg-paper overflow-hidden shadow-sm">
        <div className="overflow-x-auto [scrollbar-width:thin]">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-line bg-panel-2 font-mono uppercase tracking-wider text-ink-muted">
                <th rowSpan={2} className="px-4 py-3 font-semibold text-ink text-center align-middle w-24">
                  Year
                </th>
                <th colSpan={2} className="px-4 py-2 text-center font-semibold text-ink border-l border-line">
                  1st Quarter
                </th>
                <th colSpan={2} className="px-4 py-2 text-center font-semibold text-ink border-l border-line">
                  2nd Quarter
                </th>
                <th colSpan={2} className="px-4 py-2 text-center font-semibold text-ink border-l border-line">
                  3rd Quarter
                </th>
                <th colSpan={2} className="px-4 py-2 text-center font-semibold text-ink border-l border-line">
                  Annual
                </th>
              </tr>
              <tr className="border-b border-line bg-panel font-mono text-[0.62rem] uppercase tracking-wider text-ink-subtle">
                <th className="px-2 py-2 text-center border-l border-line">Financial Statement</th>
                <th className="px-2 py-2 text-center border-l border-line">Changes in Operation</th>
                <th className="px-2 py-2 text-center border-l border-line">Financial Statement</th>
                <th className="px-2 py-2 text-center border-l border-line">Changes in Operation</th>
                <th className="px-2 py-2 text-center border-l border-line">Financial Statement</th>
                <th className="px-2 py-2 text-center border-l border-line">Changes in Operation</th>
                <th className="px-2 py-2 text-center border-l border-line">Financial Statement</th>
                <th className="px-2 py-2 text-center border-l border-line">Changes in Operation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line font-mono">
              {filteredData.map((row) => (
                <tr key={row.year} className="hover:bg-panel/60 transition-colors">
                  <td className="px-4 py-3 text-center font-semibold text-ink">{row.year}</td>
                  {renderCell(row.year, "Q1", row.q1)}
                  {renderCell(row.year, "Q2", row.q2)}
                  {renderCell(row.year, "Q3", row.q3)}
                  {renderCell(row.year, "Annual", row.annual)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Document Viewer Modal */}
      {selectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-lg rounded-lg border border-line-strong bg-paper p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-line pb-4">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-rose-500" />
                <h3 className="font-semibold text-ink text-sm sm:text-base">{selectedDoc.title}</h3>
              </div>
              <button
                onClick={() => setSelectedDoc(null)}
                className="text-ink-subtle hover:text-ink text-sm font-mono"
              >
                ✕
              </button>
            </div>
            <div className="py-6 space-y-4">
              <p className="text-xs text-ink-muted">
                Official verified regulatory document submitted to the Securities & Corporate Registrar for{" "}
                <strong className="text-ink">{selectedDoc.year}</strong>.
              </p>
              <div className="rounded border border-line bg-panel p-4 text-xs font-mono space-y-1.5 text-ink-subtle">
                <p>Company: EDEN BOUNTY Sdn. Bhd.</p>
                <p>Document Type: {selectedDoc.type}</p>
                <p>Period: {selectedDoc.quarter} {selectedDoc.year}</p>
                <p>Status: Audited & Certified Regulatory Filing</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setSelectedDoc(null)}
                className="rounded border border-line px-4 py-2 text-xs font-semibold text-ink hover:bg-panel"
              >
                Close
              </button>
              <button
                onClick={() => {
                  alert(`Downloading ${selectedDoc.title}...`);
                  setSelectedDoc(null);
                }}
                className="inline-flex items-center gap-2 rounded bg-brand px-4 py-2 text-xs font-semibold text-brand-ink hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
