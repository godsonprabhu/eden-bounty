import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("investor_documents")
    .select("id,title,category,original_filename,content_type,size_bytes,is_published,published_at,created_at")
    .eq("investor_id", auth.user.id)
    .eq("is_published", true)
    .order("published_at", { ascending: false });

  if (error) {
    console.error("Investor document list query failed", {
      investorId: auth.user.id,
      code: error.code ?? null,
    });
    await admin.from("security_monitor_events").insert({
      event_type: "INVESTOR_DOCUMENT_LIST_FAILED",
      actor_id: auth.user.id,
      actor_email: auth.user.email ?? null,
      role: "INVESTOR",
      metadata: { resource: "investor_documents", outcome: "failed" },
    });
    return NextResponse.json({ detail: "Failed to load investor documents." }, { status: 500 });
  }

  const { error: auditError } = await admin.from("security_monitor_events").insert({
    event_type: "INVESTOR_DOCUMENT_LIST_ACCESSED",
    actor_id: auth.user.id,
    actor_email: auth.user.email ?? null,
    role: "INVESTOR",
    metadata: {
      resource: "investor_documents",
      outcome: "success",
      returned_count: data?.length ?? 0,
    },
  });

  if (auditError) {
    console.error("Investor document list audit insert failed", {
      investorId: auth.user.id,
      code: auditError.code ?? null,
    });
    return NextResponse.json({ detail: "Unable to audit document access. Please try again." }, { status: 503 });
  }

  return NextResponse.json({ data: data ?? [] }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
