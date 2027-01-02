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

  // Keep the database account inactive even if the Auth ban request fails.
  // A retry will re-run the Auth ban instead of treating archived_at as success.
  if (!current.archived_at || current.is_active) {
    const { error: manageError } = await auth.supabase.rpc("admin_manage_portal_user", {
      p_user_id: user_id,
      p_role: null,
      p_is_active: null,
      p_archive_action: "ARCHIVE",
    });
    if (manageError) return NextResponse.json({ detail: "Unable to archive investor." }, { status: 409 });
  }

  const { error: authError } = await admin.auth.admin.updateUserById(user_id, { ban_duration: "876000h" });
  if (authError) {
    return NextResponse.json({
      detail: "Investor is archived and inactive, but Auth session revocation failed. Keep the account blocked and retry the archive operation.",
    }, { status: 502 });
  }
  const { error: monitoringError } = await admin.from("security_monitor_events").insert({
    event_type: "ACCOUNT_ACCESS_BLOCKED",
    actor_id: user_id,
    actor_email: current.email,
    role: current.role,
    metadata: {
      scope: "account_archive_auth_ban",
      initiated_by: auth.user.id,
      auth_ban_confirmed: true,
    },
  });
  if (monitoringError) {
    return NextResponse.json({
      detail: "Investor is archived and Auth restriction was applied, but the security event could not be recorded. Monitoring requires reconciliation.",
    }, { status: 503, headers: { "Cache-Control": "no-store, private" } });
  }
  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store, private" } });
}
