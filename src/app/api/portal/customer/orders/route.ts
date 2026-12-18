import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";

export async function GET() {
  const auth = await requirePortalUser("CUSTOMER");
  if ("error" in auth) return auth.error;

  const { data, error } = await auth.supabase
    .from("orders")
    .select("id, reference_number, division_id, product_description, quantity, unit_of_measurement, total_amount, currency, status, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: "Failed to load orders." }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
}
