"use client";

import { useState } from "react";
import { PRESENTATIONS_DATA, type PresentationItem } from "@/data/investorData";
import { Presentation, Download, Play, Calendar, Layers, Video, FileText, CheckCircle2 } from "lucide-react";

export function PresentationsView() {
  const [activeTab, setActiveTab] = useState<"earnings" | "investor" | "interviews" | "video">("earnings");
  const [activeVideo, setActiveVideo] = useState<PresentationItem | null>(null);

  const tabs = [
    { id: "earnings" as const, label: "Quarterly Earnings", icon: Layers },
    { id: "investor" as const, label: "Investor Presentations", icon: Presentation },
    { id: "interviews" as const, label: "Interviews & Seminars", icon: FileText },
    { id: "video" as const, label: "Corporate Videos & Spotlights", icon: Video },
  ];

  const filtered = PRESENTATIONS_DATA.filter((p) => p.category === activeTab);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="border-b border-line pb-6">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-brand" />
          <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl uppercase">
            Presentations & Media
          </h1>
        </div>
        <p className="mt-1 text-xs text-ink-subtle">
          Executive briefings, quarterly earnings slide decks, analyst seminars, and corporate operational documentaries.
        </p>

        {/* 4 Main Category Cards/Pills (matching PDF page 9) */}
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-2 rounded-lg border p-4 text-center transition cursor-pointer ${
                  isActive
                    ? "border-brand bg-brand/10 text-brand shadow-sm"
                    : "border-line-strong bg-panel hover:border-brand/40 text-ink-muted hover:text-ink"
                }`}
              >
                <Icon className={`h-5 w-5 ${isActive ? "text-brand" : "text-ink-subtle"}`} />
                <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Presentation Decks Grid */}
      <div className="grid gap-6 md:grid-cols-2">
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
                <span className="rounded bg-panel-2 px-2 py-0.5 font-mono text-[0.62rem] uppercase font-semibold text-brand border border-brand/20">
                  {item.slidesOrDuration}
                </span>
              </div>

              <h2 className="font-semibold text-ink text-base leading-snug">
                {item.title}
              </h2>

              <p className="text-xs text-ink-muted leading-relaxed">
                {item.description}
              </p>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-line pt-4">
              <span className="font-mono text-[0.68rem] text-ink-subtle">
                Format: {item.format} {item.fileSize ? `(${item.fileSize})` : ""}
              </span>

              {item.category === "video" ? (
                <button
                  onClick={() => setActiveVideo(item)}
                  className="inline-flex items-center gap-1.5 rounded bg-brand px-3.5 py-1.5 text-xs font-semibold text-brand-ink transition hover:opacity-95 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Watch Video</span>
                </button>
              ) : (
                <button
                  onClick={() => alert(`Downloading presentation deck: ${item.title}`)}
                  className="inline-flex items-center gap-1.5 rounded bg-brand px-3.5 py-1.5 text-xs font-semibold text-brand-ink transition hover:opacity-95 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Deck</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Video Modal Player */}
      {activeVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-2xl rounded-lg border border-line-strong bg-paper p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-line pb-4">
              <div className="flex items-center gap-2">
                <Video className="h-5 w-5 text-brand" />
                <h3 className="font-semibold text-ink text-sm sm:text-base">{activeVideo.title}</h3>
              </div>
              <button
                onClick={() => setActiveVideo(null)}
                className="text-ink-subtle hover:text-ink text-sm font-mono"
              >
                ✕
              </button>
            </div>
            <div className="py-6 space-y-4">
              {/* Video Player Mockup */}
              <div className="aspect-video w-full rounded-lg bg-neutral-950 flex flex-col items-center justify-center text-white relative overflow-hidden border border-neutral-800">
                <Play className="h-16 w-16 text-brand fill-brand/20 transition hover:scale-110 cursor-pointer" />
                <p className="mt-3 font-mono text-xs text-neutral-400">
                  EDEN BOUNTY Media Player · {activeVideo.slidesOrDuration} · 1080p HD
                </p>
              </div>
              <p className="text-xs text-ink-muted">{activeVideo.description}</p>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setActiveVideo(null)}
                className="rounded bg-brand px-4 py-2 text-xs font-semibold text-brand-ink hover:opacity-95"
              >
                Close Player
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
