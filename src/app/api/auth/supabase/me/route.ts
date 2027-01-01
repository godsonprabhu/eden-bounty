import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "no-store, private" };

async function recordSessionFailure(
  eventType: "SESSION_EXPIRED" | "SESSION_REFRESH_FAILED",
  session: { access_token: string; user?: { id?: string; email?: string }; expires_at?: number } | null,
  reason: string,
) {
  try {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const sessionFingerprint = key && session?.access_token
      ? createHmac("sha256", key).update(session.access_token).digest("hex")
      : null;
    const admin = createSupabaseAdminClient();
    await admin.from("security_monitor_events").insert({
      event_type: eventType,
      actor_id: session?.user?.id ?? null,
      actor_email: session?.user?.email ?? null,
      session_fingerprint: sessionFingerprint,
      metadata: {
        detection: "authenticated_session_validation",
        reason,
        correlation: sessionFingerprint ? "fingerprint_available" : "fingerprint_unavailable",
      },
    });
  } catch {
    // Telemetry must never change the authentication response.
  }
}

export async function GET() {
  const supabase = await createSupabaseServerClient();
  // Capture the cookie-backed session before getUser() validates it. Supabase
  // may reject an expired JWT while getSession() can still expose the local
  // session payload needed for privacy-safe correlation.
  const { data: { session: preValidationSession } } = await supabase.auth.getSession();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    const errorCode = typeof error?.code === "string" ? error.code.toLowerCase() : "";
    const errorMessage = typeof error?.message === "string" ? error.message.toLowerCase() : "";
    const providerConfirmedExpiry =
      errorCode.includes("expired") ||
      errorCode === "session_expired" ||
      errorMessage.includes("jwt expired") ||
      errorMessage.includes("token has expired");
    if (providerConfirmedExpiry) {
      await recordSessionFailure("SESSION_EXPIRED", preValidationSession, "provider_reported_expiry");
    } else {
      const refreshFailureCodes = new Set([
        "refresh_token_not_found",
        "invalid_refresh_token",
        "refresh_token_already_used",
        "session_not_found",
      ]);
      const providerConfirmedRefreshFailure =
        refreshFailureCodes.has(errorCode) ||
        (errorMessage.includes("refresh token") && (
          errorMessage.includes("invalid") ||
          errorMessage.includes("expired") ||
          errorMessage.includes("already used") ||
          errorMessage.includes("not found")
        ));
      if (providerConfirmedRefreshFailure) {
        await recordSessionFailure("SESSION_REFRESH_FAILED", preValidationSession, "provider_reported_refresh_failure");
      }
    }
    return NextResponse.json(
      { error: "Not authenticated." },
      { status: 401, headers: noStore },
    );
  }

  const role = user.app_metadata?.role as string | undefined;
  if (role === "CUSTOMER" || role === "INVESTOR") {
    const { data: profile, error: profileError } = await supabase
      .from("portal_users")
      .select("id,email,role,full_name,company_name,contact_number,country,is_active,archived_at")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError || !profile || profile.role !== role || !profile.is_active || profile.archived_at) {
      await supabase.auth.signOut();
      return NextResponse.json({ error: "Portal account inactive or unavailable." }, { status: 403, headers: noStore });
    }
    return NextResponse.json({ user: { ...profile, role } }, { headers: { "Cache-Control": "no-store" } });
  }

  if (role === "ADMIN" || role === "SUPER_ADMIN") {
    const { data: adminProfile, error: adminError } = await supabase
      .from("admin_users").select("id,email,first_name,last_name,is_active").eq("id", user.id).maybeSingle();
    if (adminError || !adminProfile || !adminProfile.is_active) {
      await supabase.auth.signOut();
      return NextResponse.json({ error: "Administrator account inactive or unavailable." }, { status: 403, headers: noStore });
    }
    return NextResponse.json({ user: { id: user.id, email: user.email, role } }, { headers: { "Cache-Control": "no-store" } });
  }

  await supabase.auth.signOut();
  return NextResponse.json({ error: "Account role is invalid." }, { status: 403, headers: noStore });
}
