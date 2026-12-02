"use client";

import { useEffect, useState } from "react";
import { Calendar, Download } from "lucide-react";
import { fetchInvestorContent, type InvestorContentItem } from "@/lib/cms-api";
import {
  InvestorSectionEmpty,
  InvestorSectionError,
  InvestorSectionLoading,
} from "./InvestorSectionState";

export function AnnouncementsView() {
  const [items, setItems] = useState<InvestorContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [refreshTick, setRefreshTick] = useState(0);

  const reload = () => {
    setLoading(true);
    setError(null);
    setRefreshTick((n) => n + 1);
  };

  useEffect(() => {
    let active = true;
    fetchInvestorContent("announcements")
      .then((data) => {
        if (active) setItems(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load announcements.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const categories = [
    "All",
    ...Array.from(new Set(items.map((i) => i.category).filter((c): c is string => Boolean(c)))),
  ];

  const filtered = items.filter((item) =>
    activeCategory === "All" ? true : item.category === activeCategory
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold uppercase tracking-tight text-ink sm:text-2xl">
              Announcement &amp; Corporate News
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Regulatory disclosures, corporate statements, and official investor briefings.
          </p>
        </div>

        {categories.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setActiveCategory(c)}
                className={`cursor-pointer rounded px-3 py-1.5 font-mono text-[0.68rem] font-semibold transition ${
                  activeCategory === c
                    ? "bg-brand text-brand-ink"
                    : "border border-line bg-panel text-ink-muted hover:text-ink"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <InvestorSectionLoading label="Loading announcements..." />
      ) : error ? (
        <InvestorSectionError message={error} onRetry={reload} />
      ) : filtered.length === 0 ? (
        <InvestorSectionEmpty
          title="No announcements published"
          description="Official corporate announcements will appear here when published."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const dateStr = item.published_at || item.event_date || item.created_at;
            return (
              <div
                key={item.id}
                className="rounded-lg border border-line-strong bg-paper p-5 shadow-sm transition hover:border-brand/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-[0.68rem] text-ink-subtle">
                    <Calendar className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                    <span>{new Date(dateStr).toLocaleDateString("en-MY", { year: "numeric", month: "short", day: "numeric" })}</span>
                  </div>
                  {item.category && (
                    <span className="rounded border border-brand/20 bg-brand/10 px-2 py-0.5 font-mono text-[0.62rem] font-semibold uppercase text-brand">
                      {item.category}
                    </span>
                  )}
                </div>
                <h2 className="mt-2.5 text-base font-semibold text-ink">{item.title}</h2>
                {item.description && (
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{item.description}</p>
                )}
                {item.has_document && item.document_url && (
                  <div className="mt-4">
                    <a
                      href={item.document_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded border border-line-strong bg-panel px-3 py-1.5 font-mono text-[0.7rem] font-semibold text-ink transition hover:border-brand hover:text-brand"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{item.document_filename || "Download Attachment"}</span>
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
