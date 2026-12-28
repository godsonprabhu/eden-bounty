import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";

export async function PATCH(request: Request) {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ detail: "Invalid request body." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const full_name = typeof input.full_name === "string" ? input.full_name.trim() : "";
  const company_name = typeof input.company_name === "string" ? input.company_name.trim() : "";
  const contact_number = typeof input.contact_number === "string" ? input.contact_number.trim() : "";
  const country = typeof input.country === "string" ? input.country.trim() : "";
  if (!full_name || full_name.length > 150 || company_name.length > 200 || contact_number.length > 50 || country.length > 100) {
    return NextResponse.json({ detail: "Please check the profile fields and their maximum lengths." }, { status: 400 });
  }
  const { error } = await auth.supabase.from("portal_users").update({
    full_name, company_name: company_name || null, contact_number: contact_number || null,
    country: country || null, updated_at: new Date().toISOString(),
  }).eq("id", auth.profile.id);
  if (error) return NextResponse.json({ detail: "Unable to update profile." }, { status: 500 });
  const { data, error: readError } = await auth.supabase.from("portal_users")
    .select("id,email,role,full_name,company_name,contact_number,country,last_login_at")
    .eq("id", auth.profile.id).single();
  if (readError) return NextResponse.json({ detail: "Profile updated but could not reload it." }, { status: 500 });
  return NextResponse.json({ data });
}
