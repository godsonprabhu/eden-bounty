"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  ArrowUpRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  Edit3,
  FileSpreadsheet,
  FileText,
  Globe,
  Info,
  Loader2,
  Mail,
  Phone,
  PieChart as PieChartIcon,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Wallet,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { businessDivisions } from "@/data/divisions";
import type { InvestorSectionId } from "@/data/investorData";
import type {
  DivisionAllocationDetail,
  InvestorExpectation,
  InvestorOverview,
  InvestorPerformancePoint,
} from "@/types/portal";
import { fmtDate, fmtMoney, humanize } from "@/components/portal/ui";
import {
  InvestorSectionEmpty,
  InvestorSectionError,
  InvestorSectionLoading,
} from "./InvestorSectionState";

type ReportingCurrency = "MYR" | "INR";
type DateRangeKey = "1M" | "3M" | "6M" | "1Y" | "ALL";

const RANGE_OPTIONS: Array<{ key: DateRangeKey; label: string }> = [
  { key: "1M", label: "1 Month" },
  { key: "3M", label: "3 Months" },
  { key: "6M", label: "6 Months" },
  { key: "1Y", label: "1 Year" },
  { key: "ALL", label: "All Time" },
];

const CHART_COLORS = [
  "#C5A880", // Sovereign Gold
  "#0284C7", // Azure Blue
  "#10B981", // Emerald
  "#D97706", // Earth Amber
  "#00E5FF", // Electric Cyan
  "#64748B", // Industrial Steel
  "#EA580C", // High-Visc Amber
  "#0D9488", // Camphor Teal
];

function num(v: string | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/* -------------------------------------------------------------------------- */
/* Interactive SVG Donut Chart for "Where Your Investment Goes"               */
/* -------------------------------------------------------------------------- */
function AllocationDonutChart({
  items,
  currency,
}: {
  items: DivisionAllocationDetail[];
  currency: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = items.reduce((acc, item) => acc + num(item.converted_amount), 0);
  const radius = 72;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    const lengths = items.map((item) => {
      const value = num(item.converted_amount);
      const fraction = total > 0 ? value / total : 0;
      return fraction * circumference;
    });
    return items.map((item, idx) => {
      const offset = -lengths.slice(0, idx).reduce((a, b) => a + b, 0);
      return {
        item,
        color: CHART_COLORS[idx % CHART_COLORS.length],
        length: lengths[idx],
        offset,
      };
    });
  }, [items, total, circumference]);

  const active = hoveredIdx !== null ? segments[hoveredIdx] : null;

  return (
    <div className="flex flex-col items-center gap-6 lg:flex-row lg:items-start">
      <div className="relative flex h-52 w-52 shrink-0 items-center justify-center">
        <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" role="img" aria-label="Capital allocation donut chart">
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="22"
            className="text-line/40"
          />
          {segments.map((seg, idx) => (
            <circle
              key={seg.item.division.id}
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={hoveredIdx === idx ? 26 : 22}
              strokeDasharray={`${Math.max(seg.length - 1.5, 0)} ${circumference}`}
              strokeDashoffset={seg.offset}
              className="cursor-pointer transition-all duration-200"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <span className="font-mono text-[0.6rem] uppercase tracking-wider text-ink-subtle">
            {active ? active.item.division.code : "Total Allocated"}
          </span>
          <span className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
            {active
              ? `${active.item.share_percent}%`
              : fmtMoney(total.toFixed(2), currency)}
          </span>
          {active && (
            <span className="mt-0.5 truncate max-w-[110px] text-[0.65rem] text-ink-muted">
              {active.item.division.name}
            </span>
          )}
        </div>
      </div>

      <div className="w-full flex-1 space-y-2.5">
        {segments.map((seg, idx) => (
          <div
            key={seg.item.division.id}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
            className={`rounded-md border p-3 transition ${
              hoveredIdx === idx
                ? "border-brand bg-brand/5"
                : "border-line bg-panel hover:border-line-strong"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="h-3 w-3 shrink-0 rounded-sm"
                  style={{ backgroundColor: seg.color }}
                  aria-hidden="true"
                />
                <span className="truncate text-xs font-semibold text-ink">
                  {seg.item.division.name}
                </span>
                <span className="rounded border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[0.6rem] text-ink-subtle">
                  {seg.item.share_percent}%
                </span>
              </div>
              <div className="text-right">
                <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                  {fmtMoney(seg.item.converted_amount, seg.item.reporting_currency)}
                </span>
                {seg.item.original_currency !== seg.item.reporting_currency &&
                  seg.item.original_currency !== "MULTI" && (
                    <span className="ml-1.5 font-mono text-[0.62rem] text-ink-subtle tabular-nums">
                      ({fmtMoney(seg.item.original_amount, seg.item.original_currency)})
                    </span>
                  )}
              </div>
            </div>
            {seg.item.description && (
              <p className="mt-1.5 text-[0.72rem] leading-relaxed text-ink-muted">
                {seg.item.description}
              </p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[0.62rem] text-ink-subtle">
              <span>
                {seg.item.investments} {seg.item.investments === 1 ? "record" : "records"}
              </span>
              {seg.item.last_updated_at && (
                <span>Updated {fmtDate(seg.item.last_updated_at)}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Interactive SVG Time-Series & Comparison Charts                            */
/* -------------------------------------------------------------------------- */
function SeriesChart({
  title,
  subtitle,
  points,
  currency,
  primaryKey,
  primaryLabel,
  primaryColor,
  secondaryKey,
  secondaryLabel,
  secondaryColor,
  mode = "line",
}: {
  title: string;
  subtitle: string;
  points: InvestorPerformancePoint[];
  currency: string;
  primaryKey: keyof InvestorPerformancePoint;
  primaryLabel: string;
  primaryColor: string;
  secondaryKey?: keyof InvestorPerformancePoint;
  secondaryLabel?: string;
  secondaryColor?: string;
  mode?: "line" | "bar";
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-panel p-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">{title}</h3>
        <p className="mt-0.5 text-[0.7rem] text-ink-subtle">{subtitle}</p>
        <div className="mt-6 flex h-40 items-center justify-center rounded border border-dashed border-line text-xs text-ink-subtle">
          No dated records in selected range
        </div>
      </div>
    );
  }

  const W = 420;
  const H = 170;
  const PAD_L = 10;
  const PAD_R = 10;
  const PAD_T = 14;
  const PAD_B = 24;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const vals1 = points.map((p) => num(p[primaryKey] as string));
  const vals2 = secondaryKey ? points.map((p) => num(p[secondaryKey] as string)) : [];
  const maxVal = Math.max(...vals1, ...vals2, 1);

  const xFor = (i: number) =>
    points.length === 1 ? PAD_L + plotW / 2 : PAD_L + (i / (points.length - 1)) * plotW;
  const yFor = (v: number) => PAD_T + plotH - (v / maxVal) * plotH;

  const pathFor = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(" ");

  const activePoint = hoverIndex !== null ? points[hoverIndex] : points[points.length - 1];

  return (
    <div className="rounded-lg border border-line bg-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">{title}</h3>
          <p className="mt-0.5 text-[0.7rem] text-ink-subtle">{subtitle}</p>
        </div>
        <div className="text-right font-mono text-[0.68rem]">
          <span className="block text-ink-subtle">{activePoint.label}</span>
          <span className="font-semibold text-ink tabular-nums">
            {fmtMoney(String(activePoint[primaryKey]), currency)}
          </span>
        </div>
      </div>

      <div className="mt-3">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full overflow-visible" role="img" aria-label={title}>
          {[0, 0.5, 1].map((frac) => {
            const y = PAD_T + plotH * (1 - frac);
            return (
              <line
                key={frac}
                x1={PAD_L}
                x2={W - PAD_R}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeDasharray="3 3"
                className="text-line/60"
              />
            );
          })}

          {mode === "bar" ? (
            points.map((p, i) => {
              const v = vals1[i];
              const barW = Math.max(8, Math.min(28, plotW / Math.max(points.length, 1) - 6));
              const x = xFor(i) - barW / 2;
              const y = yFor(v);
              const h = Math.max(2, PAD_T + plotH - y);
              return (
                <rect
                  key={p.date}
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  rx="2"
                  fill={primaryColor}
                  opacity={hoverIndex === null || hoverIndex === i ? 0.9 : 0.45}
                  className="cursor-pointer transition-opacity"
                  onMouseEnter={() => setHoverIndex(i)}
                  onMouseLeave={() => setHoverIndex(null)}
                />
              );
            })
          ) : (
            <>
              <path
                d={pathFor(vals1)}
                fill="none"
                stroke={primaryColor}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {secondaryKey && (
                <path
                  d={pathFor(vals2)}
                  fill="none"
                  stroke={secondaryColor}
                  strokeWidth="2"
                  strokeDasharray="5 3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {points.map((p, i) => (
                <g
                  key={p.date}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIndex(i)}
                  onMouseLeave={() => setHoverIndex(null)}
                >
                  <circle cx={xFor(i)} cy={yFor(vals1[i])} r={hoverIndex === i ? 5 : 3.2} fill={primaryColor} />
                  {secondaryKey && (
                    <circle cx={xFor(i)} cy={yFor(vals2[i])} r={hoverIndex === i ? 4.5 : 2.8} fill={secondaryColor} />
                  )}
                </g>
              ))}
            </>
          )}

          {/* X-axis start & end labels */}
          <text x={PAD_L} y={H - 4} fontSize="9" fill="currentColor" className="fill-ink-subtle font-mono">
            {points[0].label}
          </text>
          {points.length > 1 && (
            <text
              x={W - PAD_R}
              y={H - 4}
              textAnchor="end"
              fontSize="9"
              fill="currentColor"
              className="fill-ink-subtle font-mono"
            >
              {points[points.length - 1].label}
            </text>
          )}
        </svg>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-4 border-t border-line pt-2.5 text-[0.68rem] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: primaryColor }} />
          {primaryLabel}: <strong className="font-mono text-ink">{fmtMoney(String(activePoint[primaryKey]), currency)}</strong>
        </span>
        {secondaryKey && secondaryLabel && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: secondaryColor }} />
            {secondaryLabel}:{" "}
            <strong className="font-mono text-ink">{fmtMoney(String(activePoint[secondaryKey]), currency)}</strong>
          </span>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main Investor Overview Dashboard                                           */
/* -------------------------------------------------------------------------- */
export function InvestorOverviewView({
  onNavigateSection,
}: {
  onNavigateSection: (section: InvestorSectionId) => void;
}) {
  const [currency, setCurrency] = useState<ReportingCurrency>("MYR");
  const [rangeKey, setRangeKey] = useState<DateRangeKey>("ALL");
  const [overview, setOverview] = useState<InvestorOverview | null>(null);
  const [expectations, setExpectations] = useState<InvestorExpectation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Expectations form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submittingExp, setSubmittingExp] = useState(false);
  const [expError, setExpError] = useState<string | null>(null);
  const [expSuccess, setExpSuccess] = useState<string | null>(null);

  const [expectedRoi, setExpectedRoi] = useState("");
  const [distFreq, setDistFreq] = useState("");
  const [duration, setDuration] = useState("");
  const [selectedDivisions, setSelectedDivisions] = useState<string[]>([]);
  const [companyGrowth, setCompanyGrowth] = useState("");
  const [improvements, setImprovements] = useState("");
  const [riskTolerance, setRiskTolerance] = useState("");
  const [horizon, setHorizon] = useState("");
  const [futureIntentions, setFutureIntentions] = useState("");
  const [suggestions, setSuggestions] = useState("");
  const [additionalComments, setAdditionalComments] = useState("");
  const [mgmtExpectations, setMgmtExpectations] = useState("");

  const [refreshTick, setRefreshTick] = useState(0);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setRefreshTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    // The overview and expectations endpoints are independent resources.
    // Do not let an expectations failure prevent the financial dashboard from
    // rendering after its own request has succeeded.
    api<InvestorOverview>(`/investor/dashboard?currency=${currency}&range=${rangeKey}`)
      .then((ov) => {
        if (!active) return;
        setOverview(ov);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.detail : "Failed to load investor overview.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    api<InvestorExpectation[]>("/investor/expectations")
      .then((exps) => {
        if (active) setExpectations(exps);
      })
      .catch(() => {
        // Expectations are supplementary; the overview remains usable when
        // this separate endpoint is temporarily unavailable.
        if (active) setExpectations([]);
      });
    return () => {
      active = false;
    };
  }, [currency, rangeKey, refreshTick]);

  const resetExpForm = () => {
    setEditingId(null);
    setExpectedRoi("");
    setDistFreq("");
    setDuration("");
    setSelectedDivisions([]);
    setCompanyGrowth("");
    setImprovements("");
    setRiskTolerance("");
    setHorizon("");
    setFutureIntentions("");
    setSuggestions("");
    setAdditionalComments("");
    setMgmtExpectations("");
    setExpError(null);
  };

  const openEditExpectation = (exp: InvestorExpectation) => {
    setEditingId(exp.id);
    setExpectedRoi(exp.expected_annual_roi ?? "");
    setDistFreq(exp.preferred_distribution_frequency ?? "");
    setDuration(exp.expected_investment_duration ?? "");
    setSelectedDivisions(exp.preferred_divisions ?? []);
    setCompanyGrowth(exp.expected_company_growth ?? "");
    setImprovements(exp.areas_requiring_improvement ?? "");
    setRiskTolerance(exp.risk_tolerance ?? "");
    setHorizon(exp.investment_horizon ?? "");
    setFutureIntentions(exp.future_investment_intentions ?? "");
    setSuggestions(exp.suggestions ?? "");
    setAdditionalComments(exp.additional_comments ?? "");
    setMgmtExpectations(exp.management_expectations ?? "");
    setExpError(null);
    setExpSuccess(null);
    setFormOpen(true);
  };

  const toggleDivision = (title: string) => {
    setSelectedDivisions((prev) =>
      prev.includes(title) ? prev.filter((d) => d !== title) : [...prev, title]
    );
  };

  const submitExpectation = async (e: FormEvent) => {
    e.preventDefault();
    setExpError(null);
    setExpSuccess(null);

    if (expectedRoi.trim() !== "") {
      const n = Number(expectedRoi);
      if (Number.isNaN(n) || n < 0 || n > 200) {
        setExpError("Expected annual ROI must be between 0% and 200%.");
        return;
      }
    }

    const payload = {
      expected_annual_roi: expectedRoi.trim() !== "" ? expectedRoi.trim() : null,
      preferred_distribution_frequency: distFreq || null,
      expected_investment_duration: duration.trim() || null,
      preferred_divisions: selectedDivisions.length > 0 ? selectedDivisions : null,
      expected_company_growth: companyGrowth.trim() || null,
      areas_requiring_improvement: improvements.trim() || null,
      risk_tolerance: riskTolerance || null,
      investment_horizon: horizon || null,
      future_investment_intentions: futureIntentions.trim() || null,
      suggestions: suggestions.trim() || null,
      additional_comments: additionalComments.trim() || null,
      management_expectations: mgmtExpectations.trim() || null,
    };

    setSubmittingExp(true);
    try {
      if (editingId) {
        const updated = await api<InvestorExpectation>(`/investor/expectations/${editingId}`, {
          method: "PATCH",
          body: payload,
        });
        setExpectations((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
        setExpSuccess("Your expectations have been updated and resubmitted for review.");
      } else {
        const created = await api<InvestorExpectation>("/investor/expectations", {
          method: "POST",
          body: payload,
        });
        setExpectations((prev) => [created, ...prev]);
        setExpSuccess("Your expectations have been submitted to Eden Bounty Investor Relations.");
      }
      resetExpForm();
      setFormOpen(false);
    } catch (err) {
      setExpError(err instanceof ApiError ? err.detail : "Failed to save expectations.");
    } finally {
      setSubmittingExp(false);
    }
  };

  if (loading && !overview) {
    return <InvestorSectionLoading label="Loading your personalized Investor Overview..." />;
  }

  if (error && !overview) {
    return <InvestorSectionError message={error} onRetry={reload} />;
  }

  if (!overview) {
    return (
      <InvestorSectionEmpty
        title="Overview unavailable"
        description="Unable to retrieve investor overview details."
      />
    );
  }

  const profile = overview.profile;
  const fin = overview.financial_summary;
  const fx = overview.conversion_info;
  const repCur = overview.reporting_currency || currency;
  const allocations = overview.allocation_details || [];
  const series = overview.performance_series || [];
  const activity = overview.recent_activity || [];

  const summaryCards = [
    {
      label: "Total Capital Invested",
      value: fin ? fmtMoney(fin.total_capital_invested, repCur) : "—",
      sub: "Historical contributed principal (excl. cancelled)",
      icon: Wallet,
      tone: "text-brand",
    },
    {
      label: "Active Investment Principal",
      value: fin ? fmtMoney(fin.active_investment_principal, repCur) : "—",
      sub: "Deployed capital (active & outstanding matured)",
      icon: Briefcase,
      tone: "text-ink",
    },
    {
      label: "Current Investment Value",
      value:
        fin && fin.current_investment_value !== null
          ? fmtMoney(fin.current_investment_value, repCur)
          : "Unavailable",
      sub: "Verified valuation data unavailable",
      icon: TrendingUp,
      tone: "text-ink-subtle",
    },
    {
      label: "Profit Received",
      value: fin ? fmtMoney(fin.profit_received, repCur) : "—",
      sub: "Paid / distributed / settled actuals",
      icon: CheckCircle2,
      tone: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Pending Profit",
      value: fin ? fmtMoney(fin.pending_profit, repCur) : "—",
      sub: "Declared / pending / processing",
      icon: Clock,
      tone: "text-amber-600 dark:text-amber-400",
    },
    {
      label: "Total Recognized Profit",
      value: fin ? fmtMoney(fin.total_recognized_profit, repCur) : "—",
      sub: "Profit Received + Approved Pending Profit",
      icon: Coins,
      tone: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Realized ROI",
      value: fin && fin.realized_roi_percent !== null ? `${fin.realized_roi_percent}%` : "Unavailable",
      sub: "Profit Received / Deployed Capital (non-annualized)",
      icon: Award,
      tone: "text-brand",
    },
    {
      label: "Total ROI",
      value: fin && fin.total_roi_percent !== null ? `${fin.total_roi_percent}%` : "Unavailable",
      sub: "Total Recognized Profit / Deployed Capital",
      icon: Award,
      tone: "text-brand",
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header + Currency Switcher */}
      <div className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand" />
            <h1 className="text-xl font-bold uppercase tracking-tight text-ink sm:text-2xl">
              Investor Overview
            </h1>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            Personalized capital summary, division allocation, historical performance, and stakeholder expectations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Reporting currency"
            className="inline-flex rounded border border-line-strong bg-panel p-0.5"
          >
            {(["MYR", "INR"] as ReportingCurrency[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrency(c)}
                className={`cursor-pointer rounded px-3 py-1.5 font-mono text-xs font-semibold transition ${
                  currency === c
                    ? "bg-brand text-brand-ink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-line-strong bg-panel px-3 py-1.5 font-mono text-xs text-ink hover:border-brand hover:text-brand disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* A. Investor Profile */}
      {profile && (
        <section aria-label="Investor profile" className="rounded-lg border border-line-strong bg-panel p-5 sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-brand/40 bg-brand/15 font-mono text-lg font-bold text-brand">
                {profile.full_name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-ink">{profile.full_name}</h2>
                  <span className="rounded border border-brand/30 bg-brand/10 px-2 py-0.5 font-mono text-[0.65rem] font-semibold text-brand">
                    {profile.investor_code}
                  </span>
                  <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[0.65rem] font-semibold text-emerald-600 dark:text-emerald-400">
                    {profile.investment_status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  {profile.investor_category}
                  {profile.company_name ? ` · ${profile.company_name}` : ""}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-subtle">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-brand" />
                    {profile.email}
                  </span>
                  {profile.contact_number && (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-brand" />
                      {profile.contact_number}
                    </span>
                  )}
                  {profile.country && (
                    <span className="inline-flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-brand" />
                      {profile.country}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:flex sm:items-center sm:gap-6 lg:border-t-0 lg:pt-0">
              <div>
                <p className="font-mono text-[0.62rem] uppercase tracking-wider text-ink-subtle">
                  Joined Date
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-ink">
                  {fmtDate(profile.joined_at)}
                </p>
              </div>
              <div>
                <p className="font-mono text-[0.62rem] uppercase tracking-wider text-ink-subtle">
                  Holdings Count
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-ink">
                  {overview.investments_count} {overview.investments_count === 1 ? "record" : "records"}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* B. Financial Summary Cards + Conversion Info */}
      <section aria-label="Financial summary" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-ink">
            Financial Summary ({repCur})
          </h2>
          {fx && (
            <div className="inline-flex flex-wrap items-center gap-2 rounded border border-line bg-panel px-3 py-1 font-mono text-[0.65rem] text-ink-subtle">
              <Info className="h-3.5 w-3.5 text-brand" />
              <span>
                {(fx.applied_rates && fx.applied_rates.length > 0
                  ? fx.applied_rates.map((r) => `1 ${r.from_currency} = ${r.rate} ${r.to_currency}`).join(" · ")
                  : `1 ${fx.base_currency} = ${fx.rate} ${fx.quote_currency}`)}{" "}
                · Rate Date: {fmtDate(fx.rate_date)} ({fx.rate_source})
              </span>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-lg border border-line-strong bg-paper p-5 shadow-sm transition hover:border-brand/50"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[0.66rem] uppercase tracking-wider text-ink-subtle">
                    {card.label}
                  </span>
                  <Icon className={`h-4 w-4 ${card.tone}`} aria-hidden="true" />
                </div>
                <p className="mt-2 font-mono text-xl font-bold text-ink tabular-nums">
                  {card.value}
                </p>
                <p className="mt-1 text-[0.7rem] text-ink-muted">{card.sub}</p>
              </div>
            );
          })}
        </div>

        {fin && fin.original_breakdown.length > 0 && (
          <div className="rounded border border-line bg-panel px-4 py-3 text-xs text-ink-muted">
            <span className="font-mono text-[0.65rem] uppercase tracking-wider text-ink-subtle">
              Original Transaction Currencies:{" "}
            </span>
            {fin.original_breakdown.map((b, i) => (
              <span key={b.currency} className="font-mono text-ink">
                {i > 0 ? " · " : ""}
                {b.currency}: Principal {fmtMoney(b.total_investment, b.currency)}, Received{" "}
                {fmtMoney(b.profit_received, b.currency)}, Pending {fmtMoney(b.pending_profit, b.currency)}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* C. Business Capital Allocation ("Where Your Investment Goes") */}
      <section aria-label="Where Your Investment Goes" className="rounded-lg border border-line-strong bg-paper p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
          <div className="flex items-center gap-2.5">
            <PieChartIcon className="h-4 w-4 text-brand" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-ink">
                Where Your Investment Goes
              </h2>
              <p className="text-xs text-ink-subtle">
                Verified capital allocation across Eden Bounty business divisions in {repCur}.
              </p>
            </div>
          </div>
        </div>

        {allocations.length === 0 ? (
          <InvestorSectionEmpty
            title="No division allocations recorded"
            description="Your capital allocation breakdown will appear here once investment records are assigned to business divisions."
          />
        ) : (
          <AllocationDonutChart items={allocations} currency={repCur} />
        )}
      </section>

      {/* D. Investment Performance (4 Interactive Graphs + Date Filters) */}
      <section aria-label="Investment performance" className="rounded-lg border border-line-strong bg-paper p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-4 w-4 text-brand" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-ink">
                Investment Performance
              </h2>
              <p className="text-xs text-ink-subtle">
                Historical capital growth, profit earned, and distributions based on recorded dates ({repCur}).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Date range filter">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRangeKey(opt.key)}
                className={`cursor-pointer rounded border px-2.5 py-1 font-mono text-[0.68rem] transition ${
                  rangeKey === opt.key
                    ? "border-brand bg-brand/15 font-semibold text-brand"
                    : "border-line bg-panel text-ink-muted hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <SeriesChart
            title="Investment Growth Over Time"
            subtitle="Cumulative principal recorded across dated investments"
            points={series}
            currency={repCur}
            primaryKey="invested_cumulative"
            primaryLabel="Cumulative Invested"
            primaryColor="#C5A880"
          />
          <SeriesChart
            title="Profit Earned Over Time"
            subtitle="Cumulative realized and declared profit"
            points={series}
            currency={repCur}
            primaryKey="profit_earned_cumulative"
            primaryLabel="Cumulative Profit"
            primaryColor="#10B981"
          />
          <SeriesChart
            title="Profit Distribution History"
            subtitle="Paid profit distributions by recorded payment date"
            points={series}
            currency={repCur}
            primaryKey="profit_distributed_period"
            primaryLabel="Distributed"
            primaryColor="#0284C7"
            mode="bar"
          />
          <SeriesChart
            title="Deployed Capital vs Total Contributed"
            subtitle="Active/matured deployed capital compared with historical capital contributed"
            points={series}
            currency={repCur}
            primaryKey="deployed_capital_cumulative"
            primaryLabel="Deployed Capital"
            primaryColor="#00E5FF"
            secondaryKey="invested_cumulative"
            secondaryLabel="Total Contributed"
            secondaryColor="#C5A880"
          />
        </div>
      </section>

      {/* E. My Expectations */}
      <section aria-label="My Expectations" className="rounded-lg border border-line-strong bg-paper p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <UserCheck className="h-4 w-4 text-brand" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-ink">
                My Expectations
              </h2>
              <p className="text-xs text-ink-subtle">
                Share your non-binding financial goals, preferred business divisions, and feedback for management review.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (formOpen) {
                setFormOpen(false);
                resetExpForm();
              } else {
                resetExpForm();
                setFormOpen(true);
              }
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 self-start rounded bg-brand px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-brand-ink transition hover:bg-brand-hover"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{formOpen ? "Cancel" : "Submit Expectations"}</span>
          </button>
        </div>

        <div className="flex items-start gap-2.5 rounded border border-brand/30 bg-brand/5 p-3 text-xs text-ink-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
          <span>
            <strong>Governance Notice:</strong> Investor expectations represent personal preferences and feedback only. They do not constitute guaranteed returns, fixed yields, or contractual commitments.
          </span>
        </div>

        {expSuccess && (
          <div role="status" className="rounded border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-600 dark:text-emerald-400">
            {expSuccess}
          </div>
        )}

        {formOpen && (
          <form onSubmit={submitExpectation} className="space-y-5 rounded-md border border-line-strong bg-panel p-5">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink">
              {editingId ? "Edit Expectation Submission" : "New Expectation Submission"}
            </h3>

            {expError && (
              <div role="alert" className="rounded border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
                {expError}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Expected Annual ROI (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="200"
                  value={expectedRoi}
                  onChange={(e) => setExpectedRoi(e.target.value)}
                  placeholder="e.g. 12.5"
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Distribution Frequency
                </label>
                <select
                  value={distFreq}
                  onChange={(e) => setDistFreq(e.target.value)}
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                >
                  <option value="">Select frequency</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly</option>
                  <option value="SEMI_ANNUAL">Semi-Annual</option>
                  <option value="ANNUAL">Annual</option>
                  <option value="REINVEST">Reinvest</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Expected Duration
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="e.g. 3–5 Years"
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Risk Tolerance
                </label>
                <select
                  value={riskTolerance}
                  onChange={(e) => setRiskTolerance(e.target.value)}
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                >
                  <option value="">Select risk tolerance</option>
                  <option value="CONSERVATIVE">Conservative</option>
                  <option value="MODERATE">Moderate</option>
                  <option value="GROWTH">Growth</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Investment Horizon
                </label>
                <select
                  value={horizon}
                  onChange={(e) => setHorizon(e.target.value)}
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                >
                  <option value="">Select horizon</option>
                  <option value="SHORT_TERM">Short-Term (&lt; 2 years)</option>
                  <option value="MEDIUM_TERM">Medium-Term (2–5 years)</option>
                  <option value="LONG_TERM">Long-Term (5+ years)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-2 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                Preferred Business Divisions
              </label>
              <div className="flex flex-wrap gap-2">
                {businessDivisions.map((div) => {
                  const selected = selectedDivisions.includes(div.name);
                  return (
                    <button
                      key={div.id}
                      type="button"
                      onClick={() => toggleDivision(div.name)}
                      className={`cursor-pointer rounded border px-2.5 py-1 text-xs transition ${
                        selected
                          ? "border-brand bg-brand/15 font-semibold text-brand"
                          : "border-line bg-paper text-ink-muted hover:text-ink"
                      }`}
                    >
                      {div.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Expected Company Growth
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={companyGrowth}
                  onChange={(e) => setCompanyGrowth(e.target.value)}
                  placeholder="Share your perspective on expansion and growth priorities..."
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Areas Requiring Improvement
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={improvements}
                  onChange={(e) => setImprovements(e.target.value)}
                  placeholder="Operational, reporting, or communication areas to improve..."
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Future Investment Intentions
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={futureIntentions}
                  onChange={(e) => setFutureIntentions(e.target.value)}
                  placeholder="Additional capital commitments or sectors of interest..."
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Expectations from Management
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={mgmtExpectations}
                  onChange={(e) => setMgmtExpectations(e.target.value)}
                  placeholder="Reporting cadence, governance, or strategic updates..."
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Suggestions
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={suggestions}
                  onChange={(e) => setSuggestions(e.target.value)}
                  placeholder="Constructive suggestions..."
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
                  Additional Comments
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={additionalComments}
                  onChange={(e) => setAdditionalComments(e.target.value)}
                  placeholder="Any other notes..."
                  className="w-full rounded border border-line-strong bg-paper px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="submit"
                disabled={submittingExp}
                className="inline-flex cursor-pointer items-center gap-2 rounded bg-brand px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-brand-ink hover:bg-brand-hover disabled:opacity-50"
              >
                {submittingExp && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{editingId ? "Save Changes" : "Submit Expectations"}</span>
              </button>
            </div>
          </form>
        )}

        {expectations.length === 0 ? (
          <InvestorSectionEmpty
            title="No expectations submitted yet"
            description="Submit your financial goals, division preferences, and management feedback using the button above."
          />
        ) : (
          <div className="space-y-4">
            {expectations.map((exp) => (
              <div key={exp.id} className="rounded-md border border-line bg-panel p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-ink">
                      Submitted {fmtDate(exp.created_at)}
                    </span>
                    <span className="rounded border border-brand/30 bg-brand/10 px-2 py-0.5 font-mono text-[0.62rem] font-semibold text-brand">
                      {humanize(exp.review_status)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditExpectation(exp)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-line-strong bg-paper px-2.5 py-1 font-mono text-[0.65rem] text-ink hover:border-brand hover:text-brand"
                  >
                    <Edit3 className="h-3 w-3" />
                    <span>Edit</span>
                  </button>
                </div>

                <div className="grid gap-3 text-xs sm:grid-cols-3 lg:grid-cols-5">
                  {exp.expected_annual_roi && (
                    <div>
                      <span className="block font-mono text-[0.6rem] uppercase text-ink-subtle">Expected ROI</span>
                      <span className="font-mono font-semibold text-ink">{exp.expected_annual_roi}% p.a.</span>
                    </div>
                  )}
                  {exp.preferred_distribution_frequency && (
                    <div>
                      <span className="block font-mono text-[0.6rem] uppercase text-ink-subtle">Distribution</span>
                      <span className="font-semibold text-ink">{humanize(exp.preferred_distribution_frequency)}</span>
                    </div>
                  )}
                  {exp.expected_investment_duration && (
                    <div>
                      <span className="block font-mono text-[0.6rem] uppercase text-ink-subtle">Duration</span>
                      <span className="font-semibold text-ink">{exp.expected_investment_duration}</span>
                    </div>
                  )}
                  {exp.risk_tolerance && (
                    <div>
                      <span className="block font-mono text-[0.6rem] uppercase text-ink-subtle">Risk Tolerance</span>
                      <span className="font-semibold text-ink">{humanize(exp.risk_tolerance)}</span>
                    </div>
                  )}
                  {exp.investment_horizon && (
                    <div>
                      <span className="block font-mono text-[0.6rem] uppercase text-ink-subtle">Horizon</span>
                      <span className="font-semibold text-ink">{humanize(exp.investment_horizon)}</span>
                    </div>
                  )}
                </div>

                {exp.preferred_divisions && exp.preferred_divisions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {exp.preferred_divisions.map((div) => (
                      <span key={div} className="rounded border border-line bg-paper px-2 py-0.5 text-[0.68rem] text-ink-muted">
                        {div}
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid gap-2 text-xs text-ink-muted sm:grid-cols-2">
                  {exp.expected_company_growth && (
                    <p><strong className="text-ink">Company Growth:</strong> {exp.expected_company_growth}</p>
                  )}
                  {exp.areas_requiring_improvement && (
                    <p><strong className="text-ink">Improvements:</strong> {exp.areas_requiring_improvement}</p>
                  )}
                  {exp.future_investment_intentions && (
                    <p><strong className="text-ink">Future Intentions:</strong> {exp.future_investment_intentions}</p>
                  )}
                  {exp.management_expectations && (
                    <p><strong className="text-ink">Management Expectations:</strong> {exp.management_expectations}</p>
                  )}
                  {exp.suggestions && (
                    <p><strong className="text-ink">Suggestions:</strong> {exp.suggestions}</p>
                  )}
                  {exp.additional_comments && (
                    <p><strong className="text-ink">Comments:</strong> {exp.additional_comments}</p>
                  )}
                </div>

                {exp.management_response && (
                  <div className="rounded border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2 font-mono text-[0.64rem] uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      <span>Management Response</span>
                      {exp.reviewed_at && <span>{fmtDate(exp.reviewed_at)}</span>}
                    </div>
                    <p className="mt-1 text-ink">{exp.management_response}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* F & G. Recent Activity + Important Documents & Announcements */}
      <div className="grid gap-6 lg:grid-cols-5">
        {/* F. Recent Activity */}
        <section aria-label="Recent Activity" className="rounded-lg border border-line-strong bg-paper p-5 sm:p-6 lg:col-span-3">
          <div className="mb-4 flex items-center gap-2 border-b border-line pb-3">
            <Activity className="h-4 w-4 text-brand" aria-hidden="true" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-ink">
              Recent Activity
            </h2>
          </div>

          {activity.length === 0 ? (
            <InvestorSectionEmpty
              title="No recent activity"
              description="Investments, profit distributions, issued documents, and announcements will appear here."
            />
          ) : (
            <ul className="divide-y divide-line">
              {activity.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-ink">{item.title}</span>
                      <span className="rounded border border-line bg-panel px-1.5 py-0.5 font-mono text-[0.6rem] text-ink-subtle">
                        {humanize(item.status)}
                      </span>
                    </div>
                    {item.description && (
                      <p className="mt-0.5 text-[0.72rem] text-ink-muted line-clamp-2">
                        {item.description}
                      </p>
                    )}
                    <p className="mt-1 font-mono text-[0.62rem] text-ink-subtle">
                      {fmtDate(item.occurred_at)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    {item.amount && item.currency && (
                      <span className="block font-mono text-xs font-semibold text-ink tabular-nums">
                        {fmtMoney(item.amount, item.currency)}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigateSection(item.section as InvestorSectionId)}
                      className="mt-1 inline-flex cursor-pointer items-center gap-1 font-mono text-[0.62rem] text-brand hover:underline"
                    >
                      <span>View</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* G. Important Documents & Announcements */}
        <section aria-label="Important Documents and Announcements" className="rounded-lg border border-line-strong bg-paper p-5 sm:p-6 lg:col-span-2">
          <div className="mb-4 flex items-center gap-2 border-b border-line pb-3">
            <Building2 className="h-4 w-4 text-brand" aria-hidden="true" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-ink">
              Documents &amp; Announcements
            </h2>
          </div>

          <div className="space-y-2.5">
            {[
              {
                title: "Investment Agreements & Kit",
                desc: `${overview.kit_documents_count ?? 0} assigned kit items`,
                section: "kit" as InvestorSectionId,
                icon: Briefcase,
              },
              {
                title: "Financial Statements",
                desc: `${overview.documents_count ?? 0} issued statements & reports`,
                section: "statements" as InvestorSectionId,
                icon: FileSpreadsheet,
              },
              {
                title: "Annual Reports",
                desc: "Corporate annual report archive",
                section: "reports" as InvestorSectionId,
                icon: BookOpen,
              },
              {
                title: "Payment Statements & Dividends",
                desc: `${overview.dividends_count ?? 0} distribution records`,
                section: "dividends" as InvestorSectionId,
                icon: FileText,
              },
              {
                title: "Recent Announcements",
                desc: `${overview.announcements_count ?? 0} corporate disclosures`,
                section: "announcements" as InvestorSectionId,
                icon: Bell,
              },
              {
                title: "IR Calendar & Meetings",
                desc: "Scheduled briefings and AGM notices",
                section: "calendar" as InvestorSectionId,
                icon: Calendar,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.title}
                  type="button"
                  onClick={() => onNavigateSection(card.section)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-md border border-line bg-panel p-3 text-left transition hover:border-brand hover:bg-panel-2"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink">{card.title}</p>
                      <p className="truncate text-[0.68rem] text-ink-subtle">{card.desc}</p>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-ink-subtle" />
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
