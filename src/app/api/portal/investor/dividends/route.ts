import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if (auth.error) return auth.error;

  const { data, error } = await auth.supabase
    .from("investor_dividends")
    .select("id,investor_id,financial_year,period,dividend_rate,gross_amount,net_amount,currency,payout_policy,status,declaration_date,record_date,payment_date,description,document_url,document_filename,document_size,is_published,display_order,created_at,updated_at")
    .eq("investor_id", auth.user.id)
    .eq("is_published", true)
    .order("financial_year", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: "Failed to load dividends." }, { status: 500 });
  }

  return NextResponse.json({ dividends: data ?? [] });
}
