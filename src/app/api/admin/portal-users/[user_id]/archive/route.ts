import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, context: { params: Promise<{ user_id: string }> }) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") return NextResponse.json({ detail: "Forbidden." }, { status: 403 });
  const { user_id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(user_id)) {
    return NextResponse.json({ detail: "Invalid account id." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: current, error: lookupError } = await admin.from("portal_users")
    .select("id,email,role,is_active,archived_at").eq("id", user_id).maybeSingle();
  if (lookupError) return NextResponse.json({ detail: "Unable to verify investor." }, { status: 500 });
  if (!current || current.role !== "INVESTOR") return NextResponse.json({ detail: "Investor not found." }, { status: 404 });
  if (current.archived_at) return NextResponse.json({ success: true });

  const now = new Date().toISOString();
  const { data: updated, error } = await admin.from("portal_users").update({
    is_active: false, archived_at: now, archived_by_admin_id: auth.user.id, updated_at: now,
  }).eq("id", user_id).is("archived_at", null).select("id").maybeSingle();
  if (error || !updated) return NextResponse.json({ detail: "Unable to archive investor." }, { status: 409 });

  const { error: banError } = await admin.auth.admin.updateUserById(user_id, { ban_duration: "876000h" });
  if (banError) return NextResponse.json({ detail: "Investor archived, but session revocation failed. Retry the archive action or revoke sessions in Supabase Auth." }, { status: 500 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    actor_admin_id: auth.user.id, actor_email: auth.user.email ?? null,
    action: "PORTAL_INVESTOR_ARCHIVED", entity_table: "portal_users", entity_id: user_id,
    old_state: current, new_state: { is_active: false, archived_at: now },
  });
  if (auditError) return NextResponse.json({ detail: "Investor archived, but audit logging failed. Contact support." }, { status: 500 });
  return NextResponse.json({ success: true });
}
