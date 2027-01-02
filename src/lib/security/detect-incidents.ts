import type { ProviderLogSummary } from "./supabase-provider-logs";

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
  securityEvents: Array<{ event_type: string; metadata?: unknown }>;
}): IncidentInput[] {
  const detected: IncidentInput[] = [];
  const { provider, securityEvents } = input;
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
