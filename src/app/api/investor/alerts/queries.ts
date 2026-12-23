// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function upsertInvestorAlertPreferences(supabase: any, investorId: string, body: any) {
  const publications = Array.isArray(body.publications) ? body.publications : [];
  const consent = Boolean(body.consent);
  const email = String(body.email ?? "").trim().toLowerCase();

  const payload = {
    investor_id: investorId,
    email,
    disclosure: publications.includes("disclosure"),
    financial_statement: publications.includes("financial_statement"),
    annual_report: publications.includes("annual_report"),
    announcements: publications.includes("announcements"),
    consent,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("investor_alert_preferences")
    .upsert(payload, { onConflict: "investor_id" })
    .select()
    .single();

  return { data, error };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getInvestorAlertPreferences(supabase: any, investorId: string) {
  const { data, error } = await supabase
    .from("investor_alert_preferences")
    .select("*")
    .eq("investor_id", investorId)
    .maybeSingle();

  return { data, error };
}
