import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";

export async function GET() {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const { data, error } = await auth.supabase
    .from("audit_logs")
    .select("id, timestamp, actor_admin_id, actor_email, action, entity_table, entity_id")
    .order("timestamp", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ detail: "Failed to load audit logs." }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
}
