import { NextResponse } from "next/server";
import { requirePortalUser } from "../../../../../lib/portal-auth";
import { getInvestorOverview } from "./queries";

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  if (!auth.profile?.id) {
    return NextResponse.json({ detail: "Account inactive or unauthorized." }, { status: 403 });
  }

  const { investments, dividends, documents, updates } = await getInvestorOverview(auth.supabase, auth.profile.id);

  if (investments.error || dividends.error || documents.error || updates.error) {
    return NextResponse.json({ detail: "Failed to load investor overview." }, { status: 500 });
  }

  return NextResponse.json({
    data: {
      investments: investments.data ?? [],
      dividends: dividends.data ?? [],
      documents: documents.data ?? [],
      updates: updates.data ?? [],
    },
  });
}
