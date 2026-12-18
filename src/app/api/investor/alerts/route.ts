import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, publications, consent } = body;

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json({ error: "Please provide a valid email address." }, { status: 422 });
    }

    if (!consent) {
      return NextResponse.json({ error: "Consent to the Privacy Notice is required." }, { status: 400 });
    }

    const pubArray = Array.isArray(publications) ? publications : [];
    const normalizedEmail = email.trim().toLowerCase();
    const payload = {
      email: normalizedEmail,
      disclosure: pubArray.includes("disclosure"),
      financial_statement: pubArray.includes("financial_statement"),
      annual_report: pubArray.includes("annual_report"),
      announcements: pubArray.includes("announcements"),
      consent: Boolean(consent),
      updated_at: new Date().toISOString(),
    };

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("investor_alert_preferences")
      .upsert(payload, { onConflict: "email" })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: "Failed to update alert preferences." }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: `Alert preferences saved successfully for ${normalizedEmail}.`,
      data,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Unable to process subscription.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user?.email) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("investor_alert_preferences")
      .select("*")
      .eq("email", user.email.toLowerCase())
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Failed to fetch preferences" }, { status: 500 });
    }

    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ error: "Failed to fetch preferences" }, { status: 500 });
  }
}
