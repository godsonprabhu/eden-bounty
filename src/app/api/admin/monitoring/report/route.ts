import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseProviderLogSummary } from "@/lib/security/supabase-provider-logs";
import { getVercelDeploymentSummary } from "@/lib/security/vercel-deployment-telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "no-store, private",
  "Content-Type": "text/csv; charset=utf-8",
};

function csv(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  text = text.replace(/\r?\n/g, " ");
  if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator access required." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const requested = new URL(request.url).searchParams.get("period") ?? "24h";
  const periods: Record<string, number> = { "24h": 24, "7d": 168, "30d": 720 };
  if (!(requested in periods)) {
    return NextResponse.json({ detail: "Period must be 24h, 7d or 30d." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const hours = periods[requested];
  const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  const admin = createSupabaseAdminClient();

  const [incidentResult, securityResult, auditResult, providerLogs, vercelDeployments] = await Promise.all([
    admin.from("security_monitor_incidents")
      .select("id,title,description,severity,status,source,fingerprint,first_seen_at,last_seen_at,occurrence_count,assigned_to,resolution")
      .gte("last_seen_at", since).order("last_seen_at", { ascending: false }).limit(1000),
    admin.from("security_monitor_events")
      .select("occurred_at,event_type,actor_email,role,metadata")
      .gte("occurred_at", since).order("occurred_at", { ascending: false }).limit(2000),
    admin.from("audit_logs")
      .select("timestamp,actor_email,action,entity_table,new_state")
      .gte("timestamp", since).order("timestamp", { ascending: false }).limit(2000),
    getSupabaseProviderLogSummary(),
    getVercelDeploymentSummary(),
  ]);

  if (incidentResult.error || securityResult.error || auditResult.error) {
    return NextResponse.json({ detail: "Report data is unavailable. Verify monitoring migrations and database access." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const auditRows = auditResult.data ?? [];
  const securityRows = securityResult.data ?? [];
  const investorDocumentDownloadRequests = securityRows.filter((row) =>
    row.event_type === "STORAGE_OBJECT_SIGNED_URL_ISSUED"
    && row.role === "INVESTOR"
    && ["investor_document", "investor_kit_document"].includes(
      row.metadata && typeof row.metadata === "object"
        ? String((row.metadata as Record<string, unknown>).resource ?? "")
        : "",
    ),
  ).length + auditRows.filter((row) =>
    row.action === "INVESTOR_DOCUMENT_DOWNLOAD_REQUESTED" || row.action === "INVESTOR_KIT_DOCUMENT_DOWNLOAD_REQUESTED",
  ).length;
  const databaseActivity = {
    applicationMutationsObserved: auditRows.length,
    createOperations: auditRows.filter((row) => /create|insert|add/i.test(row.action)).length,
    updateOperations: auditRows.filter((row) => /update|change|modify/i.test(row.action)).length,
    deleteOperations: auditRows.filter((row) => /delete|remove|archive/i.test(row.action)).length,
    sensitiveEntityOperations: auditRows.filter((row) =>
      /admin_users|portal_users|investments|investor_dividends|investor_documents|orders|enquiries/i.test(row.entity_table),
    ).length,
    distinctActors: new Set(auditRows.map((row) => row.actor_email).filter(Boolean)).size,
    distinctEntities: new Set(auditRows.map((row) => row.entity_table).filter(Boolean)).size,
  };

  const rows: string[][] = [
    ["EDEN BOUNTY — SECURITY MONITORING REPORT"],
    ["Generated at", new Date().toISOString()],
    ["Reporting period", requested],
    ["From", since],
    ["To", new Date().toISOString()],
    ["Incidents", String(incidentResult.data?.length ?? 0)],
    ["Security events", String(securityResult.data?.length ?? 0)],
    ["Audit events", String(auditRows.length)],
    [],
    ["SUPABASE PROVIDER TELEMETRY (aggregate-only; last 24 hours)"],
    ["Provider log status", providerLogs.status],
    ["Failed Auth requests", String(providerLogs.failedAuthRequests)],
    ["Postgres ERROR/FATAL/PANIC events", String(providerLogs.databaseErrors)],
    ["API Gateway 5xx responses", String(providerLogs.apiGateway5xx)],
    ["Storage API events", String(providerLogs.storageEvents)],
    ["Log source counts", JSON.stringify(providerLogs.sourceCounts)],
    ["Provider telemetry limitation", providerLogs.limitation ?? "Aggregate counts only; no raw log records exported."],
    [],
    ["INVESTOR DOCUMENT ACCESS TELEMETRY (bounded application event sample)"],
    ["Investor document listing accesses", String(securityRows.filter((row) => row.event_type === "INVESTOR_DOCUMENT_LIST_ACCESSED").length)],
    ["Investor document listing failures", String(securityRows.filter((row) => row.event_type === "INVESTOR_DOCUMENT_LIST_FAILED").length)],
    ["Investor document download requests", String(investorDocumentDownloadRequests)],
    ["Download confirmation", "Not available; an authenticated request does not prove the file was received or saved."],
    ["Sample limitation", "Security event export is capped at 2,000 newest rows in the selected period; counts may be truncated."],
    [],
    ["VERCEL PRODUCTION DEPLOYMENT TELEMETRY (last 24 hours)"],
    ["Vercel telemetry status", vercelDeployments.status],
    ["Production deployments", String(vercelDeployments.productionDeployments24h)],
    ["Failed production deployments", String(vercelDeployments.failedDeployments24h)],
    ["Active production deployments", String(vercelDeployments.activeDeployments)],
    ["Latest production deployment state", vercelDeployments.latestProductionState ?? "unknown"],
    ["Latest production deployment created at", vercelDeployments.latestProductionCreatedAt ?? "unknown"],
    ["Vercel telemetry limitation", vercelDeployments.limitation ?? "Deployment metadata only; no build logs or private URLs exported."],
    [],
    ["APPLICATION DATABASE ACTIVITY (audit_logs; not direct SQL query audit)"],
    ["Metric", "Count"],
    ["Application mutations observed", String(databaseActivity.applicationMutationsObserved)],
    ["Create/insert operations", String(databaseActivity.createOperations)],
    ["Update/change operations", String(databaseActivity.updateOperations)],
    ["Delete/archive operations", String(databaseActivity.deleteOperations)],
    ["Sensitive-entity operations", String(databaseActivity.sensitiveEntityOperations)],
    ["Distinct actors", String(databaseActivity.distinctActors)],
    ["Distinct entities", String(databaseActivity.distinctEntities)],
    [],
    ["INCIDENT REGISTER"],
    ["ID", "Title", "Severity", "Status", "Source", "Occurrences", "First seen", "Last seen", "Fingerprint", "Description", "Resolution", "Assigned to"],
    ...(incidentResult.data ?? []).map((item) => [
      String(item.id), item.title, item.severity, item.status, item.source,
      String(item.occurrence_count), item.first_seen_at, item.last_seen_at,
      item.fingerprint, item.description, item.resolution ?? "", item.assigned_to ?? "",
    ]),
    [],
    ["AUTHENTICATION / SECURITY EVENTS"],
    ["Time", "Event", "Account", "Role", "Metadata"],
    ...(securityResult.data ?? []).map((item) => [
      item.occurred_at, item.event_type, item.actor_email ?? "", item.role ?? "",
      JSON.stringify(item.metadata ?? {}),
    ]),
    [],
    ["APPLICATION AUDIT EVENTS"],
    ["Time", "Action", "Account", "Entity", "Context"],
    ...(auditResult.data ?? []).map((item) => [
      item.timestamp, item.action, item.actor_email ?? "", item.entity_table ?? "",
      JSON.stringify(item.new_state ?? {}),
    ]),
  ];
  const body = rows.map((row) => row.map(csv).join(",")).join("\r\n");
  return new NextResponse("\uFEFF" + body, {
    status: 200,
    headers: {
      ...headers,
      "Content-Disposition": `attachment; filename="eden-bounty-security-report-${requested}-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
