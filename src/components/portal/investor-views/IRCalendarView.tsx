"use client";

import { useState } from "react";
import { IR_CALENDAR_DATA, type IRCalendarEvent } from "@/data/investorData";
import { Calendar, Clock, MapPin, Download, Filter, CheckCircle2 } from "lucide-react";

export function IRCalendarView() {
  const [selectedYear, setSelectedYear] = useState<string>("All");

  const filteredEvents = IR_CALENDAR_DATA.filter((e) =>
    selectedYear === "All" ? true : e.year.toString() === selectedYear
  );

  const downloadICS = (event: IRCalendarEvent) => {
    const icsContent = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//EDEN BOUNTY Sdn. Bhd.//Investor Relations//EN",
      "BEGIN:VEVENT",
      `SUMMARY:${event.topic}`,
      `DESCRIPTION:EDEN BOUNTY Investor Event: ${event.topic} at ${event.venue}`,
      `LOCATION:${event.venue}`,
      `STATUS:CONFIRMED`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
    const link = document.createElement("a");
    link.href = window.URL.createObjectURL(blob);
    link.setAttribute("download", `${event.topic.replace(/[^a-zA-Z0-9]/g, "_")}.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl uppercase">
              Investor Relations Calendar
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Schedule of quarterly earnings conference calls, opportunity day briefings, and equity analyst meetings.
          </p>
        </div>

        {/* Filter Year Buttons */}
        <div className="flex items-center gap-1.5">
          {["All", "2026", "2025", "2024"].map((y) => (
            <button
              key={y}
              onClick={() => setSelectedYear(y)}
              className={`rounded px-3 py-1.5 font-mono text-xs font-semibold transition ${
                selectedYear === y
                  ? "bg-brand text-brand-ink"
                  : "bg-panel text-ink-muted hover:text-ink border border-line"
              }`}
            >
              {y}
            </button>
          ))}
        </div>
      </div>

      {/* Main IR Calendar Table (matching PDF page 14) */}
      <div className="rounded-lg border border-line-strong bg-paper overflow-hidden shadow-sm">
        <div className="overflow-x-auto [scrollbar-width:thin]">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-line bg-panel font-mono text-[0.72rem] uppercase tracking-wider text-ink-muted">
                <th className="px-5 py-3.5 font-semibold text-ink w-36">Date</th>
                <th className="px-5 py-3.5 font-semibold text-ink w-48">Time</th>
                <th className="px-5 py-3.5 font-semibold text-ink">Topics</th>
                <th className="px-5 py-3.5 font-semibold text-ink w-64">Venue</th>
                <th className="px-5 py-3.5 text-right font-semibold text-ink w-32">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredEvents.map((evt) => (
                <tr key={evt.id} className="hover:bg-panel/60 transition-colors">
                  <td className="px-5 py-4 font-mono font-semibold text-ink">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-brand shrink-0" />
                      <span>{evt.date}</span>
                    </div>
                  </td>
                  <td className="px-5 py-4 font-mono text-ink-muted">
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-ink-subtle shrink-0" />
                      <span>{evt.time}</span>
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="space-y-1">
                      <span className="font-semibold text-ink text-sm sm:text-xs">
                        {evt.topic}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-panel-2 px-1.5 py-0.5 font-mono text-[0.62rem] uppercase font-semibold text-brand border border-brand/20">
                          {evt.type}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4 text-ink-muted">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-ink-subtle shrink-0" />
                      <span>{evt.venue}</span>
                    </div>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <button
                      onClick={() => downloadICS(evt)}
                      className="inline-flex items-center gap-1 rounded border border-line-strong bg-panel px-2.5 py-1.5 font-mono text-[0.65rem] text-ink hover:border-brand hover:text-brand transition cursor-pointer"
                    >
                      <Download className="h-3 w-3" />
                      <span>Add .ics</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
