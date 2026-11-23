"use client";

import { useState } from "react";
import { SHAREHOLDER_MEETINGS_DATA, type ShareholderMeetingItem } from "@/data/investorData";
import { Users, FileText, Camera, Video, Download, Calendar, MapPin, CheckCircle2 } from "lucide-react";

export function ShareholderMeetingsView() {
  const [activeSubTab, setActiveSubTab] = useState<"notices" | "photos" | "videos">("notices");

  const subTabs = [
    { id: "notices" as const, label: "Notices and Minutes", icon: FileText },
    { id: "photos" as const, label: "Meeting Photos", icon: Camera },
    { id: "videos" as const, label: "Webcast Recordings", icon: Video },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="border-b border-line pb-6">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-brand" />
          <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl uppercase">
            Shareholder Meetings
          </h1>
        </div>
        <p className="mt-1 text-xs text-ink-subtle">
          Official statutory documentation, meeting notices, approved resolutions, voting records, and proceedings.
        </p>

        {/* 3 Main Sub-Navigation Buttons (matching PDF page 10) */}
        <div className="mt-6 flex flex-wrap gap-3">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id)}
                className={`flex items-center gap-2 rounded-lg border px-5 py-3 font-mono text-xs font-semibold uppercase tracking-wider transition cursor-pointer ${
                  isActive
                    ? "border-brand bg-brand/10 text-brand shadow-sm"
                    : "border-line-strong bg-panel hover:border-brand/40 text-ink-muted hover:text-ink"
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? "text-brand" : "text-ink-subtle"}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtab 1: Notices and Minutes */}
      {activeSubTab === "notices" && (
        <div className="space-y-6">
          {SHAREHOLDER_MEETINGS_DATA.map((meeting) => (
            <div
              key={meeting.id}
              className="rounded-lg border border-line-strong bg-paper p-6 shadow-sm transition hover:border-brand/50 space-y-5"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-brand/10 px-2 py-0.5 font-mono text-[0.65rem] font-bold text-brand uppercase">
                      {meeting.type} {meeting.year}
                    </span>
                    <h2 className="text-base font-semibold text-ink sm:text-lg">
                      {meeting.title}
                    </h2>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-ink-subtle">
                    <span className="flex items-center gap-1.5 font-mono">
                      <Calendar className="h-3.5 w-3.5 text-brand" />
                      {meeting.date} ({meeting.time})
                    </span>
                    <span className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-brand" />
                      {meeting.venue}
                    </span>
                  </div>
                </div>
              </div>

              {/* Documents List */}
              <div>
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted mb-3">
                  Meeting Documents & Resolutions
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {meeting.documents.map((doc, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between rounded border border-line bg-panel p-3 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0 pr-2">
                        <FileText className="h-4 w-4 text-rose-500 shrink-0" />
                        <span className="truncate text-ink font-medium">{doc.name}</span>
                      </div>
                      <button
                        onClick={() => alert(`Downloading: ${doc.name}`)}
                        className="inline-flex items-center gap-1 rounded border border-line-strong bg-paper px-2.5 py-1 font-mono text-[0.65rem] text-ink hover:border-brand hover:text-brand transition shrink-0 cursor-pointer"
                      >
                        <Download className="h-3 w-3" />
                        <span>{doc.size}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Subtab 2: Photos */}
      {activeSubTab === "photos" && (
        <div className="space-y-6">
          <p className="text-xs text-ink-muted">
            High-resolution photographic archives from the 2024–2026 Annual General Meetings in Shah Alam, Selangor.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="group relative aspect-video overflow-hidden rounded-lg border border-line-strong bg-neutral-900"
              >
                <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                  <Camera className="h-8 w-8 text-brand/70 mb-2" />
                  <p className="text-xs font-semibold text-white">AGM Proceedings & Shareholder Session</p>
                  <p className="font-mono text-[0.62rem] text-neutral-400 mt-1">Photo Reference #{idx} · High-Res 4K</p>
                </div>
                <div className="absolute inset-0 bg-brand/10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <span className="rounded bg-paper px-3 py-1 font-mono text-xs text-ink shadow">View Full Size</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Subtab 3: Videos */}
      {activeSubTab === "videos" && (
        <div className="space-y-6">
          <p className="text-xs text-ink-muted">
            Full-length webcast recordings and executive question-and-answer transcripts.
          </p>
          <div className="grid gap-6 md:grid-cols-2">
            {SHAREHOLDER_MEETINGS_DATA.filter((m) => m.hasVideoRecording).map((m) => (
              <div
                key={m.id}
                className="rounded-lg border border-line-strong bg-paper overflow-hidden shadow-sm"
              >
                <div className="aspect-video bg-neutral-950 flex flex-col items-center justify-center text-white relative">
                  <Video className="h-12 w-12 text-brand" />
                  <p className="mt-2 font-mono text-xs text-neutral-300">{m.title}</p>
                  <span className="mt-1 font-mono text-[0.62rem] text-neutral-500">Live Recording Archive</span>
                </div>
                <div className="p-4 flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-ink text-sm">{m.title}</h3>
                    <p className="text-xs text-ink-subtle">{m.date}</p>
                  </div>
                  <button
                    onClick={() => alert(`Launching recording of ${m.title}...`)}
                    className="rounded bg-brand px-3 py-1.5 font-mono text-xs font-semibold text-brand-ink hover:opacity-90 cursor-pointer"
                  >
                    Play Webcast
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
