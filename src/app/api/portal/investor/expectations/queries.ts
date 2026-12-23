import crypto from "crypto";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getInvestorExpectations(supabase: any, investorId: string) {
  const { data, error } = await supabase
    .from("investor_expectations")
    .select("id, expected_annual_roi, preferred_distribution_frequency, expected_investment_duration, expected_company_growth, risk_tolerance, review_status, management_response, created_at")
    .eq("investor_id", investorId)
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, error };
  }
  return { data: data ?? [], error: null };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function createInvestorExpectation(supabase: any, investorId: string, body: any) {
  const allowedFields = [
    "expected_annual_roi",
    "preferred_distribution_frequency",
    "expected_investment_duration",
    "expected_company_growth",
    "risk_tolerance",
    "suggestions",
  ];
  const payload: Record<string, unknown> = {
    id: crypto.randomUUID(),
    investor_id: investorId,
    review_status: "SUBMITTED",
  };
  if (body && typeof body === "object") {
    for (const field of allowedFields) {
      if (field in body) {
        payload[field] = body[field];
      }
    }
  }

  const { data, error } = await supabase
    .from("investor_expectations")
    .insert(payload)
    .select("id, review_status, created_at")
    .single();

  return { data, error };
}
