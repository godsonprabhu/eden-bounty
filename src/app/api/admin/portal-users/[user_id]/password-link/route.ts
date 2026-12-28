import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendAuthEmail } from "@/lib/server/resend-auth-email";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, context: { params: Promise<{ user_id: string }> }) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const { user_id } = await context.params;
  const { data: profile, error: profileError } = await auth.supabase
    .from("portal_users")
    .select("id,email,role,is_active,archived_at,last_login_at")
    .eq("id", user_id)
    .maybeSingle();

  if (profileError || !profile) return NextResponse.json({ detail: "Portal account not found." }, { status: 404 });
  if (profile.role === "INVESTOR" && auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Forbidden." }, { status: 403 });
  }
  if (!profile.is_active || profile.archived_at) {
    return NextResponse.json({ detail: "Activate the account before issuing a link." }, { status: 409 });
  }

  const admin = createSupabaseAdminClient();
  const { data: authUserResult, error: authUserError } = await admin.auth.admin.getUserById(user_id);
  if (authUserError || !authUserResult.user) {
    return NextResponse.json({ detail: "Unable to verify the account's invitation state." }, { status: 502 });
  }
  const purpose = authUserResult.user.confirmed_at ? "recovery" : "invite";
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.edenbounty.org";
  const { data, error } = await admin.auth.admin.generateLink({
    type: purpose,
    email: profile.email,
    options: { redirectTo: new URL("/reset-password", siteUrl).toString() },
  });

  if (error || !data?.properties?.action_link) {
    return NextResponse.json({ detail: "Unable to generate a secure link. Check the Supabase Auth configuration." }, { status: 502 });
  }

  const delivered = await sendAuthEmail({
    to: profile.email,
    name: profile.email,
    link: data.properties.action_link,
    kind: purpose === "invite" ? "invite" : "recovery",
  });
  if (!delivered) {
    return NextResponse.json({ detail: "Email delivery failed. The secure link was not exposed; verify Resend configuration and retry." }, { status: 503 });
  }

  return NextResponse.json({
    purpose: purpose === "invite" ? "INVITE" : "RESET",
    delivery: "EMAIL",
    delivery_status: "SENT",
    expires_at: null,
    link: null,
  }, { headers: { "Cache-Control": "no-store, private" } });
}
