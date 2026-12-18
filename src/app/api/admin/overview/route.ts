import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";

export async function GET() {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const [enquiries, orders, portalUsers, audits] = await Promise.all([
    auth.supabase.from("enquiries").select("id", { count: "exact", head: true }),
    auth.supabase.from("orders").select("id", { count: "exact", head: true }),
    auth.supabase.from("portal_users").select("id", { count: "exact", head: true }),
    auth.supabase.from("audit_logs").select("id", { count: "exact", head: true }),
  ]);

  return NextResponse.json({
    data: {
      enquiries_count: enquiries.count ?? 0,
      orders_count: orders.count ?? 0,
      portal_users_count: portalUsers.count ?? 0,
      audit_logs_count: audits.count ?? 0,
    },
  });
}
