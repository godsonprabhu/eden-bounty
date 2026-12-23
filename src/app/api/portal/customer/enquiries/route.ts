import { NextResponse } from "next/server";
import { requirePortalUser } from "../../../../../lib/portal-auth";
import { getCustomerEnquiries } from "./queries";

export async function GET() {
  const auth = await requirePortalUser("CUSTOMER");
  if ("error" in auth) return auth.error;

  if (!auth.profile?.id) {
    return NextResponse.json({ detail: "Account inactive or unauthorized." }, { status: 403 });
  }

  const { data, error } = await getCustomerEnquiries(auth.supabase, auth.profile.id);

  if (error) {
    return NextResponse.json({ detail: "Failed to load enquiries." }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
}
