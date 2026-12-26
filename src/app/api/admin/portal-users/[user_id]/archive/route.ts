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

  const { error: manageError } = await auth.supabase.rpc("admin_manage_portal_user", {
    p_user_id: user_id,
    p_role: null,
    p_is_active: null,
    p_archive_action: "ARCHIVE",
  });
  if (manageError) return NextResponse.json({ detail: "Unable to archive investor." }, { status: 409 });

  const admin = createSupabaseAdminClient();
  const { error: authError } = await admin.auth.admin.updateUserById(user_id, { ban_duration: "876000h" });
  if (authError) {
    const { error: rollbackError } = await auth.supabase.rpc("admin_manage_portal_user", {
      p_user_id: user_id,
      p_role: null,
      p_is_active: null,
      p_archive_action: "RESTORE",
    });
    if (rollbackError) return NextResponse.json({ detail: "Session revocation failed and the archive rollback also failed. Disable the account and revoke sessions manually before allowing access." }, { status: 500 });
    return NextResponse.json({ detail: "Investor archive was rolled back because session revocation failed." }, { status: 502 });
  }
  return NextResponse.json({ success: true });
}
