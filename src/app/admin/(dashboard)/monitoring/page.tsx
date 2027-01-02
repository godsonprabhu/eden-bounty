"use client";

import { useCallback, useEffect, useState } from "react";
import IncidentManagement from "@/components/admin/monitoring/IncidentManagement";
import { Activity, AlertTriangle, CheckCircle2, CircleHelp, RefreshCw, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";

type MonitoringEvent = {
  id: number;
  timestamp: string;
  actor: string;
  action: string;
  entity: string;
  reason: string | null;
  portal: string | null;
};

type MonitoringData = {
  generatedAt: string;
  application: { status: string; database?: string; timestamp?: string };
  databaseAuditAccess: string;
  providerLogs?: { status: string; failedAuthRequests: number; databaseErrors: number; apiGateway5xx: number };
  vercelDeployments?: {
    status: string;
    productionDeployments24h: number;
    failedDeployments24h: number;
    activeDeployments: number;
    latestProductionState: string | null;
    latestProductionCreatedAt: string | null;
    limitation?: string;
  };
  scheduledMonitor?: {
    status: string;
    lastRunStatus: string | null;
    lastStartedAt: string | null;
    lastCompletedAt: string | null;
    staleAfterMinutes: number;
    limitation?: string;
  };
  windowHours: number;
  metrics: {
    successfulSignIns: number;
    failedSignIns: number;
    deniedSignIns: number;
    privateStorageSignedUrlsIssued: number;
    investorDocumentDownloadRequests: number;
    eventsObserved: number;
  };
  events: MonitoringEvent[];
  coverage: {
    applicationHealth: boolean;
    recordedApplicationAuditEvents: boolean;
    providerAuthLogs: boolean;
    infrastructureLogs: boolean;
    dataExfiltrationDetection: boolean;
  };
};

function StatusIcon({ status }: { status: string }) {
  if (status === "healthy" || status === "available") return <CheckCircle2 className="h-5 w-5 text-emerald-400" />;
  if (status === "degraded" || status === "running") return <AlertTriangle className="h-5 w-5 text-amber-400" />;
  return <XCircle className="h-5 w-5 text-red-400" />;
}

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function MonitoringPage() {
  const [data, setData] = useState<MonitoringData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/monitoring/overview", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error("Your account is not authorized to access security monitoring.");
        }
        throw new Error("Monitoring data could not be loaded.");
      }
      const result = await response.json() as MonitoringData;
      setData(result);
      setLastRefresh(new Date().toISOString());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Monitoring data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => void refresh(), 0);
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const appStatus = data?.application.status ?? "unknown";
  const vercelStatus = data?.vercelDeployments?.status ?? "unknown";
  const schedulerStatus = data?.scheduledMonitor?.status ?? "unknown";

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-[2px] border border-brand/40 bg-brand-soft">
          <ShieldCheck className="h-5 w-5 text-brand" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="eb-display text-[1.9rem] text-ink sm:text-[2.4rem]">Security &amp; System Monitor</h1>
          <p className="mt-1 text-xs text-ink-subtle">
            Website readiness, provider telemetry, deployment health and recorded application security activity.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { setLoading(true); void refresh(); }}
          disabled={loading}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-[2px] border border-line-strong bg-panel-2 px-4 text-xs font-semibold text-ink hover:border-brand disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </header>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-[2px] border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Monitoring summary">
        <article className="rounded-[2px] border border-line eb-glass p-4">
          <div className="flex items-center justify-between text-xs text-ink-subtle">
            Website status <StatusIcon status={appStatus} />
          </div>
          <p className="mt-3 text-xl font-semibold capitalize text-ink">{loading && !data ? "Checking…" : appStatus}</p>
          <p className="mt-1 text-[11px] text-ink-subtle">Live /api/health response</p>
        </article>
        <article className="rounded-[2px] border border-line eb-glass p-4">
          <div className="flex items-center justify-between text-xs text-ink-subtle">
            Database audit access <StatusIcon status={data?.databaseAuditAccess ?? "unknown"} />
          </div>
          <p className="mt-3 text-xl font-semibold capitalize text-ink">{data?.databaseAuditAccess ?? "Unknown"}</p>
          <p className="mt-1 text-[11px] text-ink-subtle">Server-side audit query</p>
        </article>
        <article className="rounded-[2px] border border-line eb-glass p-4">
          <div className="flex items-center justify-between text-xs text-ink-subtle">
            Vercel deployment telemetry <StatusIcon status={vercelStatus} />
          </div>
          <p className="mt-3 text-xl font-semibold capitalize text-ink">{vercelStatus}</p>
          <p className="mt-1 text-[11px] text-ink-subtle">
            {data?.vercelDeployments
              ? `${data.vercelDeployments.failedDeployments24h} failed · ${data.vercelDeployments.productionDeployments24h} production deploys · 24h`
              : "Deployment status not yet checked"}
          </p>
          {data?.vercelDeployments?.limitation && <p className="mt-2 text-[10px] text-amber-300">{data.vercelDeployments.limitation}</p>}
        </article>
        <article className="rounded-[2px] border border-line eb-glass p-4">
          <div className="flex items-center justify-between text-xs text-ink-subtle">
            Scheduled monitor <StatusIcon status={schedulerStatus} />
          </div>
          <p className="mt-3 text-xl font-semibold capitalize text-ink">{schedulerStatus.replaceAll("_", " ")}</p>
          <p className="mt-1 text-[11px] text-ink-subtle">
            {data?.scheduledMonitor?.lastCompletedAt
              ? `Last completed: ${formatTime(data.scheduledMonitor.lastCompletedAt)}`
              : "No completed scheduled run recorded"}
          </p>
          {data?.scheduledMonitor?.limitation && <p className="mt-2 text-[10px] text-amber-300">{data.scheduledMonitor.limitation}</p>}
        </article>
        <article className="rounded-[2px] border border-line eb-glass p-4">
          <div className="flex items-center gap-2 text-xs text-ink-subtle"><ShieldAlert className="h-4 w-4" /> Failed sign-ins</div>
          <p className="mt-3 text-2xl font-semibold text-ink">{data?.metrics.failedSignIns ?? "—"}</p>
          <p className="mt-1 text-[11px] text-ink-subtle">Application-recorded failed sign-ins · 24 hours</p>
        </article>
        <article className="rounded-[2px] border border-line eb-glass p-4">
          <div className="flex items-center gap-2 text-xs text-ink-subtle"><Activity className="h-4 w-4" /> Successful portal sign-ins</div>
          <p className="mt-3 text-2xl font-semibold text-ink">{data?.metrics.successfulSignIns ?? "—"}</p>
          <p className="mt-1 text-[11px] text-ink-subtle">Application-recorded successful sign-ins · 24 hours</p>
        </article>
        <article className="rounded-[2px] border border-line eb-glass p-4">
          <div className="flex items-center justify-between text-xs text-ink-subtle">
            Supabase provider telemetry <StatusIcon status={data?.providerLogs?.status ?? "unknown"} />
          </div>
          <p className="mt-3 text-xl font-semibold capitalize text-ink">{data?.providerLogs?.status ?? "Unknown"}</p>
          <p className="mt-1 text-[11px] text-ink-subtle">
            {data?.providerLogs
              ? `${data.providerLogs.failedAuthRequests} auth failures · ${data.providerLogs.databaseErrors} DB errors · ${data.providerLogs.apiGateway5xx} API 5xx · 24h`
              : "Provider logs not yet checked"}
          </p>
        </article>
        <article className="rounded-[2px] border border-line eb-glass p-4">
          <div className="flex items-center gap-2 text-xs text-ink-subtle"><Activity className="h-4 w-4" /> Private storage links issued</div>
          <p className="mt-3 text-2xl font-semibold text-ink">{data?.metrics.privateStorageSignedUrlsIssued ?? "—"}</p>
          <p className="mt-1 text-[11px] text-ink-subtle">All private storage link issuances · not verified file downloads · 24 hours</p>
          <p className="mt-2 text-xs text-ink-muted">
            Investor document download requests: <span className="font-semibold text-ink">{data?.metrics.investorDocumentDownloadRequests ?? "—"}</span>
          </p>
        </article>
      </section>

      <section className="rounded-[2px] border border-amber-500/40 bg-amber-500/5 p-4">
        <div className="flex items-start gap-3">
          <CircleHelp className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <h2 className="text-sm font-semibold text-ink">Monitoring coverage and limitations</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Website health, application audit events, Supabase provider logs, Vercel production deployment metadata and scheduled execution history are integrated. Investor document and Investor Kit access is restricted to the signed-in investor&apos;s own published records; private download links expire after 60 seconds. Authenticated download requests are recorded, not confirmed client receipt or file saving. Bounded read-volume and investor link-issuance heuristics raise review incidents, but they do not prove exfiltration and do not cover bulk exports. Direct SQL/read auditing (pgAudit) and confirmed client download completion remain unsupported. Provider sources show unavailable until their server-side credentials are configured. Scheduled execution uses GitHub Actions on the default branch.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-[2px] border border-line eb-glass">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">Recent security and audit events</h2>
            <p className="mt-1 text-[11px] text-ink-subtle">Latest recorded events in the previous 24 hours · maximum 100</p>
          </div>
          <span className="font-mono text-[11px] text-ink-subtle">{data?.metrics.eventsObserved ?? 0} events</span>
        </div>
        {!data?.events.length ? (
          <div className="p-8 text-center text-xs text-ink-subtle">
            {loading ? "Loading events…" : "No recorded audit events found in this time window."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left">
              <thead className="bg-panel-2 text-[10px] uppercase tracking-wider text-ink-subtle">
                <tr>
                  <th className="px-4 py-3 font-mono">Time</th>
                  <th className="px-4 py-3 font-mono">Event</th>
                  <th className="px-4 py-3 font-mono">Account</th>
                  <th className="px-4 py-3 font-mono">Context</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.events.map((event) => (
                  <tr key={event.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-muted">{formatTime(event.timestamp)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-[2px] border px-2 py-1 font-mono text-[10px] font-semibold ${event.action === "SIGN_IN_FAILED" ? "border-red-500/40 bg-red-500/10 text-red-300" : "border-line-strong bg-panel-2 text-ink-muted"}`}>
                        {event.action}
                      </span>
                    </td>
                    <td className="max-w-64 break-all px-4 py-3 text-xs text-ink">{event.actor}</td>
                    <td className="px-4 py-3 text-xs text-ink-muted">
                      {event.portal ? `Portal: ${event.portal}` : event.entity}
                      {event.reason ? ` · ${event.reason}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <IncidentManagement />

      <p className="text-[10px] text-ink-subtle">
        Last dashboard refresh: {lastRefresh ? formatTime(lastRefresh) : "Not yet refreshed"}. Refresh interval: 60 seconds while this page remains open.
      </p>
    </div>
  );
}
