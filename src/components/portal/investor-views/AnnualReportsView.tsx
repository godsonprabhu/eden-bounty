"use client";

import { useState, useEffect } from "react";
import { ANNUAL_REPORTS_DATA, type AnnualReportItem } from "@/data/investorData";
import { BookOpen, Download, ExternalLink, FileText, CheckCircle2 } from "lucide-react";
import { BrandMark } from "@/components/site/primitives";

interface DbReport {
  id: string;
  title: string;
  subtitle?: string | null;
  fiscal_year?: number | null;
  document_url?: string | null;
  document_name?: string | null;
  document_size?: string | null;
}

export function AnnualReportsView() {
  const [downloadingYear, setDownloadingYear] = useState<number | null>(null);
  const [dbReports, setDbReports] = useState<DbReport[]>([]);

  useEffect(() => {
    let isMounted = true;
    async function loadReports() {
      try {
        const res = await fetch("/api/v1/investor-content/public?section=annual-reports", {
          credentials: "include",
        });
        if (res.ok) {
          const json = await res.json();
          if (isMounted && Array.isArray(json.data)) {
            setDbReports(json.data);
          }
        }
      } catch {
        // fallback to seed
      }
    }
    loadReports();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleDownload = (year: number) => {
    setDownloadingYear(year);
    setTimeout(() => {
      setDownloadingYear(null);
    }, 1200);
  };

  const dynamicItems: AnnualReportItem[] = dbReports.map((r, i) => ({
    year: r.fiscal_year || 2026 - i,
    title: r.title,
    subtitle: r.subtitle || "Consolidated Annual Registration Statement",
    fileSize: r.document_size || "18.4 MB",
    themeGradient: "from-emerald-950 via-slate-900 to-black",
    accentColor: "#059669",
    highlights: ["Official Annual Report Archive", "Statutory Disclosures & Governance"],
  }));

  const allReports = [...dynamicItems, ...ANNUAL_REPORTS_DATA];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl uppercase">
              Annual Report <span className="text-sm font-normal text-ink-muted">(Form 56-1 One Report Archive)</span>
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Comprehensive annual disclosures, audited financial statements, sustainability milestones, and governance reports.
          </p>
        </div>
      </div>

      {/* Grid of Annual Reports */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {allReports.map((item) => (
          <div
            key={`${item.year}-${item.title}`}
            className="group flex flex-col rounded-lg border border-line-strong bg-paper overflow-hidden shadow-sm transition hover:border-brand/60 hover:shadow-md"
          >
            {/* Visual Book Cover */}
            <div className={`relative flex h-64 flex-col justify-between p-5 bg-gradient-to-br ${item.themeGradient} text-white overflow-hidden`}>
              <div className="absolute inset-0 opacity-20 [mask-image:radial-gradient(circle_at_center,white,transparent_80%)]">
                <svg className="h-full w-full" width="100" height="100" viewBox="0 0 100 100" fill="none">
                  <path d="M0 0L100 100M100 0L0 100" stroke="currentColor" strokeWidth="0.5" />
                </svg>
              </div>

              {/* Cover Top Header */}
              <div className="relative z-10 flex items-center justify-between">
                <div className="flex items-center gap-1.5 rounded bg-black/40 px-2 py-1 backdrop-blur-md">
                  <BrandMark className="h-4 w-4" />
                  <span className="font-mono text-[0.62rem] font-bold tracking-widest text-emerald-400">EDEN BOUNTY</span>
                </div>
                <span className="rounded bg-white/20 px-2 py-0.5 font-mono text-[0.65rem] font-bold text-white backdrop-blur-md">
                  {item.year}
                </span>
              </div>

              {/* Cover Title */}
              <div className="relative z-10 space-y-1">
                <div className="font-mono text-[0.6rem] uppercase tracking-wider text-emerald-300">Annual Report</div>
                <h2 className="text-base font-bold leading-tight drop-shadow-sm">{item.title}</h2>
                <p className="text-[0.65rem] text-slate-300 line-clamp-2">{item.subtitle}</p>
              </div>

              {/* Cover Footer Details */}
              <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-2 font-mono text-[0.62rem] text-slate-400">
                <span>{item.year} Financial Year</span>
                <span>{item.fileSize}</span>
              </div>
            </div>

            {/* Bottom Download Bar */}
            <div className="flex items-center justify-between p-3.5 bg-panel-2 border-t border-line text-xs">
              <span className="font-mono text-[0.65rem] text-ink-subtle">{item.year} Disclosures</span>
              <button
                type="button"
                onClick={() => handleDownload(item.year)}
                className="inline-flex items-center gap-1.5 rounded bg-brand px-3 py-1.5 font-mono text-[0.68rem] font-bold text-brand-ink transition hover:bg-brand-hover shadow-xs cursor-pointer"
              >
                {downloadingYear === item.year ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 animate-bounce" />
                    <span>Opening...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" />
                    <span>Download PDF</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
