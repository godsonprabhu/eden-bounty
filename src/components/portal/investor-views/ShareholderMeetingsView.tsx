"use client";

import { useEffect, useState } from "react";
import { Calendar, Download, FileText } from "lucide-react";
import { fetchInvestorContent, type InvestorContentItem } from "@/lib/cms-api";
import {
  InvestorSectionEmpty,
  InvestorSectionError,
  InvestorSectionLoading,
} from "./InvestorSectionState";

export function ShareholderMeetingsView() {
  const [meetings, setMeetings] = useState<InvestorContentItem[]>([]);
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
    fetchInvestorContent("meetings")
      .then((data) => {
        if (active) setMeetings(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load shareholder meetings.");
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
      <div className="border-b border-line pb-6">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-brand" />
          <h1 className="text-xl font-bold uppercase tracking-tight text-ink sm:text-2xl">
            Shareholder Meetings
          </h1>
        </div>
        <p className="mt-1 text-xs text-ink-subtle">
          Official statutory documentation, meeting notices, approved resolutions, and proceedings.
        </p>
      </div>

      {loading ? (
        <InvestorSectionLoading label="Loading shareholder meetings..." />
      ) : error ? (
        <InvestorSectionError message={error} onRetry={reload} />
      ) : meetings.length === 0 ? (
        <InvestorSectionEmpty
          title="No shareholder meetings published"
          description="Notices, agendas, and meeting minutes will appear here once published."
        />
      ) : (
        <div className="space-y-6">
          {meetings.map((meeting) => {
            const dateStr = meeting.event_date || meeting.published_at || meeting.created_at;
            return (
              <div
                key={meeting.id}
                className="space-y-4 rounded-lg border border-line-strong bg-paper p-6 shadow-sm"
              >
                <div className="flex flex-col gap-2 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {meeting.category && (
                        <span className="rounded bg-brand/10 px-2 py-0.5 font-mono text-[0.65rem] font-bold uppercase text-brand">
                          {meeting.category}
                        </span>
                      )}
                      <h2 className="text-base font-semibold text-ink sm:text-lg">{meeting.title}</h2>
                    </div>
                    <div className="mt-2 flex items-center gap-2 font-mono text-xs text-ink-subtle">
                      <Calendar className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                      <span>{new Date(dateStr).toLocaleString("en-MY", { dateStyle: "medium", timeStyle: "short" })}</span>
                    </div>
                  </div>
                </div>

                {meeting.description && (
                  <p className="text-xs leading-relaxed text-ink-muted">{meeting.description}</p>
                )}

                {meeting.agenda && (
                  <div className="rounded border border-line bg-panel p-4">
                    <p className="font-mono text-[0.68rem] font-semibold uppercase tracking-wider text-ink-muted">
                      Agenda
                    </p>
                    <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-ink">
                      {Array.isArray(meeting.agenda) ? meeting.agenda.join("\n") : meeting.agenda}
                    </p>
                  </div>
                )}

                {meeting.has_document && meeting.document_url && (
                  <div className="pt-1">
                    <a
                      href={meeting.document_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded border border-line-strong bg-panel px-3.5 py-2 font-mono text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
                    >
                      <FileText className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                      <span>{meeting.document_filename || "Download Notice & Minutes"}</span>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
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
