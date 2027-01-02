"use client";

import { useEffect, useState } from "react";
import { fetchInvestorKitDocuments, type InvestorKitDocumentItem } from "@/lib/cms-api";
import {
  Briefcase,
  Download,
  FileText,
  Loader2,
  Calendar,
  Tag,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";

export function InvestorKitView() {
  const [documents, setDocuments] = useState<InvestorKitDocumentItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchInvestorKitDocuments()
      .then((data) => {
        if (active) {
          setDocuments(data);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load investor kit documents.");
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Group documents by financial year
  const groupedByYear = documents.reduce<Record<string, InvestorKitDocumentItem[]>>((acc, doc) => {
    const yearKey = doc.financial_year ? `FY ${doc.financial_year}` : "General Documentation";
    if (!acc[yearKey]) {
      acc[yearKey] = [];
    }
    acc[yearKey].push(doc);
    return acc;
  }, {});

  const handleDownload = (doc: InvestorKitDocumentItem) => {
    if (doc.document_url) {
      window.open(doc.document_url, "_blank", "noopener,noreferrer");
    } else {
      alert(`Document ${doc.document_filename || doc.title} is currently being prepared by central administration.`);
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
              Investor Kit <span className="text-sm font-normal text-ink-muted">(Confidential Investor Disclosures)</span>
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Dedicated investor kits, corporate packs, and confidential documentation assigned specifically to your stakeholder account.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded border border-line bg-panel-2 px-3 py-1.5 font-mono text-xs text-ink-subtle">
          <ShieldCheck className="h-4 w-4 text-brand" />
          <span>Restricted Investor Isolation Active</span>
        </div>
      </div>

      {isLoading ? (
        <div className="p-16 flex flex-col items-center justify-center gap-3 text-ink-subtle text-xs">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
          <span>Retrieving your authorized Investor Kit documents...</span>
        </div>
      ) : errorMsg ? (
        <div className="p-6 rounded-[2px] bg-red-500/10 border border-red-500/30 text-xs text-red-400">
          <p className="font-semibold">Unable to load Investor Kit</p>
          <p className="mt-1">{errorMsg}</p>
        </div>
      ) : documents.length === 0 ? (
        <div className="rounded-lg border border-line-strong bg-paper p-12 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-panel-2 border border-line text-ink-subtle">
            <Briefcase className="h-7 w-7 text-brand" />
          </div>
          <div>
            <h3 className="font-heading font-semibold text-ink text-base">No Investor Kit Documents Assigned</h3>
            <p className="text-xs text-ink-subtle mt-1 max-w-md mx-auto">
              Your personalized investor kit documents and annual disclosure packs will appear here once assigned to your account by central administration.
            </p>
          </div>
          <div className="pt-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[2px] bg-panel-2 border border-line font-mono text-[11px] text-ink-muted">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand" />
              <span>Account Verified &amp; Ready for Document Delivery</span>
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {Object.entries(groupedByYear).map(([yearLabel, docs]) => (
            <div
              key={yearLabel}
              className="rounded-lg border border-line-strong bg-paper overflow-hidden shadow-sm space-y-4"
            >
              {/* Year Header Banner */}
              <div className="bg-emerald-950/90 dark:bg-emerald-950 px-5 py-3.5 border-b border-emerald-800 flex items-center justify-between text-white">
                <div className="flex items-center gap-2.5">
                  <Calendar className="h-4 w-4 text-emerald-400" />
                  <span className="font-mono text-base font-bold tracking-wider">{yearLabel}</span>
                </div>
                <span className="rounded bg-white/20 px-2.5 py-0.5 font-mono text-[0.65rem] uppercase tracking-wider font-semibold">
                  {docs.length} {docs.length === 1 ? "Document" : "Documents"}
                </span>
              </div>

              {/* Document List */}
              <div className="divide-y divide-line px-5 pb-5">
                {docs.map((doc) => (
                  <div
                    key={doc.id}
                    className="py-4 first:pt-2 last:pb-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 hover:bg-panel-2/30 transition-colors rounded px-2 -mx-2"
                  >
                    <div className="space-y-1.5 max-w-2xl">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-brand shrink-0" />
                        <h4 className="font-heading font-semibold text-ink text-sm">{doc.title}</h4>
                      </div>
                      {doc.description && (
                        <p className="text-xs text-ink-muted line-clamp-2 pl-6">
                          {doc.description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 pl-6 text-[11px] font-mono text-ink-subtle">
                        <span className="inline-flex items-center gap-1 rounded bg-panel-2 px-2 py-0.5 border border-line text-ink-muted">
                          <Tag className="h-3 w-3" />
                          <span>{doc.category}</span>
                        </span>
                        {doc.document_size && <span>Size: {doc.document_size}</span>}
                        {doc.document_filename && (
                          <span className="truncate max-w-xs">{doc.document_filename}</span>
                        )}
                        {doc.published_at && (
                          <span>
                            Published:{" "}
                            {new Date(doc.published_at).toLocaleDateString("en-MY", {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                            })}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 pl-6 sm:pl-0">
                      <button
                        type="button"
                        onClick={() => handleDownload(doc)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-[2px] bg-brand text-brand-contrast text-xs font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download PDF</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
