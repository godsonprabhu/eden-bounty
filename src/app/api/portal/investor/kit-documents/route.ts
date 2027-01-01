import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if (auth.error) return auth.error;

  const { data, error } = await auth.supabase
    .from("investor_kit_documents")
    .select("*")
    .eq("investor_id", auth.user.id)
    .eq("is_published", true)
    .order("financial_year", { ascending: false });

  const monitor = createSupabaseAdminClient();
  await monitor.from("security_monitor_events").insert({
    event_type: error ? "INVESTOR_DOCUMENT_LIST_FAILED" : "INVESTOR_DOCUMENT_LIST_ACCESSED",
    actor_id: auth.user.id,
    actor_email: auth.user.email ?? null,
    role: "INVESTOR",
    metadata: {
      resource: "investor_kit_documents",
      outcome: error ? "failed" : "success",
      returned_count: error ? 0 : (data ?? []).length,
    },
  });

  if (error) {
    return NextResponse.json({ detail: "Failed to load kit documents." }, { status: 500 });
  }

  return NextResponse.json({ documents: data ?? [] }, { headers: { "Cache-Control": "no-store, private" } });
}
