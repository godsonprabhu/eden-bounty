"use client";

import { useEffect, useState } from "react";
import { Calendar, Download } from "lucide-react";
import { fetchInvestorContent, type InvestorContentItem } from "@/lib/cms-api";
import {
  InvestorSectionEmpty,
  InvestorSectionError,
  InvestorSectionLoading,
} from "./InvestorSectionState";

export function IRCalendarView() {
  const [events, setEvents] = useState<InvestorContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<string>("All");
  const [refreshTick, setRefreshTick] = useState(0);

  const reload = () => {
    setLoading(true);
    setError(null);
    setRefreshTick((n) => n + 1);
  };

  useEffect(() => {
    let active = true;
    fetchInvestorContent("calendar")
      .then((data) => {
        if (active) setEvents(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load IR calendar.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const years = [
    "All",
    ...Array.from(
      new Set(
        events
          .map((e) => e.financial_year ?? (e.event_date ? new Date(e.event_date).getFullYear() : null))
          .filter((y): y is number => y !== null)
          .map(String)
      )
    ).sort((a, b) => Number(b) - Number(a)),
  ];

  const filtered = events.filter((e) => {
    if (selectedYear === "All") return true;
    const yr = e.financial_year ?? (e.event_date ? new Date(e.event_date).getFullYear() : null);
    return yr !== null && String(yr) === selectedYear;
  });

  const downloadICS = (event: InvestorContentItem) => {
    const dt = event.event_date ? new Date(event.event_date) : new Date(event.created_at);
    const dtStamp = dt.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const icsContent = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//EDEN BOUNTY Sdn. Bhd.//Investor Relations//EN",
      "BEGIN:VEVENT",
      `UID:${event.id}@edenbounty.org`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${dtStamp}`,
      `SUMMARY:${event.title}`,
      `DESCRIPTION:${(event.description || event.title).replace(/\r?\n/g, " ")}`,
      "STATUS:CONFIRMED",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${event.title.replace(/[^a-zA-Z0-9]/g, "_")}.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold uppercase tracking-tight text-ink sm:text-2xl">
              Investor Relations Calendar
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Scheduled earnings briefings, shareholder meetings, and corporate disclosure dates.
          </p>
        </div>

        {years.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {years.map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => setSelectedYear(y)}
                className={`cursor-pointer rounded px-3 py-1.5 font-mono text-xs font-semibold transition ${
                  selectedYear === y
                    ? "bg-brand text-brand-ink"
                    : "border border-line bg-panel text-ink-muted hover:text-ink"
                }`}
              >
                {y}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <InvestorSectionLoading label="Loading IR calendar..." />
      ) : error ? (
        <InvestorSectionError message={error} onRetry={reload} />
      ) : filtered.length === 0 ? (
        <InvestorSectionEmpty
          title="No IR calendar events scheduled"
          description="Upcoming investor events and reporting dates will appear here once scheduled."
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line-strong bg-paper shadow-sm">
          <div className="overflow-x-auto [scrollbar-width:thin]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-panel font-mono text-[0.72rem] uppercase tracking-wider text-ink-muted">
                  <th className="w-44 px-5 py-3.5 font-semibold text-ink">Date</th>
                  <th className="px-5 py-3.5 font-semibold text-ink">Event</th>
                  <th className="w-44 px-5 py-3.5 font-semibold text-ink">Category</th>
                  <th className="w-32 px-5 py-3.5 text-right font-semibold text-ink">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((evt) => {
                  const dt = evt.event_date || evt.created_at;
                  return (
                    <tr key={evt.id} className="transition-colors hover:bg-panel/60">
                      <td className="px-5 py-4 font-mono font-semibold text-ink">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
                          <span>{new Date(dt).toLocaleDateString("en-MY", { year: "numeric", month: "short", day: "numeric" })}</span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-ink">{evt.title}</p>
                        {evt.description && <p className="mt-0.5 text-ink-muted">{evt.description}</p>}
                      </td>
                      <td className="px-5 py-4 font-mono text-ink-subtle">{evt.category || "—"}</td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => downloadICS(evt)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-line-strong bg-panel px-2.5 py-1.5 font-mono text-[0.68rem] font-semibold text-ink transition hover:border-brand hover:text-brand"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          <span>.ICS</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
