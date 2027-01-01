import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store, private" };

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator access required." }, {
      status: 403,
      headers: noStore,
    });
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
  const { data, error } = await admin
    .from("audit_logs")
    .select("id,timestamp,actor_email,action,entity_table,new_state")
    .gte("timestamp", since)
    .order("timestamp", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json(
      { detail: "Monitoring data is temporarily unavailable." },
      { status: 503, headers: noStore },
    );
  }

  const events = (data ?? []).map((row) => {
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

  const failedSignIns = events.filter((event) => event.action === "SIGN_IN_FAILED").length;
  const successfulSignIns = events.filter((event) =>
    event.action.startsWith("PORTAL_LOGIN_") || event.action === "ADMIN_LOGIN"
  ).length;

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    application,
    databaseAuditAccess: "available",
    windowHours: 24,
    metrics: {
      failedSignIns,
      successfulSignIns,
      eventsObserved: events.length,
    },
    events,
    coverage: {
      applicationHealth: true,
      recordedApplicationAuditEvents: true,
      providerAuthLogs: false,
      infrastructureLogs: false,
      dataExfiltrationDetection: false,
    },
  }, { headers: noStore });
}
