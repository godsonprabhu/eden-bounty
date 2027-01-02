import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("investor_kit_documents")
    .select("id,title,description,category,financial_year,document_filename,document_size,is_published,published_at,display_order,created_at,updated_at")
    .eq("investor_id", auth.user.id)
    .eq("is_published", true)
    .order("financial_year", { ascending: false })
    .order("display_order", { ascending: true });

  if (error) {
    console.error("Investor Kit listing query failed", {
      investorId: auth.user.id,
      code: error.code ?? null,
    });
    await admin.from("security_monitor_events").insert({
      event_type: "INVESTOR_DOCUMENT_LIST_FAILED",
      actor_id: auth.user.id,
      actor_email: auth.user.email ?? null,
      role: "INVESTOR",
      metadata: { resource: "investor_kit_documents", outcome: "failed" },
    });
    return NextResponse.json({ detail: "Failed to load Investor Kit documents." }, { status: 500 });
  }

  const { error: auditError } = await admin.from("security_monitor_events").insert({
    event_type: "INVESTOR_DOCUMENT_LIST_ACCESSED",
    actor_id: auth.user.id,
    actor_email: auth.user.email ?? null,
    role: "INVESTOR",
    metadata: {
      resource: "investor_kit_documents",
      outcome: "success",
      returned_count: data?.length ?? 0,
    },
  });

  if (auditError) {
    console.error("Investor Kit listing audit insert failed", {
      investorId: auth.user.id,
      code: auditError.code ?? null,
    });
    return NextResponse.json({ detail: "Unable to audit Investor Kit access. Please try again." }, { status: 503 });
  }

  return NextResponse.json({ data: data ?? [] }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
