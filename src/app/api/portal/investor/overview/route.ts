import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  const [investments, dividends, documents, updates] = await Promise.all([
    auth.supabase.from("investments").select("id, reference_number, division_id, amount, currency, invested_on, status, summary, created_at"),
    auth.supabase.from("investor_dividends").select("id, financial_year, period, dividend_rate, gross_amount, net_amount, currency, status, payment_date"),
    auth.supabase.from("investor_documents").select("id, title, category, original_filename, size_bytes, published_at"),
    auth.supabase.from("investor_updates").select("id, title, body, published_at").order("published_at", { ascending: false }),
  ]);

  if (investments.error || dividends.error || documents.error || updates.error) {
    return NextResponse.json({ detail: "Failed to load investor overview." }, { status: 500 });
  }

  return NextResponse.json({
    data: {
      investments: investments.data ?? [],
      dividends: dividends.data ?? [],
      documents: documents.data ?? [],
      updates: updates.data ?? [],
    },
  });
}
