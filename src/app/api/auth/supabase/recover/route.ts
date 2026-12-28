import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendAuthEmail } from "@/lib/server/resend-auth-email";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH !== "true") {
    return NextResponse.json({ error: "Supabase Auth is not enabled in this environment." }, { status: 503 });
  }

  try {
    const body = await request.json();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.edenbounty.org").replace(/\/$/, "");
    const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
    const tokenHash = data?.properties?.hashed_token;

    if (!error && tokenHash) {
      // Send the hash to our own page instead of Supabase's /verify action_link.
      // Mail security scanners commonly prefetch links; a Supabase action_link can
      // consume the one-time OTP before the recipient opens it. The app verifies
      // token_hash only after the user reaches the password form.
      const link = new URL("/reset-password", siteUrl);
      link.searchParams.set("token_hash", tokenHash);
      link.searchParams.set("type", "recovery");
      const delivered = await sendAuthEmail({ to: email, link: link.toString(), kind: "recovery" });
      if (!delivered) console.error("Password recovery email was not accepted by the configured provider.");
    } else if (error) {
      console.error("Supabase could not generate a password recovery token.", { code: error.code ?? "unknown" });
    }

    return NextResponse.json({
      success: true,
      message: "If an account exists for this email, password recovery instructions will be sent if delivery is available.",
    }, { headers: { "Cache-Control": "no-store, private" } });
  } catch {
    return NextResponse.json({ error: "Password recovery request failed." }, { status: 500 });
  }
}
