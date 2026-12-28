import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendAuthEmail } from "@/lib/server/resend-auth-email";
import { SITE_URL } from "@/config/site-url";

export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH !== "true") {
    return NextResponse.json(
      { error: "Supabase Auth is not enabled in this environment." },
      { status: 503 }
    );
  }

  try {
    const body: unknown = await request.json();
    const email =
      body && typeof body === "object" && "email" in body && typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${SITE_URL}/reset-password` },
    });

    // Do not email Supabase's /auth/v1/verify action_link. Email security scanners
    // can prefetch that URL and consume its one-time OTP before the recipient opens it.
    // Deliver the hashed OTP to our own page instead; verifyOtp consumes it only after
    // the user loads the reset form and submits the browser-side verification request.
    const tokenHash = data?.properties?.hashed_token;
    if (!error && tokenHash) {
      const resetUrl = new URL("/reset-password", SITE_URL);
      resetUrl.searchParams.set("token_hash", tokenHash);
      resetUrl.searchParams.set("type", "recovery");
      const delivered = await sendAuthEmail({
        to: email,
        link: resetUrl.toString(),
        kind: "recovery",
      });
      if (!delivered) {
        console.error("Password recovery email was not accepted by the configured provider.");
      }
    } else if (error) {
      // Keep the response generic so callers cannot enumerate registered accounts.
      console.error("Supabase could not generate a password recovery token.");
    }

    return NextResponse.json(
      {
        success: true,
        message:
          "If an account exists for this email, password recovery instructions will be sent if delivery is available.",
      },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch {
    return NextResponse.json({ error: "Password recovery request failed." }, { status: 500 });
  }
}
