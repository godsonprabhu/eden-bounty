"use client";

import { useEffect, useState } from "react";
import { Calendar, Download, FileText, Layers, Presentation, Video } from "lucide-react";
import { fetchInvestorContent, type InvestorContentItem } from "@/lib/cms-api";
import {
  InvestorSectionEmpty,
  InvestorSectionError,
  InvestorSectionLoading,
} from "./InvestorSectionState";

export function PresentationsView() {
  const [items, setItems] = useState<InvestorContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("all");
  const [refreshTick, setRefreshTick] = useState(0);

  const reload = () => {
    setLoading(true);
    setError(null);
    setRefreshTick((n) => n + 1);
  };

  useEffect(() => {
    let active = true;
    fetchInvestorContent("presentations")
      .then((data) => {
        if (active) setItems(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load presentations.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const tabs = [
    { id: "all", label: "All Briefings", icon: Layers },
    { id: "earnings", label: "Quarterly Earnings", icon: Presentation },
    { id: "investor", label: "Investor Presentations", icon: FileText },
    { id: "video", label: "Corporate Media", icon: Video },
  ];

  const filtered = items.filter((item) => {
    if (activeTab === "all") return true;
    const cat = (item.category || "").toLowerCase();
    return cat.includes(activeTab);
  });

  return (
    <div className="space-y-8">
      <div className="border-b border-line pb-6">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-brand" />
          <h1 className="text-xl font-bold uppercase tracking-tight text-ink sm:text-2xl">
            Presentations &amp; Media
          </h1>
        </div>
        <p className="mt-1 text-xs text-ink-subtle">
          Executive briefings, earnings slide decks, and analyst seminar materials.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border p-4 text-center transition ${
                  isActive
                    ? "border-brand bg-brand/10 text-brand shadow-sm"
                    : "border-line-strong bg-panel text-ink-muted hover:border-brand/40 hover:text-ink"
                }`}
              >
                <Icon className={`h-5 w-5 ${isActive ? "text-brand" : "text-ink-subtle"}`} aria-hidden="true" />
                <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <InvestorSectionLoading label="Loading presentations..." />
      ) : error ? (
        <InvestorSectionError message={error} onRetry={reload} />
      ) : filtered.length === 0 ? (
        <InvestorSectionEmpty
          title="No presentations available"
          description="Published investor presentations and briefings will appear here when available."
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {filtered.map((item) => {
            const dateStr = item.event_date || item.published_at || item.created_at;
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-lg border border-line-strong bg-paper p-6 shadow-sm transition hover:border-brand/60"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-mono text-[0.68rem] text-ink-subtle">
                      <Calendar className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                      {new Date(dateStr).toLocaleDateString("en-MY", { year: "numeric", month: "short", day: "numeric" })}
                    </span>
                    {item.category && (
                      <span className="rounded border border-brand/20 bg-brand/10 px-2 py-0.5 font-mono text-[0.62rem] font-semibold uppercase text-brand">
                        {item.category}
                      </span>
                    )}
                  </div>
                  <h2 className="text-base font-semibold leading-snug text-ink">{item.title}</h2>
                  {item.description && (
                    <p className="text-xs leading-relaxed text-ink-muted">{item.description}</p>
                  )}
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-line pt-4">
                  <span className="font-mono text-[0.68rem] text-ink-subtle">
                    {item.document_size ? `PDF (${item.document_size})` : "Presentation"}
                  </span>
                  {item.has_document && item.document_url ? (
                    <a
                      href={item.document_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded border border-line-strong bg-panel px-3 py-1.5 font-mono text-[0.7rem] font-semibold text-ink transition hover:border-brand hover:text-brand"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download</span>
                    </a>
                  ) : (
                    <span className="font-mono text-[0.68rem] text-ink-subtle">No attachment</span>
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
