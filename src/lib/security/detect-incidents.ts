import type { ProviderLogSummary } from "./supabase-provider-logs";
import type { VercelDeploymentSummary } from "./vercel-deployment-telemetry";

type IncidentInput = {
  fingerprint: string;
  title: string;
  description: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  source: string;
  metadata: Record<string, unknown>;
};

export function detectSecurityIncidents(input: {
  provider: ProviderLogSummary;
  vercel?: VercelDeploymentSummary;
  securityEvents: Array<{ event_type: string; actor_id?: string | null; role?: string | null; metadata?: unknown }>;
}): IncidentInput[] {
  const detected: IncidentInput[] = [];
  const { provider, vercel, securityEvents } = input;
  const count = (type: string) => securityEvents.filter((event) => event.event_type === type).length;

  if (provider.status === "available" && provider.failedAuthRequests >= 10) {
    detected.push({
      fingerprint: "provider:auth-failure-burst:v1",
      title: "Elevated authentication failures",
      description: `Supabase provider logs recorded ${provider.failedAuthRequests} failed authentication requests in the last 24 hours. Review affected accounts and source patterns in the Supabase dashboard.`,
      severity: provider.failedAuthRequests >= 30 ? "HIGH" : "MEDIUM",
      source: "SUPABASE_AUTH_LOGS",
      metadata: { failed_auth_requests_24h: provider.failedAuthRequests, threshold: 10 },
    });
  }
  if (provider.status === "available" && provider.databaseErrors >= 5) {
    detected.push({
      fingerprint: "provider:database-error-burst:v1",
      title: "Elevated database errors",
      description: `Supabase provider logs recorded ${provider.databaseErrors} PostgreSQL ERROR/FATAL/PANIC events in the last 24 hours. Inspect provider logs for the underlying cause.`,
      severity: provider.databaseErrors >= 20 ? "HIGH" : "MEDIUM",
      source: "SUPABASE_POSTGRES_LOGS",
      metadata: { database_errors_24h: provider.databaseErrors, threshold: 5 },
    });
  }
  if (provider.status === "available" && provider.apiGateway5xx >= 10) {
    detected.push({
      fingerprint: "provider:gateway-5xx-burst:v1",
      title: "Elevated API Gateway server errors",
      description: `Supabase provider logs recorded ${provider.apiGateway5xx} API Gateway 5xx responses in the last 24 hours. Check edge functions, upstream services and database health.`,
      severity: provider.apiGateway5xx >= 50 ? "HIGH" : "MEDIUM",
      source: "SUPABASE_EDGE_LOGS",
      metadata: { gateway_5xx_24h: provider.apiGateway5xx, threshold: 10 },
    });
  }

  if (vercel?.status === "available" && (vercel.failedDeployments24h >= 2 || vercel.latestProductionState === "ERROR")) {
    detected.push({
      fingerprint: "vercel:production-deployment-failures:v1",
      title: "Vercel production deployment failure",
      description: `Vercel reports ${vercel.failedDeployments24h} failed production deployment(s) in the last 24 hours. Latest production deployment state: ${vercel.latestProductionState ?? "unknown"}. Review the deployment details in Vercel.`,
      severity: vercel.failedDeployments24h >= 5 ? "HIGH" : "MEDIUM",
      source: "VERCEL_DEPLOYMENTS",
      metadata: {
        failed_production_deployments_24h: vercel.failedDeployments24h,
        latest_production_state: vercel.latestProductionState,
        threshold: 2,
      },
    });
  }

  const failedInvestorReads = count("INVESTOR_DOCUMENT_LIST_FAILED")
    + count("INVESTOR_FINANCIAL_DATA_FAILED")
    + count("INVESTOR_CONTENT_ACCESS_FAILED");
  if (failedInvestorReads >= 5) {
    detected.push({
      fingerprint: "application:investor-read-failure-burst:v1",
      title: "Repeated investor data access failures",
      description: `The application recorded ${failedInvestorReads} failed investor data-read operations in the last 24 hours. Review access-control decisions and service health; event totals do not establish malicious intent.`,
      severity: failedInvestorReads >= 20 ? "HIGH" : "MEDIUM",
      source: "APPLICATION_SECURITY_EVENTS",
      metadata: { failed_investor_reads_24h: failedInvestorReads, threshold: 5 },
    });
  }

  // Detect unusually high investor sensitive-data read volume per account.
  // The monitor supplies at most 100 recent security events, so this is a bounded
  // signal, not a complete export/download audit or proof of exfiltration.
  const investorReadTypes = new Set([
    "INVESTOR_DOCUMENT_LIST_ACCESSED",
    "INVESTOR_FINANCIAL_DATA_ACCESSED",
    "INVESTOR_CONTENT_ACCESSED",
  ]);
  const readsByActor = new Map<string, number>();
  for (const event of securityEvents) {
    if (!investorReadTypes.has(event.event_type) || !event.actor_id) continue;
    readsByActor.set(event.actor_id, (readsByActor.get(event.actor_id) ?? 0) + 1);
  }
  const highestInvestorReadCount = Math.max(0, ...readsByActor.values());
  if (highestInvestorReadCount >= 60) {
    detected.push({
      fingerprint: "application:investor-sensitive-read-volume:v1",
      title: "Unusually high investor data-read volume",
      description: "One investor account generated an unusually high number of sensitive-data read events in the bounded monitoring sample. Validate the account activity and business context; this signal does not prove data exfiltration.",
      severity: highestInvestorReadCount >= 150 ? "HIGH" : "MEDIUM",
      source: "APPLICATION_SECURITY_EVENTS",
      metadata: {
        highest_actor_read_count: highestInvestorReadCount,
        threshold: 60,
        actors_over_threshold: [...readsByActor.values()].filter((value) => value >= 60).length,
        sample_size: securityEvents.length,
        sample_scope: "caller-bounded rolling 24-hour security-event query",
      },
    });
  }


  // Count private investor document URL issuances per investor. This is a
  // request-volume signal only: a signed URL may not be fetched or saved.
  const signedUrlsByInvestor = new Map<string, number>();
  for (const event of securityEvents) {
    if (event.role !== "INVESTOR" || !event.actor_id) continue;
    const metadata = event.metadata && typeof event.metadata === "object"
      ? event.metadata as Record<string, unknown>
      : {};
    const signedUrlIssued = event.event_type === "STORAGE_OBJECT_SIGNED_URL_ISSUED"
      && (metadata.resource === "investor_document"
        || metadata.resource === "investor_kit_document"
        || metadata.resource === "investor_dividend_document"
        || metadata.resource === "investor_content_document");
    const legacyStreamRequested = event.event_type === "INVESTOR_DOCUMENT_DOWNLOAD_REQUESTED"
      || event.event_type === "INVESTOR_KIT_DOCUMENT_DOWNLOAD_REQUESTED";
    if (!signedUrlIssued && !legacyStreamRequested) continue;
    signedUrlsByInvestor.set(event.actor_id, (signedUrlsByInvestor.get(event.actor_id) ?? 0) + 1);
  }
  const highestInvestorSignedUrlCount = Math.max(0, ...signedUrlsByInvestor.values());
  if (highestInvestorSignedUrlCount >= 30) {
    detected.push({
      fingerprint: "application:investor-document-download-request-volume:v1",
      title: "Unusually high investor document download requests",
      description: "One investor account generated an unusually high number of private document download requests in the bounded monitoring sample. Review account activity and business context; a request does not prove file delivery or data exfiltration.",
      severity: highestInvestorSignedUrlCount >= 75 ? "HIGH" : "MEDIUM",
      source: "APPLICATION_SECURITY_EVENTS",
      metadata: {
        highest_actor_download_request_count: highestInvestorSignedUrlCount,
        threshold: 30,
        actors_over_threshold: [...signedUrlsByInvestor.values()].filter((value) => value >= 30).length,
        sample_size: securityEvents.length,
        sample_scope: "caller-bounded rolling 24-hour security-event query",
        signal: "download_request_or_signed_url_issuance_only",
      },
    });
  }

  const deniedSignIns = count("SIGN_IN_DENIED") + count("SIGN_IN_FAILED");
  if (deniedSignIns >= 15) {
    detected.push({
      fingerprint: "application:sign-in-failure-burst:v1",
      title: "Repeated sign-in failures",
      description: `The application recorded ${deniedSignIns} failed or denied sign-in events in the last 24 hours. Review authentication telemetry and rate-limit signals.`,
      severity: deniedSignIns >= 40 ? "HIGH" : "MEDIUM",
      source: "APPLICATION_SECURITY_EVENTS",
      metadata: { failed_or_denied_signins_24h: deniedSignIns, threshold: 15 },
    });
  }
  return detected;
}
