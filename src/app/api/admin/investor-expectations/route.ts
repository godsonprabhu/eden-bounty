import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const InvestorIdSchema = z.string().uuid();

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Forbidden." }, { status: 403 });
  }

  const investorId = new URL(request.url).searchParams.get("investor_id");
  const parsed = InvestorIdSchema.safeParse(investorId);
  if (!parsed.success) {
    return NextResponse.json({ detail: "A valid investor_id is required." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("investor_expectations")
    .select("id, investor_id, expected_annual_roi, preferred_distribution_frequency, expected_investment_duration, expected_company_growth, risk_tolerance, suggestions, review_status, management_response, created_at")
    .eq("investor_id", parsed.data)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: "Failed to load investor expectations." }, { status: 500 });
  }

  return NextResponse.json(
    { data: data ?? [] },
    { headers: { "Cache-Control": "no-store, private" } },
  );
}
