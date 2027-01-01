import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import { recordSecurityMonitorEvent } from "@/lib/security/monitor-event";

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if (auth.error) return auth.error;

  const { data, error } = await auth.supabase
    .from("investor_dividends")
    .select("*")
    .eq("investor_id", auth.user.id)
    .eq("is_published", true)
    .order("financial_year", { ascending: false });

  await recordSecurityMonitorEvent({ eventType: error ? "INVESTOR_FINANCIAL_DATA_FAILED" : "INVESTOR_FINANCIAL_DATA_ACCESSED", actorId: auth.user.id, actorEmail: auth.user.email, role: "INVESTOR", resource: "investor_dividends", outcome: error ? "failed" : "success", metadata: { returned_count: error ? 0 : (data ?? []).length } });
  if (error) return NextResponse.json({ detail: "Failed to load dividends." }, { status: 500 });
  return NextResponse.json({ dividends: data ?? [] }, { headers: { "Cache-Control": "no-store, private" } });
}
