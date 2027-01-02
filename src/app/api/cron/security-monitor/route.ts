import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseProviderLogSummary } from "@/lib/security/supabase-provider-logs";
import { getVercelDeploymentSummary } from "@/lib/security/vercel-deployment-telemetry";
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
  const leaseToken = crypto.randomUUID();
  const { data: leaseAcquired, error: leaseError } = await admin.rpc("claim_security_monitor_lease", {
    p_token: leaseToken,
    p_lease_seconds: 240,
  });
  if (leaseError) {
    return NextResponse.json({ detail: "Security monitor lease could not be acquired." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (leaseAcquired !== true) {
    return NextResponse.json({ status: "skipped", reason: "another_monitor_run_is_active" }, { status: 202, headers: { "Cache-Control": "no-store" } });
  }

  let finalStatus: "SUCCEEDED" | "DEGRADED" | "FAILED" = "FAILED";
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [securityResult, auditDownloadResult, provider, vercel] = await Promise.all([
      admin.from("security_monitor_events")
        .select("event_type,actor_id,role,metadata")
        .gte("occurred_at", since)
        .order("occurred_at", { ascending: false })
        .limit(5000),
      admin.from("audit_logs")
        .select("action,actor_email,new_state")
        .in("action", ["INVESTOR_DOCUMENT_DOWNLOAD_REQUESTED", "INVESTOR_KIT_DOCUMENT_DOWNLOAD_REQUESTED"])
        .gte("timestamp", since)
        .order("timestamp", { ascending: false })
        .limit(5000),
      getSupabaseProviderLogSummary(),
      getVercelDeploymentSummary(),
    ]);
    if (securityResult.error || auditDownloadResult.error) {
      return NextResponse.json({ detail: "Security event query failed." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    const downloadRequestEvents = (auditDownloadResult.data ?? []).map((row) => ({
      event_type: row.action,
      actor_id: row.actor_email,
      role: "INVESTOR",
      metadata: row.new_state,
    }));
    const detected = detectSecurityIncidents({
      provider,
      vercel,
      securityEvents: [...(securityResult.data ?? []), ...downloadRequestEvents],
    });
    let incidentsRecorded = 0;
    let alertsSent = 0;
    let alertFailures = 0;
    for (const incident of detected) {
      const { data: existing, error: lookupError } = await admin
        .from("security_monitor_incidents")
        .select("id,alert_delivery_status")
        .eq("fingerprint", incident.fingerprint)
        .maybeSingle();
      if (lookupError) throw new Error("Incident register lookup failed.");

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
        if (error || !data) throw new Error("Incident creation failed.");
        incidentsRecorded++;
        if (data.alert_delivery_status === "PENDING") {
          const sent = await sendMonitorAlert(incident);
          const { error: updateError } = await admin.from("security_monitor_incidents").update({
            alert_delivery_status: sent ? "SENT" : "FAILED",
            alert_sent_at: sent ? new Date().toISOString() : null,
          }).eq("id", data.id);
          if (updateError || !sent) alertFailures++;
          else alertsSent++;
        }
      } else {
        // Refresh last_seen_at for every repeated fingerprint. The database
        // trigger increments occurrence_count atomically when this changes.
        const { error: recurrenceError } = await admin
          .from("security_monitor_incidents")
          .update({
            last_seen_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);
        if (recurrenceError) throw new Error("Incident recurrence update failed.");

        if ((incident.severity === "HIGH" || incident.severity === "CRITICAL") && existing.alert_delivery_status !== "SENT") {
          const sent = await sendMonitorAlert(incident);
          const { error: updateError } = await admin.from("security_monitor_incidents").update({
            alert_delivery_status: sent ? "SENT" : "FAILED",
            alert_sent_at: sent ? new Date().toISOString() : null,
          }).eq("id", existing.id);
          if (updateError || !sent) alertFailures++;
          else alertsSent++;
        }
      }
    }

    finalStatus = alertFailures || provider.status !== "available" || vercel.status !== "available" ? "DEGRADED" : "SUCCEEDED";
    return NextResponse.json({
      status: finalStatus === "DEGRADED" ? "degraded" : "ok",
      providerTelemetry: provider.status,
      vercelDeploymentTelemetry: vercel.status,
      rulesEvaluated: 8,
      incidentsDetected: detected.length,
      incidentsRecorded,
      alertsSent,
      alertFailures,
      generatedAt: new Date().toISOString(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    finalStatus = "FAILED";
    return NextResponse.json({ detail: "Security monitoring execution failed." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  } finally {
    try {
      const { error } = await admin.rpc("release_security_monitor_lease", {
        p_token: leaseToken,
        p_status: finalStatus,
      });
      if (error) console.error("Security monitor lease release failed.");
    } catch {
      console.error("Security monitor lease release failed.");
    }
  }
}
