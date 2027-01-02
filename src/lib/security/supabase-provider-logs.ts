
const LOG_API = "https://api.supabase.com/v1/projects";

export type ProviderLogSummary = {
  status: "available" | "not_configured" | "unavailable";
  windowHours: number;
  sourceCounts: Record<string, number>;
  failedAuthRequests: number;
  databaseErrors: number;
  apiGateway5xx: number;
  storageEvents: number;
  generatedAt: string;
  limitation?: string;
};

const empty = (status: ProviderLogSummary["status"], limitation?: string): ProviderLogSummary => ({
  status, windowHours: 24, sourceCounts: {}, failedAuthRequests: 0,
  databaseErrors: 0, apiGateway5xx: 0, storageEvents: 0,
  generatedAt: new Date().toISOString(), ...(limitation ? { limitation } : {}),
});

/** Build a bounded aggregate query; never select raw messages or identity fields. */
export function buildProviderLogSql(startSql: string, endSql: string): string {
  return `SELECT source, count() AS total,
    countIf(source = 'auth_logs' AND toInt32OrZero(log_attributes['status']) IN (400,401,403,429)) AS auth_failures,
    countIf(source = 'postgres_logs' AND upper(coalesce(nullIf(log_attributes['parsed.error_severity'], ''), severity_text)) IN ('ERROR','FATAL','PANIC')) AS database_errors,
    countIf(source = 'edge_logs' AND toInt32OrZero(log_attributes['response.status_code']) >= 500) AS gateway_5xx,
    countIf(source = 'edge_logs' AND startsWith(log_attributes['request.path'], '/storage/v1/object')) AS storage_events
    FROM logs WHERE timestamp >= toDateTime64('${startSql}', 3) AND timestamp <= toDateTime64('${endSql}', 3)
    GROUP BY source ORDER BY source LIMIT 50`;
}

/** Aggregate-only provider telemetry; never returns raw log rows or PII. */
export async function getSupabaseProviderLogSummary(): Promise<ProviderLogSummary> {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  const projectRef = process.env.SUPABASE_PROJECT_REF;
  if (!token || !projectRef) return empty("not_configured", "Configure SUPABASE_ACCESS_TOKEN with analytics_logs_read and SUPABASE_PROJECT_REF on the server.");

  const end = new Date();
  const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
  const startSql = start.toISOString().slice(0, 19).replace("T", " ");
  const endSql = end.toISOString().slice(0, 19).replace("T", " ");
  const sql = buildProviderLogSql(startSql, endSql);
  const url = new URL(`${LOG_API}/${encodeURIComponent(projectRef)}/analytics/endpoints/logs`);
  url.searchParams.set("sql", sql);
  url.searchParams.set("iso_timestamp_start", start.toISOString());
  url.searchParams.set("iso_timestamp_end", end.toISOString());
  try {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!response.ok) return empty("unavailable", response.status === 401 || response.status === 403 ? "Management API token cannot read project logs." : `Supabase log API returned HTTP ${response.status}.`);
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || !Array.isArray((payload as { result?: unknown }).result)) return empty("unavailable", "Unexpected Supabase log API response.");
    const rows = (payload as { result: Array<Record<string, unknown>> }).result;
    const sourceCounts: Record<string, number> = {};
    let failedAuthRequests = 0, databaseErrors = 0, apiGateway5xx = 0, storageEvents = 0;
    for (const row of rows) {
      sourceCounts[typeof row.source === "string" ? row.source : "unknown"] = Number(row.total) || 0;
      failedAuthRequests += Number(row.auth_failures) || 0;
      databaseErrors += Number(row.database_errors) || 0;
      apiGateway5xx += Number(row.gateway_5xx) || 0;
      storageEvents += Number(row.storage_events) || 0;
    }
    return { status: "available", windowHours: 24, sourceCounts, failedAuthRequests, databaseErrors, apiGateway5xx, storageEvents, generatedAt: new Date().toISOString() };
  } catch { return empty("unavailable", "Supabase provider log query timed out or could not connect."); }
}