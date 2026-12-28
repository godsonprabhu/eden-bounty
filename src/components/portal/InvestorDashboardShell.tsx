"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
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
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  LogOut,
  ExternalLink,
  UserRound,
} from "lucide-react";
import { usePortalAuth } from "@/context/PortalAuthContext";
import { ThemeToggle } from "@/components/site/SiteHeader";
import { BrandMark } from "@/components/site/primitives";
import { siteConfig } from "@/config/site";
import { WebsiteChatWidget } from "@/components/site/WebsiteChatWidget";
import { INVESTOR_SECTIONS, type InvestorSectionId } from "@/data/investorData";

// Views
import { InvestorOverviewView } from "./investor-views/InvestorOverviewView";
import { FinancialHighlightsView } from "./investor-views/FinancialHighlightsView";
import { FinancialStatementsView } from "./investor-views/FinancialStatementsView";
import { AnnualReportsView } from "./investor-views/AnnualReportsView";
import { InvestorKitView } from "./investor-views/InvestorKitView";
import { AnnouncementsView } from "./investor-views/AnnouncementsView";
import { PresentationsView } from "./investor-views/PresentationsView";
import { ShareholderMeetingsView } from "./investor-views/ShareholderMeetingsView";
import { DividendInformationView } from "./investor-views/DividendInformationView";
import { IRCalendarView } from "./investor-views/IRCalendarView";
import { InvestorAlertsView } from "./investor-views/InvestorAlertsView";

const SECTION_ICONS: Record<InvestorSectionId, React.ComponentType<{ className?: string }>> = {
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

interface InvestorDashboardShellProps {
  children?: React.ReactNode;
}

export function InvestorDashboardShell({ children }: InvestorDashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, logout } = usePortalAuth();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Determine active section from URL query or default to 'overview'
  const sectionParam = searchParams.get("section") as InvestorSectionId | null;
  const initialSection: InvestorSectionId =
    sectionParam && INVESTOR_SECTIONS.some((s) => s.id === sectionParam)
      ? sectionParam
      : "overview";

  const [activeSection, setActiveSection] = useState<InvestorSectionId>(initialSection);
  const [prevSectionParam, setPrevSectionParam] = useState(sectionParam);

  // Sync state when URL searchParams changes
  if (sectionParam !== prevSectionParam) {
    setPrevSectionParam(sectionParam);
    if (sectionParam && INVESTOR_SECTIONS.some((s) => s.id === sectionParam)) {
      setActiveSection(sectionParam);
    }
  }

  const handleSelectSection = (id: InvestorSectionId) => {
    setActiveSection(id);
    setMobileDrawerOpen(false);

    // If on a sub-route (e.g. /profile), navigate back to /investors/portal?section=id
    if (pathname !== "/investors/portal") {
      router.push(`/investors/portal?section=${id}`);
    } else {
      // Update URL query cleanly without reload
      const url = new URL(window.location.href);
      url.searchParams.set("section", id);
      window.history.pushState({}, "", url.toString());
    }
  };

  // Render appropriate view based on active section
  const renderActiveView = () => {
    switch (activeSection) {
      case "overview":
        return <InvestorOverviewView onNavigateSection={handleSelectSection} />;
      case "highlights":
        return <FinancialHighlightsView />;
      case "statements":
        return <FinancialStatementsView />;
      case "reports":
        return <AnnualReportsView />;
      case "kit":
        return <InvestorKitView />;
      case "announcements":
        return <AnnouncementsView />;
      case "presentations":
        return <PresentationsView />;
      case "meetings":
        return <ShareholderMeetingsView />;
      case "dividends":
        return <DividendInformationView />;
      case "calendar":
        return <IRCalendarView />;
      case "alerts":
        return <InvestorAlertsView />;
      default:
        return <InvestorOverviewView onNavigateSection={handleSelectSection} />;
    }
  };

  return (
    <div className="flex min-h-dvh bg-paper text-ink">
      {/* Mobile Backdrop */}
      {mobileDrawerOpen && (
        <div
          onClick={() => setMobileDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden animate-in fade-in"
        />
      )}

      {/* Persistent Left-side Navigation Sidebar (Desktop + Mobile Slide-over Drawer) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-line bg-paper transition-all duration-300 lg:static ${
          collapsed ? "lg:w-20" : "lg:w-64"
        } ${mobileDrawerOpen ? "w-64 translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        {/* Sidebar Brand Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
          <Link
            href="/"
            className="flex items-center gap-3 overflow-hidden text-ink"
            title="Return to Public Website"
          >
            <BrandMark className="h-8 w-8 shrink-0" />
            {!collapsed && (
              <div className="flex flex-col leading-tight">
                <span className="font-bold text-xs tracking-wider uppercase text-ink">
                  EDEN BOUNTY
                </span>
                <span className="font-mono text-[0.62rem] uppercase tracking-widest text-brand">
                  INVESTOR IR
                </span>
              </div>
            )}
          </Link>

          {/* Desktop Collapse / Expand Toggle */}
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:flex h-7 w-7 items-center justify-center rounded border border-line-strong text-ink-muted hover:bg-panel hover:text-ink transition cursor-pointer"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>

          {/* Mobile Close Button */}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="Close menu"
            className="flex lg:hidden p-1.5 text-ink-muted hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 10 Navigation Items */}
        <nav
          aria-label="Investor Relations Sections"
          className="flex-1 overflow-y-auto px-3 py-4 space-y-1 [scrollbar-width:thin]"
        >
          {INVESTOR_SECTIONS.map((sec, idx) => {
            const Icon = SECTION_ICONS[sec.id];
            const isActive = activeSection === sec.id;

            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => handleSelectSection(sec.id)}
                title={collapsed ? `${idx + 1}. ${sec.label}` : undefined}
                className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium transition cursor-pointer ${
                  isActive
                    ? "bg-brand/10 text-brand font-semibold shadow-sm border border-brand/30"
                    : "text-ink-muted hover:bg-panel hover:text-ink border border-transparent"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    isActive ? "text-brand" : "text-ink-subtle group-hover:text-ink"
                  }`}
                />
                {!collapsed && (
                  <div className="flex-1 truncate">
                    <span className="block truncate">{sec.label}</span>
                  </div>
                )}
                {!collapsed && isActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-brand shrink-0" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: User Profile & Log Out */}
        <div className="border-t border-line p-3 bg-panel-2/50">
          {!collapsed ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3 px-1">
                <div suppressHydrationWarning className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand/20 font-mono text-xs font-bold text-brand">
                  {user?.full_name?.charAt(0) || "I"}
                </div>
                <div className="min-w-0 flex-1">
                  <p suppressHydrationWarning className="truncate text-xs font-semibold text-ink">
                    {user?.full_name || "Authorized Investor"}
                  </p>
                  <p suppressHydrationWarning className="truncate font-mono text-[0.62rem] text-ink-subtle">
                    {user?.email || "investor@edenbounty.org"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1 border-t border-line">
                <Link href="/investors/portal/profile" className="flex flex-1 items-center justify-center gap-2 rounded border border-line-strong bg-panel py-2 text-xs font-mono font-medium text-ink hover:border-brand hover:text-brand transition"><UserRound className="h-3.5 w-3.5" /><span>Profile</span></Link>
                <button
                  type="button"
                  onClick={logout}
                  className="flex flex-1 items-center justify-center gap-2 rounded border border-line-strong bg-panel py-2 text-xs font-mono font-medium text-ink hover:border-brand hover:text-brand transition cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Log out</span>
                </button>
                <ThemeToggle className="h-8 w-8" />
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div
                suppressHydrationWarning
                title={user?.email || "Investor Account"}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/20 font-mono text-xs font-bold text-brand"
              >
                {user?.full_name?.charAt(0) || "I"}
              </div>
              <Link href="/investors/portal/profile" title="Profile" className="flex h-8 w-8 items-center justify-center rounded border border-line-strong text-ink hover:text-brand transition"><UserRound className="h-3.5 w-3.5" /></Link>
              <button
                type="button"
                onClick={logout}
                title="Log out"
                className="flex h-8 w-8 items-center justify-center rounded border border-line-strong text-ink hover:text-brand transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-line bg-paper/90 px-4 sm:px-8 backdrop-blur-md">
          <div className="flex items-center gap-3">
            {/* Mobile Hamburger Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="flex lg:hidden rounded border border-line-strong p-2 text-ink hover:bg-panel"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Breadcrumb / Current Section Header */}
            <div className="flex items-center gap-2 text-xs font-mono text-ink-subtle">
              <span className="hidden sm:inline">EDEN BOUNTY</span>
              <span className="hidden sm:inline">/</span>
              <span>Investor Portal</span>
              <span>/</span>
              <span className="font-semibold text-brand">
                {INVESTOR_SECTIONS.find((s) => s.id === activeSection)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <WebsiteChatWidget />
            <Link
              href="/"
              className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[0.68rem] uppercase tracking-wider text-ink-muted hover:text-brand transition"
            >
              <span>Main Website</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
            <div className="hidden sm:block h-4 w-px bg-line" />
            <div className="flex items-center gap-2">
              <span className="hidden md:inline font-mono text-[0.65rem] text-ink-subtle">
                Session Active
              </span>
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            </div>
          </div>
        </header>

        {/* Dashboard Content Container */}
        <main id="portal-main" className="flex-1 overflow-y-auto p-4 sm:p-8 lg:p-10">
          <div className="mx-auto max-w-6xl">
            {/* If there's a specialized sub-route page content (like /profile or /documents), render it, otherwise render the active IR view */}
            {pathname === "/investors/portal" ? renderActiveView() : children}
          </div>
        </main>

        {/* Footer */}
        <footer className="border-t border-line px-4 py-4 text-center font-mono text-[0.62rem] text-ink-subtle sm:px-8">
          {siteConfig.legalName} · Confidential Investor Relations Portal · Authorised Session Only
        </footer>
      </div>
    </div>
  );
}
