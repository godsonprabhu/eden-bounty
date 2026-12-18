import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";

export async function GET() {
  const auth = await requirePortalUser("CUSTOMER");
  if ("error" in auth) return auth.error;

  const { data, error } = await auth.supabase
    .from("enquiries")
    .select("id, reference_number, current_division_id, product_focus, quantity, unit_of_measurement, status, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: "Failed to load enquiries." }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
}
