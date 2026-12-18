import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

    const supabase = await createSupabaseServerClient();
    const origin = new URL(request.url).origin;
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/reset-password`,
    });

    // Generic response to prevent account enumeration
    return NextResponse.json({
      success: true,
      message: "If an account exists for this email, a password reset link has been sent.",
    });
  } catch {
    return NextResponse.json({ error: "Password recovery request failed." }, { status: 500 });
  }
}
