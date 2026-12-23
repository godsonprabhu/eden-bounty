import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const channel = searchParams.get("channel");
  const status = searchParams.get("status");

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("conversations")
    .select("id, user_id, subject, channel, status, assigned_admin_id, created_at, updated_at, resolved_at")
    .order("updated_at", { ascending: false })
    .limit(100);

  if (channel) query = query.eq("channel", channel);
  if (status) query = query.eq("status", status);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ detail: "Failed to load inbox." }, { status: 500 });
  }
  return NextResponse.json({ conversations: data ?? [] });
}
