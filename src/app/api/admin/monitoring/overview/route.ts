import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseProviderLogSummary } from "@/lib/security/supabase-provider-logs";
import { getVercelDeploymentSummary } from "@/lib/security/vercel-deployment-telemetry";
import { detectSecurityIncidents } from "@/lib/security/detect-incidents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store, private" };

type MonitoringEvent = {
  id: number;
  timestamp: string;
  actor: string;
  action: string;
  entity: string;
  reason: string | null;
  portal: string | null;
};

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { detail: "Super administrator access required." },
      { status: 403, headers: noStore },
    );
  }

  const healthUrl = new URL("/api/health", request.url);
  let application: { status: string; database?: string; timestamp?: string } = {
    status: "unavailable",
  };

  try {
    const healthResponse = await fetch(healthUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
      headers: { Accept: "application/json" },
    });
    const payload: unknown = await healthResponse.json();
    if (payload && typeof payload === "object") {
      const value = payload as Record<string, unknown>;
      application = {
        status: healthResponse.ok && value.status === "healthy" ? "healthy" : "degraded",
        database: typeof value.database === "string" ? value.database : "unknown",
        timestamp: typeof value.timestamp === "string" ? value.timestamp : undefined,
      };
    } else {
      application.status = "degraded";
    }
  } catch {
    application.status = "unavailable";
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const admin = createSupabaseAdminClient();
  const [auditResult, securityResult, auditDownloadResult, providerLogs, vercelDeployments, runtimeResult] = await Promise.all([
    admin
      .from("audit_logs")
      .select("id,timestamp,actor_email,action,entity_table,new_state")
      .gte("timestamp", since)
      .order("timestamp", { ascending: false })
      .limit(50),
    admin
      .from("security_monitor_events")
      .select("id,occurred_at,actor_id,actor_email,event_type,role,metadata,session_fingerprint")
      .gte("occurred_at", since)
      .order("occurred_at", { ascending: false })
      .limit(100),
    admin.from("audit_logs")
      .select("action,actor_email,new_state")
      .in("action", ["INVESTOR_DOCUMENT_DOWNLOAD_REQUESTED", "INVESTOR_KIT_DOCUMENT_DOWNLOAD_REQUESTED"])
      .gte("timestamp", since)
      .order("timestamp", { ascending: false })
      .limit(5000),
    getSupabaseProviderLogSummary(),
    getVercelDeploymentSummary(),
    admin.from("security_monitor_runtime")
      .select("last_started_at,last_completed_at,last_status,lease_expires_at")
      .eq("lock_name", "scheduled-detection")
      .maybeSingle(),
  ]);

  if (securityResult.error) {
    return NextResponse.json(
      { detail: "Security monitoring data is temporarily unavailable. Apply the monitoring migration first." },
      { status: 503, headers: noStore },
    );
  }
  if (auditResult.error || auditDownloadResult.error) {
    return NextResponse.json(
      { detail: "Monitoring data is temporarily unavailable." },
      { status: 503, headers: noStore },
    );
  }

  const runtimeRow = runtimeResult.error ? null : runtimeResult.data;
  const now = Date.now();
  const lastCompletedMs = runtimeRow?.last_completed_at ? new Date(runtimeRow.last_completed_at).getTime() : null;
  const leaseExpiryMs = runtimeRow?.lease_expires_at ? new Date(runtimeRow.lease_expires_at).getTime() : null;
  const runStatus = runtimeRow?.last_status ?? null;
  let scheduledMonitorStatus = "unavailable";
  if (runtimeRow) {
    if (runStatus === "RUNNING" && leaseExpiryMs !== null && leaseExpiryMs > now) {
      scheduledMonitorStatus = "running";
    } else if (runStatus === "RUNNING" || !lastCompletedMs || now - lastCompletedMs > 30 * 60 * 1000) {
      scheduledMonitorStatus = "stale";
    } else if (runStatus === "FAILED") {
      scheduledMonitorStatus = "failed";
    } else if (runStatus === "DEGRADED") {
      scheduledMonitorStatus = "degraded";
    } else if (runStatus === "SUCCEEDED") {
      scheduledMonitorStatus = "healthy";
    } else {
      scheduledMonitorStatus = "not_started";
    }
  }
  const scheduledMonitor = {
    status: scheduledMonitorStatus,
    lastRunStatus: runStatus,
    lastStartedAt: runtimeRow?.last_started_at ?? null,
    lastCompletedAt: runtimeRow?.last_completed_at ?? null,
    leaseExpiresAt: runtimeRow?.lease_expires_at ?? null,
    staleAfterMinutes: 30,
    limitation: runtimeResult.error ? "Execution history is unavailable until the runtime migration is applied." : undefined,
  };

  const auditEvents: MonitoringEvent[] = (auditResult.data ?? []).map((row) => {
    const state = row.new_state && typeof row.new_state === "object"
      ? row.new_state as Record<string, unknown>
      : {};
    return {
      id: row.id,
      timestamp: row.timestamp,
      actor: row.actor_email ?? "Unknown account",
      action: row.action,
      entity: row.entity_table,
      reason: typeof state.reason === "string" ? state.reason : null,
      portal: typeof state.portal === "string" ? state.portal : null,
    };
  });

  const securityEvents: MonitoringEvent[] = (securityResult.data ?? []).map((row) => {
    const metadata = row.metadata && typeof row.metadata === "object"
      ? row.metadata as Record<string, unknown>
      : {};
    return {
      id: -row.id,
      timestamp: row.occurred_at,
      actor: row.actor_email ?? "Unknown account",
      action: row.event_type,
      entity: "authentication",
      reason: typeof metadata.reason === "string" ? metadata.reason : null,
      portal: row.role ?? null,
    };
  });

  const investorDownloadAuditEvents = (auditDownloadResult.data ?? [])
    .map((row) => ({
      event_type: row.action,
      actor_id: row.actor_email,
      role: "INVESTOR",
      metadata: row.new_state,
    }));
  const detectedIncidents = detectSecurityIncidents({
    provider: providerLogs,
    vercel: vercelDeployments,
    securityEvents: [
      ...(securityResult.data ?? []).map((row) => ({
        event_type: row.event_type,
        actor_id: row.actor_id,
        role: row.role,
        metadata: row.metadata,
      })),
      ...investorDownloadAuditEvents,
    ],
  });

  let incidentDetectionStatus: "available" | "write_failed" = "available";
  if (detectedIncidents.length) {
    const fingerprints = detectedIncidents.map((incident) => incident.fingerprint);
    const { data: existingIncidents, error: existingError } = await admin
      .from("security_monitor_incidents")
      .select("fingerprint,last_seen_at")
      .in("fingerprint", fingerprints);
    if (existingError) {
      incidentDetectionStatus = "write_failed";
    } else {
      const existingByFingerprint = new Map((existingIncidents ?? []).map((row) => [row.fingerprint, row.last_seen_at]));
      const recurrenceWindowMs = 15 * 60 * 1000;
      const nowMs = Date.now();
      const dueIncidents = detectedIncidents.filter((incident) => {
        const lastSeen = existingByFingerprint.get(incident.fingerprint);
        return !lastSeen || nowMs - new Date(lastSeen).getTime() >= recurrenceWindowMs;
      });
      const incidentWrites = await Promise.all(dueIncidents.map((incident) =>
        admin.from("security_monitor_incidents").upsert({
          fingerprint: incident.fingerprint,
          title: incident.title,
          description: incident.description,
          severity: incident.severity,
          source: incident.source,
          metadata: incident.metadata,
          last_seen_at: new Date(nowMs).toISOString(),
        }, { onConflict: "fingerprint", ignoreDuplicates: false }),
      ));
      if (incidentWrites.some((result) => result.error)) incidentDetectionStatus = "write_failed";
    }
  }

  const events = [...securityEvents, ...auditEvents]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 100);

  const auditRows = auditResult.data ?? [];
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
    source: "application_audit_logs",
    coverageNote: "Application-recorded mutations only; direct SQL, provider activity and uninstrumented reads are not covered.",
  };

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    application,
    databaseAuditAccess: "available",
    databaseActivity,
    providerLogs,
    vercelDeployments,
    scheduledMonitor,
    incidentDetection: { status: incidentDetectionStatus, rulesEvaluated: 8, incidentsDetected: detectedIncidents.length },
    windowHours: 24,
    metrics: {
      successfulSignIns: securityEvents.filter((event) => event.action === "SIGN_IN_SUCCEEDED").length,
      failedSignIns: securityEvents.filter((event) => event.action === "SIGN_IN_FAILED").length,
      deniedSignIns: securityEvents.filter((event) => event.action === "SIGN_IN_DENIED").length,
      sessionsCreated: securityEvents.filter((event) => event.action === "SESSION_CREATED").length,
      sessionsLoggedOut: securityEvents.filter((event) => event.action === "SESSION_LOGOUT").length,
      sessionRevocationsRecorded: securityEvents.filter((event) => event.action === "SESSION_REVOKED").length,
      accountAccessBlocks: securityEvents.filter((event) => event.action === "ACCOUNT_ACCESS_BLOCKED").length,
      sessionExpirationsRecorded: securityEvents.filter((event) => event.action === "SESSION_EXPIRED").length,
      sessionRefreshFailures: securityEvents.filter((event) => event.action === "SESSION_REFRESH_FAILED").length,
      privateStorageSignedUrlsIssued: securityEvents.filter((event) => event.action === "STORAGE_OBJECT_SIGNED_URL_ISSUED").length,
      investorDocumentDownloadRequests: (securityResult.data ?? []).filter((row) =>
        row.event_type === "STORAGE_OBJECT_SIGNED_URL_ISSUED" && row.role === "INVESTOR"
        && ["investor_document", "investor_kit_document"].includes(
          row.metadata && typeof row.metadata === "object" ? String((row.metadata as Record<string, unknown>).resource ?? "") : "",
        ),
      ).length + investorDownloadAuditEvents.length,
      privateStorageUploads: securityEvents.filter((event) => event.action === "STORAGE_OBJECT_UPLOADED").length,
      privateStorageDeletions: securityEvents.filter((event) => event.action === "STORAGE_OBJECT_DELETED").length,
      investorDocumentListAccesses: securityEvents.filter((event) => event.action === "INVESTOR_DOCUMENT_LIST_ACCESSED").length,
      investorDocumentListFailures: securityEvents.filter((event) => event.action === "INVESTOR_DOCUMENT_LIST_FAILED").length,
      investorFinancialDataAccesses: securityEvents.filter((event) => event.action === "INVESTOR_FINANCIAL_DATA_ACCESSED").length,
      investorFinancialDataFailures: securityEvents.filter((event) => event.action === "INVESTOR_FINANCIAL_DATA_FAILED").length,
      investorContentAccesses: securityEvents.filter((event) => event.action === "INVESTOR_CONTENT_ACCESSED").length,
      investorContentAccessFailures: securityEvents.filter((event) => event.action === "INVESTOR_CONTENT_ACCESS_FAILED").length,
      eventsObserved: events.length,
    },
    events,
    coverage: {
      applicationHealth: true,
      recordedApplicationAuditEvents: true,
      applicationDatabaseMutations: true,
      directDatabaseQueryAudit: false,
      databaseReadAccessTelemetry: false,
      providerAuthLogs: providerLogs.status === "available",
      providerDatabaseLogs: providerLogs.status === "available",
      providerStorageLogs: providerLogs.status === "available",
      providerApiGatewayLogs: providerLogs.status === "available",
      vercelDeploymentHealth: vercelDeployments.status === "available",
      scheduledMonitorExecutionHistory: !runtimeResult.error,
      applicationAuthEvents: true,
      sessionCreationAndLogoutEvents: true,
      sessionExpiryAndRevocationEvents: false,
      privateAdminStorageOperations: true,
      investorDocumentListAccess: true,
      investorFinancialDataAccess: true,
      investorPublishedContentAccess: true,
      investorFileDownloadConfirmation: false,
      investorPrivateDocumentLinkIssuance: true,
      thresholdBasedIncidentDetection: incidentDetectionStatus === "available",
    },
  }, { headers: noStore });
}
