import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const role = user.app_metadata?.role as string | undefined;
  if (role === "CUSTOMER" || role === "INVESTOR") {
    const { data: profile, error: profileError } = await supabase
      .from("portal_users")
      .select("id,email,role,full_name,company_name,contact_number,country,is_active,archived_at")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError || !profile || profile.role !== role || !profile.is_active || profile.archived_at) {
      await supabase.auth.signOut();
      return NextResponse.json({ error: "Portal account inactive or unavailable." }, { status: 403 });
    }
    return NextResponse.json({ user: { ...profile, role } }, { headers: { "Cache-Control": "no-store" } });
  }

  if (role === "ADMIN" || role === "SUPER_ADMIN") {
    const { data: adminProfile, error: adminError } = await supabase
      .from("admin_users").select("id,email,first_name,last_name,is_active").eq("id", user.id).maybeSingle();
    if (adminError || !adminProfile || !adminProfile.is_active) {
      await supabase.auth.signOut();
      return NextResponse.json({ error: "Administrator account inactive or unavailable." }, { status: 403 });
    }
    return NextResponse.json({ user: { id: user.id, email: user.email, role } }, { headers: { "Cache-Control": "no-store" } });
  }

  await supabase.auth.signOut();
  return NextResponse.json({ error: "Account role is invalid." }, { status: 403 });
}
