import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const admin = createSupabaseAdminClient();
  const [customers, investors, enquiries, orders, investments] = await Promise.all([
    admin.from("portal_users").select("id", { count: "exact", head: true }).eq("role", "CUSTOMER"),
    admin.from("portal_users").select("id", { count: "exact", head: true }).eq("role", "INVESTOR"),
    admin.from("enquiries").select("id", { count: "exact", head: true }),
    admin.from("orders").select("status"),
    admin.from("investments").select("amount, currency, status"),
  ]);

  if (customers.error || investors.error || enquiries.error || orders.error || investments.error) {
    return NextResponse.json({ detail: "Failed to load portal summary." }, { status: 500 });
  }

  const ordersByStatus: Record<string, number> = {};
  for (const row of orders.data ?? []) {
    const st = String(row.status || "UNKNOWN");
    ordersByStatus[st] = (ordersByStatus[st] ?? 0) + 1;
  }

  const totalsMap = new Map<string, { currency: string; total: number; active_total: number }>();
  for (const inv of investments.data ?? []) {
    const cur = String(inv.currency || "MYR");
    const amt = Number(inv.amount || 0);
    const entry = totalsMap.get(cur) ?? { currency: cur, total: 0, active_total: 0 };
    entry.total += amt;
    if (String(inv.status || "").toUpperCase() === "ACTIVE") {
      entry.active_total += amt;
    }
    totalsMap.set(cur, entry);
  }

  return NextResponse.json({
    data: {
      total_customers: customers.count ?? 0,
      total_investors: investors.count ?? 0,
      total_enquiries: enquiries.count ?? 0,
      total_orders: orders.data?.length ?? 0,
      orders_by_status: ordersByStatus,
      investments_count: investments.data?.length ?? 0,
      investment_totals: Array.from(totalsMap.values()),
    },
  });
}
