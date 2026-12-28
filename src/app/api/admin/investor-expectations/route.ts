import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator privileges required." }, { status: 403 });
  }

  const investorId = new URL(request.url).searchParams.get("investor_id");
  if (!investorId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(investorId)) {
    return NextResponse.json({ detail: "A valid investor ID is required." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("investor_expectations")
    .select("*").eq("investor_id", investorId).order("created_at", { ascending: false });
  if (error) return NextResponse.json({ detail: "Failed to load investor expectations." }, { status: 500 });
  return NextResponse.json({ data: data ?? [] }, { headers: { "Cache-Control": "no-store, private" } });
}
