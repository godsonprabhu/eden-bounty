"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  Inbox,
  ShieldCheck,
  Activity,
  User,
  Landmark,
  PackageCheck,
  Users,
  ChevronDown,
  ChevronRight,
  TrendingUp,
  Layers,
  Building2,
  FileSpreadsheet,
  BookOpen,
  FolderArchive,
  Megaphone,
  Presentation,
  CalendarDays,
  Coins,
  Bell,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { useTheme } from "@/context/ThemeContext";
import { CorporateLogo } from "@/components/ui/CorporateLogo";
import { cn } from "@/lib/utils";

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  superAdminOnly?: boolean;
}

const OPERATIONS_NAV: NavItem[] = [
  {
    name: "Overview",
    href: "/admin",
    icon: LayoutDashboard,
  },
  {
    name: "Enquiries",
    href: "/admin/enquiries",
    icon: Inbox,
  },
  {
    name: "Communication Centre",
    href: "/admin/communication",
    icon: Inbox,
  },
  {
    name: "Customers",
    href: "/admin/customers",
    icon: Users,
  },
  {
    name: "Orders",
    href: "/admin/orders",
    icon: PackageCheck,
  },
  {
    name: "Investors",
    href: "/admin/investors",
    icon: Landmark,
    superAdminOnly: true,
  },
  {
    name: "Audit Ledger",
    href: "/admin/audit",
    icon: ShieldCheck,
    superAdminOnly: true,
  },
  {
    name: "Security Monitor",
    href: "/admin/monitoring",
    icon: Activity,
    superAdminOnly: true,
  },
  {
    name: "Administrators",
    href: "/admin/administrators",
    icon: User,
    superAdminOnly: true,
  },
];

export const INVESTOR_SUBSECTIONS = [
  { name: "Financial Highlights", slug: "financial-highlights", icon: TrendingUp },
  { name: "Financial Statements", slug: "financial-statements", icon: FileSpreadsheet },
  { name: "Annual Reports", slug: "annual-reports", icon: BookOpen },
  { name: "Investor Kit", slug: "investor-kit", icon: FolderArchive },
  { name: "Announcements", slug: "announcements", icon: Megaphone },
  { name: "Presentations", slug: "presentations", icon: Presentation },
  { name: "Shareholder Meetings", slug: "shareholder-meetings", icon: CalendarDays },
  { name: "Dividend Information", slug: "dividend-information", icon: Coins },
  { name: "Investor Calendar", slug: "investor-calendar", icon: CalendarDays },
  { name: "Investor Alerts", slug: "investor-alerts", icon: Bell },
];

export function AdminSidebar({ className }: { className?: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentSection = searchParams?.get("section") || "financial-highlights";
  const { user, hasRole } = useAdminAuth();
  const { theme } = useTheme();

  const isSuperAdmin = hasRole("SUPER_ADMIN");
  const isInvestorMgmtActive = pathname.startsWith("/admin/investor-management");
  const [investorExpanded, setInvestorExpanded] = useState<boolean>(true);

  // Keep expanded if active
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    if (isInvestorMgmtActive) {
      setInvestorExpanded(true);
    }
  }

  return (
    <aside
      className={cn(
        "eb-glass-strong !border-y-0 !border-l-0 flex flex-col h-full text-ink",
        className
      )}
    >
      {/* Brand & Console Title Header */}
      <div className="p-5 border-b border-line">
        <Link href="/admin" className="flex items-center gap-3 group">
          <CorporateLogo
            size="sm"
            variant={theme === "dark" ? "dark" : "light"}
            withSubtitle={false}
          />
        </Link>
        <div className="mt-2.5 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-ink-subtle">
          <span>Central Console</span>
          <span className="text-brand">v2.1.0</span>
        </div>
      </div>

      {/* Primary Navigation Links */}
      <nav className="flex-1 p-3 space-y-4 overflow-y-auto" aria-label="Admin navigation">
        {/* Operations Section */}
        <div>
          <div className="px-3 py-1.5 text-[10px] font-mono uppercase tracking-wider text-ink-subtle">
            Operations
          </div>
          <div className="space-y-1 mt-1">
            {OPERATIONS_NAV.map((item) => {
              if (item.superAdminOnly && !isSuperAdmin) {
                return null;
              }

              const isActive =
                item.href === "/admin"
                  ? pathname === "/admin"
                  : pathname.startsWith(item.href);

              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-[2px] text-xs font-heading font-semibold transition-all",
                    isActive
                      ? "bg-brand-soft text-brand border-l-2 border-brand font-bold"
                      : "text-ink-muted hover:bg-panel-2 hover:text-ink"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive ? "text-brand" : "text-ink-subtle"
                    )}
                  />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Content & Enterprise Management Section */}
        <div>
          <div className="px-3 py-1.5 text-[10px] font-mono uppercase tracking-wider text-ink-subtle">
            Management &amp; CMS
          </div>
          <div className="space-y-1 mt-1">
            {/* Investor Management with 10 Subsections Accordion */}
            <div>
              <div
                className={cn(
                  "flex items-center justify-between px-3 py-2 rounded-[2px] text-xs font-heading font-semibold transition-all cursor-pointer group",
                  isInvestorMgmtActive
                    ? "bg-brand-soft text-brand border-l-2 border-brand font-bold"
                    : "text-ink-muted hover:bg-panel-2 hover:text-ink"
                )}
                onClick={() => setInvestorExpanded(!investorExpanded)}
              >
                <Link
                  href="/admin/investor-management?section=financial-highlights"
                  className="flex items-center gap-3 flex-1 min-w-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    setInvestorExpanded(true);
                  }}
                >
                  <TrendingUp
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isInvestorMgmtActive ? "text-brand" : "text-ink-subtle"
                    )}
                  />
                  <span className="truncate">Investor Management</span>
                </Link>
                <button
                  type="button"
                  aria-label="Toggle Investor Subsections"
                  className="p-1 text-ink-subtle hover:text-ink"
                  onClick={(e) => {
                    e.stopPropagation();
                    setInvestorExpanded(!investorExpanded);
                  }}
                >
                  {investorExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {/* 10 Investor Subsections */}
              {investorExpanded && (
                <div className="pl-6 pr-1 py-1 space-y-0.5 border-l border-line/60 ml-4 mt-1">
                  {INVESTOR_SUBSECTIONS.map((sub) => {
                    const isSubActive =
                      isInvestorMgmtActive && currentSection === sub.slug;
                    const SubIcon = sub.icon;

                    return (
                      <Link
                        key={sub.slug}
                        href={`/admin/investor-management?section=${sub.slug}`}
                        className={cn(
                          "flex items-center gap-2.5 px-2.5 py-1.5 rounded-[2px] text-[11px] font-heading transition-all",
                          isSubActive
                            ? "bg-brand/10 text-brand font-bold"
                            : "text-ink-subtle hover:text-ink hover:bg-panel-2/60"
                        )}
                      >
                        <SubIcon
                          className={cn(
                            "h-3 w-3 shrink-0",
                            isSubActive ? "text-brand" : "text-ink-subtle/80"
                          )}
                        />
                        <span className="truncate">{sub.name}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Services Management */}
            <Link
              href="/admin/services"
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-[2px] text-xs font-heading font-semibold transition-all",
                pathname.startsWith("/admin/services")
                  ? "bg-brand-soft text-brand border-l-2 border-brand font-bold"
                  : "text-ink-muted hover:bg-panel-2 hover:text-ink"
              )}
            >
              <Layers
                className={cn(
                  "h-4 w-4 shrink-0",
                  pathname.startsWith("/admin/services")
                    ? "text-brand"
                    : "text-ink-subtle"
                )}
              />
              <span>Services Management</span>
            </Link>

            {/* Company Management */}
            <Link
              href="/admin/company"
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-[2px] text-xs font-heading font-semibold transition-all",
                pathname.startsWith("/admin/company")
                  ? "bg-brand-soft text-brand border-l-2 border-brand font-bold"
                  : "text-ink-muted hover:bg-panel-2 hover:text-ink"
              )}
            >
              <Building2
                className={cn(
                  "h-4 w-4 shrink-0",
                  pathname.startsWith("/admin/company")
                    ? "text-brand"
                    : "text-ink-subtle"
                )}
              />
              <span>Company Management</span>
            </Link>
          </div>
        </div>
      </nav>

      {/* Bottom Administrator Profile Card */}
      {user && (
        <div className="p-4 border-t border-line bg-panel-2">
          <div className="flex items-start gap-3">
            <div className="h-8 w-8 rounded-[2px] bg-line flex items-center justify-center shrink-0 border border-line-strong">
              <User className="h-4 w-4 text-brand" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-heading font-bold text-ink truncate">
                {user.first_name} {user.last_name}
              </p>
              <p className="text-[11px] font-mono text-ink-subtle truncate">
                {user.email}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {user.roles.map((role) => (
                  <span
                    key={role}
                    className="inline-flex items-center px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono font-medium bg-brand-soft text-brand border border-brand/20"
                  >
                    {role}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
