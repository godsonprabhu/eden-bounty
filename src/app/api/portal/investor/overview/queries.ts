// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getInvestorOverview(supabase: any, profileId: string) {
  const [investments, dividends, documents, updates] = await Promise.all([
    supabase
      .from("investments")
      .select("id, reference_number, division_id, amount, currency, invested_on, status, summary, created_at")
      .eq("investor_id", profileId),
    supabase
      .from("investor_dividends")
      .select("id, financial_year, period, dividend_rate, gross_amount, net_amount, currency, status, payment_date")
      .eq("investor_id", profileId),
    supabase
      .from("investor_documents")
      .select("id, title, category, original_filename, size_bytes, published_at")
      .eq("investor_id", profileId),
    supabase
      .from("investor_updates")
      .select("id, title, body, published_at")
      .eq("investor_id", profileId)
      .order("published_at", { ascending: false }),
  ]);

  return { investments, dividends, documents, updates };
}
