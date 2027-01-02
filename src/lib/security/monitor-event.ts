import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function recordSecurityMonitorEvent(input: {
  eventType: string;
  actorId: string;
  actorEmail?: string | null;
  role: "ADMIN" | "INVESTOR" | "CUSTOMER";
  resource: string;
  outcome: "success" | "failed" | "denied";
  metadata?: Record<string, unknown>;
}) {
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("security_monitor_events").insert({
      event_type: input.eventType,
      actor_id: input.actorId,
      actor_email: input.actorEmail ?? null,
      role: input.role,
      metadata: {
        resource: input.resource,
        outcome: input.outcome,
        ...input.metadata,
      },
    });
    if (error) {
      // Never log user data or request payloads; surface only a safe monitoring error.
      console.error("Security monitoring event write failed", { code: error.code ?? "unknown" });
    }
  } catch {
    console.error("Security monitoring event write failed");
  }
}
