// Investor-scoped Supabase queries. RLS remains the final authorization boundary.
// Supabase's generated client type is intentionally kept behind this narrow route boundary.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseClientLike = any;

export async function getInvestorOverview(supabase: SupabaseClientLike, profileId: string) {
  const [investments, dividends, documents, kitDocuments, updates, profile] = await Promise.all([
    supabase.from("investments")
      .select("id, reference_number, division_id, amount, currency, invested_on, status, summary, created_at, updated_at, division:divisions(id,code,name)")
      .eq("investor_id", profileId).order("invested_on", { ascending: false }),
    supabase.from("investor_dividends")
      .select("id, financial_year, period, dividend_rate, gross_amount, net_amount, currency, status, payment_date, declaration_date, created_at, description, payout_policy, is_published")
      .eq("investor_id", profileId).eq("is_published", true)
      .order("financial_year", { ascending: false }).order("payment_date", { ascending: false }),
    // This view exposes only approved metadata and enforces ownership using auth.uid().
    // Its security_invoker option preserves the underlying table's RLS and column grants.
    supabase.from("investor_portal_documents")
      .select("id,title,category,published_at,created_at,is_published")
      .order("published_at", { ascending: false }).limit(10),
    supabase.from("investor_kit_documents")
      .select("id,title,category,published_at,created_at,is_published")
      .eq("investor_id", profileId).eq("is_published", true)
      .order("published_at", { ascending: false }).limit(10),
    supabase.from("investor_updates")
      .select("id,investor_id,title,body,published_at,created_at,is_published")
      .eq("is_published", true)
      .or(`investor_id.eq.${profileId},investor_id.is.null`)
      .order("published_at", { ascending: false }).limit(10),
    supabase.from("portal_users")
      .select("id,email,full_name,company_name,contact_number,country,created_at,last_login_at,role")
      .eq("id", profileId).eq("role", "INVESTOR").maybeSingle(),
  ]);
  return { investments, dividends, documents, kitDocuments, updates, profile };
}
