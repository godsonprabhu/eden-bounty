import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import {
  upsertInvestorAlertPreferences,
  getInvestorAlertPreferences,
} from "./queries";

export async function POST(request: Request) {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  try {
    const body = await request.json();
    const { publications, consent } = body;

    if (!consent) {
      return NextResponse.json({ error: "Consent to the Privacy Notice is required." }, { status: 400 });
    }

    const investorId = auth.profile.id;
    const email = String(auth.profile.email ?? "").trim().toLowerCase();

    const { data, error } = await upsertInvestorAlertPreferences(auth.supabase, investorId, {
      email,
      publications,
      consent,
    });

    if (error) {
      return NextResponse.json({ error: "Failed to update alert preferences." }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: `Alert preferences saved successfully for ${email}.`,
      data,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Unable to process subscription.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  try {
    const investorId = auth.profile.id;
    const { data, error } = await getInvestorAlertPreferences(auth.supabase, investorId);

    if (error) {
      return NextResponse.json({ error: "Failed to fetch preferences" }, { status: 500 });
    }

    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ error: "Failed to fetch preferences" }, { status: 500 });
  }
}
