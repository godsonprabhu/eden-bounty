import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if (auth.error) return auth.error;

  const { data, error } = await auth.supabase
    .from("investor_kit_documents")
    .select("id,investor_id,title,description,category,financial_year,document_url,document_filename,document_size,storage_key,is_published,published_at,display_order,created_at,updated_at")
    .eq("investor_id", auth.user.id)
    .eq("is_published", true)
    .order("financial_year", { ascending: false })
    .order("display_order", { ascending: true });

  const monitor = createSupabaseAdminClient();
  const { error: auditError } = await monitor.from("security_monitor_events").insert({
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
    return NextResponse.json({ detail: "Failed to load Investor Kit documents." }, { status: 500 });
  }
  if (auditError) {
    console.error("Investor Kit listing audit insert failed", {
      investorId: auth.user.id,
      code: auditError.code ?? null,
    });
    return NextResponse.json({ detail: "Unable to audit Investor Kit access. Please try again." }, { status: 503 });
  }

  const safeDocuments = (data ?? []).map(({ storage_key, ...document }) => ({
    ...document,
    document_url: storage_key
      ? `/api/portal/investor/kit-documents/${document.id}/download`
      : null,
    storage_status: storage_key ? "READY" : document.document_url ? "LEGACY_STORAGE" : "NO_FILE",
  }));

  return NextResponse.json({ data: safeDocuments }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
