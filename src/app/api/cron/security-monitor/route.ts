import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseProviderLogSummary } from "@/lib/security/supabase-provider-logs";
import { detectSecurityIncidents } from "@/lib/security/detect-incidents";
import { sendMonitorAlert } from "@/lib/security/send-monitor-alert";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ detail: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const admin = createSupabaseAdminClient();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [securityResult, provider] = await Promise.all([
    admin.from("security_monitor_events")
      .select("event_type,metadata")
      .gte("occurred_at", since)
      .limit(5000),
    getSupabaseProviderLogSummary(),
  ]);
  if (securityResult.error) {
    return NextResponse.json({ detail: "Security event query failed." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const detected = detectSecurityIncidents({ provider, securityEvents: securityResult.data ?? [] });
  let incidentsRecorded = 0;
  let alertsSent = 0;
  let alertFailures = 0;
  for (const incident of detected) {
    const { data: existing, error: lookupError } = await admin
      .from("security_monitor_incidents")
      .select("id,alert_delivery_status")
      .eq("fingerprint", incident.fingerprint)
      .maybeSingle();
    if (lookupError) return NextResponse.json({ detail: "Incident register lookup failed." }, { status: 503, headers: { "Cache-Control": "no-store" } });

    if (!existing) {
      const { data, error } = await admin.from("security_monitor_incidents").insert({
        fingerprint: incident.fingerprint,
        title: incident.title,
        description: incident.description,
        severity: incident.severity,
        source: incident.source,
        metadata: incident.metadata,
        alert_delivery_status: incident.severity === "HIGH" || incident.severity === "CRITICAL" ? "PENDING" : "NOT_REQUIRED",
      }).select("id,alert_delivery_status").single();
      if (error || !data) return NextResponse.json({ detail: "Incident creation failed." }, { status: 503, headers: { "Cache-Control": "no-store" } });
      incidentsRecorded++;
      if (data.alert_delivery_status === "PENDING") existing && (existing.id = data.id, existing.alert_delivery_status = data.alert_delivery_status);
      else if (data.alert_delivery_status === "PENDING") {
        // Newly created incident is eligible for immediate notification.
      }
      const incidentId = data.id;
      if (data.alert_delivery_status === "PENDING") {
        const sent = await sendMonitorAlert(incident);
        const { error: updateError } = await admin.from("security_monitor_incidents").update({
          alert_delivery_status: sent ? "SENT" : "FAILED",
          alert_sent_at: sent ? new Date().toISOString() : null,
        }).eq("id", incidentId);
        if (updateError || !sent) alertFailures++;
        else alertsSent++;
      }
    } else if ((incident.severity === "HIGH" || incident.severity === "CRITICAL") && existing.alert_delivery_status !== "SENT") {
      const sent = await sendMonitorAlert(incident);
      const { error: updateError } = await admin.from("security_monitor_incidents").update({
        alert_delivery_status: sent ? "SENT" : "FAILED",
        alert_sent_at: sent ? new Date().toISOString() : null,
      }).eq("id", existing.id);
      if (updateError || !sent) alertFailures++;
      else alertsSent++;
    }
  }

  return NextResponse.json({
    status: alertFailures ? "degraded" : "ok",
    providerTelemetry: provider.status,
    rulesEvaluated: 5,
    incidentsDetected: detected.length,
    incidentsRecorded,
    alertsSent,
    alertFailures,
    generatedAt: new Date().toISOString(),
  }, { headers: { "Cache-Control": "no-store" } });
}
