"use client";

import { useState } from "react";
import {
  LayoutDashboard,
  TrendingUp,
  FileSpreadsheet,
  BookOpen,
  Briefcase,
  Bell,
  Presentation,
  Users,
  PieChart,
  Calendar,
  MailCheck,
  Lock,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { INVESTOR_SECTIONS, type InvestorSectionId } from "@/data/investorData";
import { InvestorLoginModal } from "@/components/portal/InvestorLoginModal";
import { Shell } from "@/components/site/primitives";

const ICONS: Record<InvestorSectionId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  highlights: TrendingUp,
  statements: FileSpreadsheet,
  reports: BookOpen,
  kit: Briefcase,
  announcements: Bell,
  presentations: Presentation,
  meetings: Users,
  dividends: PieChart,
  calendar: Calendar,
  alerts: MailCheck,
};

export function InvestorPortalShowcase() {
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedSection, setSelectedSection] = useState<InvestorSectionId>("overview");

  const handleOpenSection = (sectionId: InvestorSectionId) => {
    setSelectedSection(sectionId);
    setModalOpen(true);
  };

  return (
    <>
      <section id="portal-hub" className="eb-section scroll-mt-32 border-b border-line bg-paper-2">
        <Shell>
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
            <div>
              <p className="eb-eyebrow">Investor Relations Portal</p>
              <h2 className="eb-display mt-3 text-[clamp(2rem,3.8vw,3.2rem)] text-ink">
                Eleven Comprehensive <em className="text-brand">Reporting</em> Modules.
              </h2>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
                Statutory disclosures, financial matrices, historical dividend schedules, and executive presentations are accessible through our secured investor portal.
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleOpenSection("highlights")}
              className="inline-flex items-center gap-2.5 rounded bg-brand px-5 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-brand-ink transition hover:opacity-95 shadow-sm self-start cursor-pointer"
            >
              <Lock className="h-4 w-4" />
              <span>Investor Sign In</span>
            </button>
          </div>

          {/* 10 Sections Showcase Cards Grid */}
          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {INVESTOR_SECTIONS.map((sec, idx) => {
              const Icon = ICONS[sec.id];
              return (
                <div
                  key={sec.id}
                  onClick={() => handleOpenSection(sec.id)}
                  className="group relative flex flex-col justify-between rounded-lg border border-line-strong bg-paper p-5 transition-all duration-300 hover:border-brand/70 hover:shadow-lg cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-panel-2 text-ink-muted group-hover:bg-brand/10 group-hover:text-brand transition-colors">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="flex items-center gap-1 rounded bg-panel-2 px-2 py-0.5 font-mono text-[0.62rem] text-ink-subtle border border-line group-hover:border-brand/30">
                        <Lock className="h-3 w-3 text-brand" />
                        <span>0{idx + 1}</span>
                      </span>
                    </div>

                    <h3 className="mt-4 text-sm font-semibold text-ink group-hover:text-brand transition-colors">
                      {sec.label}
                    </h3>
                    <p className="mt-1.5 text-xs text-ink-muted leading-relaxed line-clamp-2">
                      {sec.description}
                    </p>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-line pt-3 font-mono text-[0.65rem] text-ink-subtle group-hover:text-brand transition-colors">
                    <span>Access module</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-10 rounded-lg border border-line bg-panel p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-ink-muted">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-brand shrink-0" />
              <span>Authentication required. Registered shareholders and verified institutional partners may sign in using verified email credentials.</span>
            </div>
            <button
              onClick={() => handleOpenSection("highlights")}
              className="font-mono text-[0.68rem] uppercase tracking-wider text-brand hover:underline self-start sm:self-auto cursor-pointer"
            >
              Open Investor Login Modal →
            </button>
          </div>
        </Shell>
      </section>

      {/* Global Investor Login Modal */}
      <InvestorLoginModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        targetSection={selectedSection}
      />
    </>
  );
}
