"use client";

import { useState, useEffect } from "react";
import { ANNOUNCEMENTS_DATA, type AnnouncementItem } from "@/data/investorData";
import { BellRing, ExternalLink, Calendar, Filter, ArrowUpRight, Download, FileText } from "lucide-react";

interface DbAnnouncement {
  id: string;
  title: string;
  subtitle?: string | null;
  category?: string | null;
  published_date?: string | null;
  document_url?: string | null;
  document_name?: string | null;
}

export function AnnouncementsView() {
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [dbItems, setDbItems] = useState<DbAnnouncement[]>([]);

  useEffect(() => {
    let isMounted = true;
    async function fetchAnnouncements() {
      try {
        const res = await fetch("/api/v1/investor-content/public?section=announcements", {
          credentials: "include",
        });
        if (res.ok) {
          const json = await res.json();
          if (isMounted && Array.isArray(json.data)) {
            setDbItems(json.data);
          }
        }
      } catch {
        // fallback to seed
      }
    }
    fetchAnnouncements();
    return () => {
      isMounted = false;
    };
  }, []);

  const categories = [
    "All",
    "Press Release",
    "Trade & Logistics",
    "Strategic Insights",
    "Operational Briefing",
  ];

  const dynamicCards = dbItems.map((item) => ({
    id: item.id,
    title: item.title,
    date: item.published_date || "Recent",
    category: item.category || "Press Release",
    summary: item.subtitle || "Official corporate disclosure published to Investor Portal.",
    source: "EDEN BOUNTY Sdn. Bhd. Regulatory Desk",
    documentUrl: item.document_url,
  }));

  const allItems = [...dynamicCards, ...ANNOUNCEMENTS_DATA];

  const filtered = allItems.filter((item) =>
    activeCategory === "All" ? true : item.category === activeCategory
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl uppercase">
              Announcement &amp; Corporate News
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Regulatory disclosures, corporate press statements, commercial operational briefings, and sector insights.
          </p>
        </div>

        {/* Category Filters */}
        <div className="flex flex-wrap gap-1.5">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setActiveCategory(c)}
              className={`rounded px-3 py-1.5 font-mono text-[0.68rem] font-semibold transition ${
                activeCategory === c
                  ? "bg-brand text-brand-ink"
                  : "bg-panel text-ink-muted hover:text-ink border border-line"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Announcements Cards Grid */}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => (
          <div
            key={item.id}
            className="flex flex-col justify-between rounded-lg border border-line-strong bg-paper p-6 shadow-sm transition hover:border-brand/60 hover:shadow-md"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[0.68rem] text-ink-subtle flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-brand" />
                  {item.date}
                </span>
                <span className="rounded bg-panel-2 px-2 py-0.5 font-mono text-[0.62rem] uppercase font-semibold text-ink-muted border border-line">
                  {item.category}
                </span>
              </div>

              <h2 className="font-semibold text-ink text-sm sm:text-base leading-snug line-clamp-3">
                {item.title}
              </h2>

              <p className="text-xs text-ink-muted leading-relaxed line-clamp-3">
                {item.summary}
              </p>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-line pt-4 text-xs">
              <span className="font-mono text-[0.65rem] text-ink-subtle truncate max-w-[160px]">
                {item.source}
              </span>
              {"documentUrl" in item && item.documentUrl ? (
                <a
                  href={item.documentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[0.68rem] font-semibold text-brand hover:underline cursor-pointer"
                >
                  <FileText className="h-3 w-3" />
                  <span>Download PDF</span>
                  <ArrowUpRight className="h-3 w-3" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => alert(`Disclosure: ${item.title}`)}
                  className="inline-flex items-center gap-1 font-mono text-[0.68rem] font-semibold text-brand hover:underline cursor-pointer"
                >
                  <span>Read disclosure</span>
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
