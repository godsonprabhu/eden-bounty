import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  Expires: "0",
};

export async function POST() {
  const supabase = await createSupabaseServerClient();

  // Capture only verified identity and a keyed fingerprint before Supabase
  // clears the session cookie. Never persist access/refresh tokens.
  const [{ data: { user } }, { data: { session } }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.auth.getSession(),
  ]);

  if (user) {
    try {
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      const sessionFingerprint = key && session?.access_token
        ? createHmac("sha256", key).update(session.access_token).digest("hex")
        : null;
      const admin = createSupabaseAdminClient();
      await admin.from("security_monitor_events").insert({
        event_type: "SESSION_LOGOUT",
        actor_id: user.id,
        actor_email: user.email ?? null,
        role: typeof user.app_metadata?.role === "string" ? user.app_metadata.role : null,
        session_fingerprint: sessionFingerprint,
        metadata: { scope: "default_supabase_sign_out" },
      });
    } catch {
      // Telemetry must not prevent a user from ending their session.
    }
  }

  const { error } = await supabase.auth.signOut();
  if (error) {
    return NextResponse.json({ success: false, error: "Logout could not be completed." }, { status: 503, headers });
  }
  return NextResponse.json({ success: true }, { headers });
}
