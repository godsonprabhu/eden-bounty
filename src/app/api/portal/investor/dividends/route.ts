import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import { recordSecurityMonitorEvent } from "@/lib/security/monitor-event";

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if (auth.error) return auth.error;

  const { data, error } = await auth.supabase
    .from("investor_dividends")
    .select("id,investor_id,financial_year,period,dividend_rate,gross_amount,net_amount,currency,payout_policy,status,declaration_date,record_date,payment_date,description,document_url,document_filename,document_size,storage_key,is_published,display_order,created_at,updated_at")
    .eq("investor_id", auth.user.id)
    .eq("is_published", true)
    .order("financial_year", { ascending: false });

  await recordSecurityMonitorEvent({
    eventType: error ? "INVESTOR_FINANCIAL_DATA_FAILED" : "INVESTOR_FINANCIAL_DATA_ACCESSED",
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    role: "INVESTOR",
    resource: "investor_dividends",
    outcome: error ? "failed" : "success",
    metadata: { returned_count: error ? 0 : (data ?? []).length },
  });
  if (error) return NextResponse.json({ detail: "Failed to load dividends." }, { status: 500 });

  const safeDividends = (data ?? []).map(({ storage_key, ...dividend }) => ({
    ...dividend,
    document_url: storage_key
      ? `/api/portal/investor/dividends/${dividend.id}/download`
      : null,
    storage_status: storage_key ? "READY" : dividend.document_url ? "LEGACY_STORAGE" : "NO_FILE",
  }));

  return NextResponse.json({ data: safeDividends }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
