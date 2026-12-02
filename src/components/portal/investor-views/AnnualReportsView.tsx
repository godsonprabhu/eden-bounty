"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { BrandMark } from "@/components/site/primitives";
import { fetchInvestorContent, type InvestorContentItem } from "@/lib/cms-api";
import {
  InvestorSectionEmpty,
  InvestorSectionError,
  InvestorSectionLoading,
} from "./InvestorSectionState";

export function AnnualReportsView() {
  const [reports, setReports] = useState<InvestorContentItem[]>([]);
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
    fetchInvestorContent("reports")
      .then((data) => {
        if (active) setReports(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load annual reports.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold uppercase tracking-tight text-ink sm:text-2xl">
              Annual Reports
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Published annual disclosures, audited financial statements, and governance reports.
          </p>
        </div>
      </div>

      {loading ? (
        <InvestorSectionLoading label="Loading annual reports..." />
      ) : error ? (
        <InvestorSectionError message={error} onRetry={reload} />
      ) : reports.length === 0 ? (
        <InvestorSectionEmpty
          title="No annual reports available"
          description="Published annual reports will appear here when available."
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {reports.map((report) => (
            <div
              key={report.id}
              className="flex flex-col justify-between rounded-lg border border-line-strong bg-paper p-5 shadow-sm transition hover:border-brand/60"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BrandMark className="h-5 w-5" />
                    <span className="font-mono text-[0.68rem] font-semibold uppercase tracking-wider text-brand">
                      {report.financial_year ? `FY ${report.financial_year}` : "Annual Report"}
                    </span>
                  </div>
                  {report.document_size && (
                    <span className="font-mono text-[0.65rem] text-ink-subtle">{report.document_size}</span>
                  )}
                </div>
                <h2 className="text-base font-semibold text-ink">{report.title}</h2>
                {report.description && (
                  <p className="text-xs leading-relaxed text-ink-muted">{report.description}</p>
                )}
              </div>

              <div className="mt-5 border-t border-line pt-4">
                {report.has_document && report.document_url ? (
                  <a
                    href={report.document_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded border border-line-strong bg-panel px-4 py-2 font-mono text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download PDF</span>
                  </a>
                ) : (
                  <p className="text-center font-mono text-[0.68rem] text-ink-subtle">
                    Document attachment pending
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
