import { NextRequest, NextResponse } from "next/server";
import { requirePortalUser } from "../../../../../lib/portal-auth";
import { getInvestorOverview } from "./queries";

// Rows are normalized from the Supabase response at this route boundary.\n// eslint-disable-next-line @typescript-eslint/no-explicit-any\ntype Row = Record<string, any>;
const money = (n: number) => (Number.isFinite(n) ? n : 0).toFixed(2);
const amount = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const received = new Set(["PAID", "DISTRIBUTED", "SETTLED"]);
const pending = new Set(["DECLARED", "PENDING", "PROCESSING"]);
const deployed = new Set(["ACTIVE", "MATURED"]);
const historical = new Set(["ACTIVE", "MATURED", "PENDING", "EXITED"]);
const rate = (from: string, to: string) => {
  if (from === to) return 1;
  if (from === "MYR" && to === "INR") return 19.25;
  if (from === "INR" && to === "MYR") return 0.0519;
  const myrPer: Record<string, number> = { MYR: 1, INR: 1 / 19.25, USD: 4.45, SGD: 3.32 };
  if (!(from in myrPer) || !(to in myrPer)) throw new Error("Unsupported currency in investor records.");
  return myrPer[from] / myrPer[to];
};
const divOf = (r: Row) => Array.isArray(r.division) ? r.division[0] : r.division;
const dateOf = (v: unknown) => v ? new Date(String(v)) : null;

export async function GET(request: NextRequest) {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  const currency = (request.nextUrl.searchParams.get("currency") || "MYR").toUpperCase();
  const range = (request.nextUrl.searchParams.get("range") || "ALL").toUpperCase();
  if (!["MYR", "INR"].includes(currency)) {
    return NextResponse.json({ detail: "Unsupported reporting currency. Use MYR or INR." }, { status: 400 });
  }
  if (!["1M", "3M", "6M", "1Y", "ALL"].includes(range)) {
    return NextResponse.json({ detail: "Unsupported reporting range." }, { status: 400 });
  }

  try {
    const result = await getInvestorOverview(auth.supabase, auth.profile.id);
    const errors = [result.investments, result.dividends, result.documents, result.kitDocuments, result.updates, result.profile]
      .some((item) => item.error);
    if (errors || !result.profile.data) {
      console.error("Investor overview query failed", {
        investorId: auth.profile.id,
        queryErrors: [result.investments.error, result.dividends.error, result.documents.error,
          result.kitDocuments.error, result.updates.error, result.profile.error].map((e) => e?.code || e?.message || null),
      });
      return NextResponse.json({ detail: "Failed to load investor overview." }, { status: 500 });
    }

    const investments: Row[] = result.investments.data ?? [];
    const dividends: Row[] = result.dividends.data ?? [];
    const documents: Row[] = result.documents.data ?? [];
    const kitDocs: Row[] = result.kitDocuments.data ?? [];
    const updates: Row[] = result.updates.data ?? [];
    const profile = result.profile.data;
    const historicalRows = investments.filter((r) => historical.has(String(r.status).toUpperCase()));
    const deployedRows = investments.filter((r) => deployed.has(String(r.status).toUpperCase()));
    const convert = (n: number, src: string) => n * rate(src.toUpperCase(), currency);

    const sourceTotals = new Map<string, number>();
    const sourceActive = new Map<string, number>();
    for (const row of historicalRows) {
      const cur = String(row.currency || "").toUpperCase();
      sourceTotals.set(cur, (sourceTotals.get(cur) || 0) + amount(row.amount));
      if (String(row.status).toUpperCase() === "ACTIVE") {
        sourceActive.set(cur, (sourceActive.get(cur) || 0) + amount(row.amount));
      }
    }
    const totals = [...sourceTotals].sort(([a], [b]) => a.localeCompare(b)).map(([cur, total]) => ({
      currency: cur, total: money(total), active_total: money(sourceActive.get(cur) || 0),
    }));
    const statusCounts: Record<string, number> = {};
    for (const status of ["PENDING", "ACTIVE", "MATURED", "EXITED", "CANCELLED"]) {
      statusCounts[status] = investments.filter((r) => String(r.status).toUpperCase() === status).length;
    }

    const byDivision = new Map<string, Row[]>();
    for (const row of historicalRows) {
      const key = String(row.division_id);
      byDivision.set(key, [...(byDivision.get(key) || []), row]);
    }
    const allocation = [...byDivision.values()].flatMap((rows) => {
      const division = divOf(rows[0]);
      if (!division) return [];
      const cur = String(rows[0].currency);
      const total = rows.filter((r) => String(r.currency) === cur).reduce((s, r) => s + amount(r.amount), 0);
      const currencyTotal = sourceTotals.get(cur) || 0;
      return [{ division: { id: division.id, code: division.code, name: division.name },
        currency: cur, amount: money(total), share_percent: (currencyTotal ? total / currencyTotal * 100 : 0).toFixed(1),
        investments: rows.length }];
    }).sort((a, b) => a.currency.localeCompare(b.currency) || Number(b.amount) - Number(a.amount));

    const deployedPrincipal = round(deployedRows.reduce((s, r) => s + convert(amount(r.amount), String(r.currency)), 0));
    const totalInvested = round(historicalRows.reduce((s, r) => s + convert(amount(r.amount), String(r.currency)), 0));
    const receivedByCurrency = new Map<string, number>();
    const pendingByCurrency = new Map<string, number>();
    const eligibleDividends = dividends.filter((d) => received.has(String(d.status).toUpperCase()) || pending.has(String(d.status).toUpperCase()));
    for (const d of eligibleDividends) {
      const cur = String(d.currency).toUpperCase();
      const val = amount(d.net_amount ?? d.gross_amount);
      const target = received.has(String(d.status).toUpperCase()) ? receivedByCurrency : pendingByCurrency;
      target.set(cur, (target.get(cur) || 0) + val);
    }
    const profitReceived = round([...receivedByCurrency].reduce((s, [cur, val]) => s + convert(val, cur), 0));
    const pendingProfit = round([...pendingByCurrency].reduce((s, [cur, val]) => s + convert(val, cur), 0));
    const recognized = round(profitReceived + pendingProfit);
    const allCurrencies = [...new Set([...sourceTotals.keys(), ...receivedByCurrency.keys(), ...pendingByCurrency.keys()])].sort();
    const originalBreakdown = allCurrencies.map((cur) => ({
      currency: cur, total_investment: money(sourceTotals.get(cur) || 0),
      profit_received: money(receivedByCurrency.get(cur) || 0), pending_profit: money(pendingByCurrency.get(cur) || 0),
    }));
    const appliedRates = (allCurrencies.length ? allCurrencies : ["MYR"]).map((cur) => ({
      from_currency: cur, to_currency: currency, rate: rate(cur, currency).toFixed(4),
    }));

    const allocationDetails = [...byDivision.values()].flatMap((rows) => {
      const deployedForDivision = rows.filter((r) => deployed.has(String(r.status).toUpperCase()));
      if (!deployedForDivision.length) return [];
      const division = divOf(deployedForDivision[0]);
      if (!division) return [];
      const amounts = new Map<string, number>();
      for (const row of deployedForDivision) amounts.set(String(row.currency), (amounts.get(String(row.currency)) || 0) + amount(row.amount));
      const converted = round([...amounts].reduce((s, [cur, val]) => s + convert(val, cur), 0));
      const original = [...amounts.values()].reduce((s, val) => s + val, 0);
      const currencies = [...amounts.keys()];
      const updated = deployedForDivision.map((r) => dateOf(r.updated_at)).filter(Boolean) as Date[];
      return [{ division: { id: division.id, code: division.code, name: division.name },
        description: division.description ?? null, original_currency: currencies.length === 1 ? currencies[0] : "MULTI",
        original_amount: money(original), reporting_currency: currency, converted_amount: money(converted),
        share_percent: (deployedPrincipal ? converted / deployedPrincipal * 100 : 0).toFixed(1),
        investments: deployedForDivision.length, last_updated_at: updated.length ? new Date(Math.max(...updated.map((d) => d.getTime()))).toISOString().slice(0,10) : null }];
    }).sort((a, b) => Number(b.converted_amount) - Number(a.converted_amount));

    const events: Array<{ date: string; invested: number; deployed: number; profit: number; distributed: number }> = [];
    for (const row of historicalRows) {
      const value = convert(amount(row.amount), String(row.currency));
      events.push({ date: String(row.invested_on).slice(0,10), invested: value,
        deployed: deployed.has(String(row.status).toUpperCase()) ? value : 0, profit: 0, distributed: 0 });
    }
    for (const d of eligibleDividends) {
      const eventDate = d.payment_date || d.declaration_date || d.created_at;
      events.push({ date: String(eventDate).slice(0,10), invested: 0, deployed: 0,
        profit: convert(amount(d.net_amount ?? d.gross_amount), String(d.currency)),
        distributed: received.has(String(d.status).toUpperCase()) ? convert(amount(d.net_amount ?? d.gross_amount), String(d.currency)) : 0 });
    }
    events.sort((a,b) => a.date.localeCompare(b.date));
    const cutoff = new Date();
    const days = range === "1M" ? 30 : range === "3M" ? 90 : range === "6M" ? 180 : range === "1Y" ? 365 : 0;
    if (days) cutoff.setDate(cutoff.getDate() - days);
    let cumInvested = 0, cumDeployed = 0, cumProfit = 0;
    const grouped = new Map<string, typeof events>();
    for (const e of events) grouped.set(e.date, [...(grouped.get(e.date) || []), e]);
    const performance = [...grouped].sort(([a],[b]) => a.localeCompare(b)).flatMap(([day, rows]) => {
      cumInvested += rows.reduce((s,e)=>s+e.invested,0);
      cumDeployed += rows.reduce((s,e)=>s+e.deployed,0);
      cumProfit += rows.reduce((s,e)=>s+e.profit,0);
      if (days && new Date(day) < cutoff) return [];
      return [{ date: day, label: new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}),
        invested_cumulative: money(cumInvested), deployed_capital_cumulative: money(cumDeployed),
        profit_earned_cumulative: money(cumProfit), profit_distributed_period: money(rows.reduce((s,e)=>s+e.distributed,0)), currency }];
    });

    const activity: Row[] = [];
    for (const r of investments.slice(0,6)) {
      const d = divOf(r);
      activity.push({ id: "inv-"+r.id, kind: "INVESTMENT", title: "Investment "+r.reference_number,
        description: (d?.name || "Investment") + " — " + (r.summary || "Capital allocation recorded"),
        occurred_at: r.invested_on, status: r.status, amount: money(amount(r.amount)), currency: r.currency, section: "overview" });
    }
    for (const d of dividends.slice(0,6)) activity.push({ id:"div-"+d.id, kind:"PROFIT_DISTRIBUTED",
      title: String(d.period || "")+" FY "+d.financial_year+" Distribution", description:d.description || d.payout_policy || null,
      occurred_at:d.payment_date || d.declaration_date || d.created_at, status:String(d.status).toUpperCase(),
      amount:money(amount(d.net_amount ?? d.gross_amount)), currency:d.currency, section:"dividends" });
    for (const d of documents.slice(0,5)) activity.push({ id:"doc-"+d.id, kind:"DOCUMENT", title:d.title,
      description:"Issued "+String(d.category || "other").replaceAll("_"," ").toLowerCase(), occurred_at:d.published_at || d.created_at,
      status:"PUBLISHED", section:"statements" });
    for (const d of kitDocs.slice(0,5)) activity.push({ id:"kit-"+d.id, kind:"KIT_DOCUMENT", title:d.title,
      description:"Investor Kit — "+d.category, occurred_at:d.published_at || d.created_at, status:"PUBLISHED", section:"kit" });
    for (const d of updates.slice(0,5)) activity.push({ id:"upd-"+d.id, kind:"ANNOUNCEMENT", title:d.title,
      description:String(d.body || "").slice(0,140), occurred_at:d.published_at || d.created_at, status:"PUBLISHED", section:"announcements" });
    activity.sort((a,b)=>new Date(b.occurred_at).getTime()-new Date(a.occurred_at).getTime());

    const currentStatus = statusCounts.ACTIVE ? "Active" : statusCounts.MATURED ? "Matured" :
      statusCounts.PENDING ? "Pending" : statusCounts.EXITED ? "Exited" : "Registered";
    const p = profile;
    const profileSummary = { id:p.id, investor_code:"EB-INV-"+String(p.id).split("-")[0].toUpperCase(),
      full_name:p.full_name, email:p.email, company_name:p.company_name, contact_number:p.contact_number,
      country:p.country, joined_at:p.created_at, investor_category:p.company_name ? "Institutional / Corporate" : "Individual Stakeholder",
      investment_status:currentStatus, last_login_at:p.last_login_at };
    const overview = {
      totals, investments_count:investments.length, status_counts:statusCounts, allocation,
      recent_investments:investments.slice(0,5).map((r) => ({...r, division: divOf(r)})),
      reporting_currency:currency,
      conversion_info:{base_currency:appliedRates[0].from_currency,quote_currency:currency,rate:appliedRates[0].rate,
        rate_date:"2026-12-01",rate_source:"Eden Bounty Static Reference Schedule",is_static_reference:true,applied_rates:appliedRates},
      profile:profileSummary,
      financial_summary:{reporting_currency:currency,total_capital_invested:money(totalInvested),
        active_investment_principal:money(deployedPrincipal),current_investment_value:null,
        profit_received:money(profitReceived),pending_profit:money(pendingProfit),total_recognized_profit:money(recognized),
        realized_roi_percent:deployedPrincipal ? (profitReceived/deployedPrincipal*100).toFixed(2) : null,
        total_roi_percent:deployedPrincipal ? (recognized/deployedPrincipal*100).toFixed(2) : null,original_breakdown:originalBreakdown},
      allocation_details:allocationDetails, performance_series:performance, recent_activity:activity.slice(0,12),
      documents_count:documents.length, kit_documents_count:kitDocs.length, dividends_count:dividends.length,
      announcements_count:updates.length,
    };
    return NextResponse.json({ data: overview });
  } catch (error) {
    console.error("Investor overview calculation failed", { investorId: auth.profile.id,
      reason: error instanceof Error ? error.message : "unknown" });
    return NextResponse.json({ detail: "Failed to calculate investor overview." }, { status: 500 });
  }
}
