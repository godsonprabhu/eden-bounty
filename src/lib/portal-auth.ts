import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function requirePortalUser(expectedRole: "CUSTOMER" | "INVESTOR") {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: NextResponse.json({ detail: "Authentication required." }, { status: 401 }) };
  }

  const jwtRole = user.app_metadata?.role as string | undefined;
  if (jwtRole !== expectedRole) {
    return { error: NextResponse.json({ detail: "Forbidden." }, { status: 403 }) };
  }

  // Verify live active/non-archived status via RLS (portal_users_self_read)
  const { data: profile, error: profError } = await supabase
    .from("portal_users")
    .select("id, email, role, full_name, company_name")
    .eq("id", user.id)
    .maybeSingle();

  if (profError || !profile || profile.role !== expectedRole) {
    return { error: NextResponse.json({ detail: "Account inactive or unauthorized." }, { status: 403 }) };
  }

  return { supabase, user, profile };
}
