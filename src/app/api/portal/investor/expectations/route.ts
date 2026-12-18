import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePortalUser } from "@/lib/portal-auth";

const ExpectationSchema = z.object({
  expected_annual_roi: z.coerce.number().min(0).max(1000).optional(),
  preferred_distribution_frequency: z.string().trim().max(40).optional(),
  expected_investment_duration: z.string().trim().max(60).optional(),
  expected_company_growth: z.string().trim().max(3000).optional(),
  risk_tolerance: z.string().trim().max(30).optional(),
  suggestions: z.string().trim().max(3000).optional(),
});

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  const { data, error } = await auth.supabase
    .from("investor_expectations")
    .select("id, expected_annual_roi, preferred_distribution_frequency, expected_investment_duration, expected_company_growth, risk_tolerance, review_status, management_response, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: "Failed to load expectations." }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  try {
    const parsed = ExpectationSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid expectation payload." }, { status: 422 });
    }

    const { data, error } = await auth.supabase
      .from("investor_expectations")
      .insert({
        id: crypto.randomUUID(),
        investor_id: auth.user.id,
        ...parsed.data,
        review_status: "SUBMITTED",
      })
      .select("id, review_status, created_at")
      .single();

    if (error) {
      return NextResponse.json({ detail: "Unable to submit expectation." }, { status: 400 });
    }
    return NextResponse.json({ data }, { status: 201 });
  } catch {
    return NextResponse.json({ detail: "Unable to process expectation." }, { status: 500 });
  }
}
