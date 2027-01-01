import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const noStore = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  Expires: "0",
};

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Record the authenticated actor before clearing the session cookies.
  // Monitoring is best-effort and must never prevent logout.
  if (user) {
    try {
      const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
      const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
      const sourceIpHash = forwarded && secret
        ? createHmac("sha256", secret).update(forwarded).digest("hex")
        : null;
      const admin = createSupabaseAdminClient();
      await admin.from("security_monitor_events").insert({
        event_type: "SESSION_SIGNED_OUT",
        actor_id: user.id,
        actor_email: user.email ?? null,
        role: typeof user.app_metadata?.role === "string" ? user.app_metadata.role : null,
        source_ip_hash: sourceIpHash,
        metadata: {},
      });
    } catch {
      // Telemetry failure must not block the user's logout.
    }
  }

  await supabase.auth.signOut();
  return NextResponse.json({ success: true }, { headers: noStore });
}
