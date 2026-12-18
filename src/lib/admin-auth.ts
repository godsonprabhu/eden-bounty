import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function requireAdminUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: NextResponse.json({ detail: "Authentication required." }, { status: 401 }) };
  }

  const jwtRole = user.app_metadata?.role as string | undefined;
  if (jwtRole !== "ADMIN" && jwtRole !== "SUPER_ADMIN") {
    return { error: NextResponse.json({ detail: "Administrator privileges required." }, { status: 403 }) };
  }

  // Verify live active/non-deleted status in admin_users via RLS (is_admin())
  const { data: adminRecord, error: dbError } = await supabase
    .from("admin_users")
    .select("id, email, first_name, last_name, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (dbError || !adminRecord || !adminRecord.is_active) {
    return { error: NextResponse.json({ detail: "Administrator account inactive or unauthorized." }, { status: 403 }) };
  }

  return { supabase, user, adminRecord };
}
