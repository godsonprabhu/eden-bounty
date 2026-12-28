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
    const body = await request.json();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${SITE_URL}/reset-password` },
    });
    if (!error && data?.properties?.action_link) {
      const delivered = await sendAuthEmail({ to: email, link: data.properties.action_link, kind: "recovery" });
      if (!delivered) console.error("Password recovery email was not accepted by the configured provider.");
    }

    // Generic response to prevent account enumeration
    return NextResponse.json({
      success: true,
      message: "If an account exists for this email, password recovery instructions will be sent if delivery is available.",
    });
  } catch {
    return NextResponse.json({ error: "Password recovery request failed." }, { status: 500 });
  }
}
