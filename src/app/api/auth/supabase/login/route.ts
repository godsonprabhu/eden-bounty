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
    const password = typeof body?.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.user) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const role = data.user.app_metadata?.role as string | undefined;
    const allowedRoles = ["ADMIN", "SUPER_ADMIN", "CUSTOMER", "INVESTOR"];
    if (!role || !allowedRoles.includes(role)) {
      await supabase.auth.signOut();
      return NextResponse.json({ error: "This account does not have a valid portal role." }, { status: 403 });
    }

    if (role === "CUSTOMER" || role === "INVESTOR") {
      const { data: profile, error: profileError } = await supabase
        .from("portal_users")
        .select("id,role,is_active,archived_at")
        .eq("id", data.user.id)
        .maybeSingle();
      if (profileError || !profile || profile.role !== role || !profile.is_active || profile.archived_at) {
        await supabase.auth.signOut();
        return NextResponse.json({ error: "This portal account is inactive or unavailable." }, { status: 403 });
      }
    } else {
      const { data: adminProfile, error: adminError } = await supabase
        .from("admin_users")
        .select("id,is_active")
        .eq("id", data.user.id)
        .maybeSingle();
      if (adminError || !adminProfile || !adminProfile.is_active) {
        await supabase.auth.signOut();
        return NextResponse.json({ error: "This administrator account is inactive or unavailable." }, { status: 403 });
      }
    }

    const redirectTo =
      role === "ADMIN" || role === "SUPER_ADMIN"
        ? "/admin"
        : role === "INVESTOR"
          ? "/investors/portal"
          : "/account";

    return NextResponse.json({
      success: true,
      user: {
        id: data.user.id,
        email: data.user.email,
        role,
      },
      redirectTo,
    });
  } catch {
    return NextResponse.json(
      { error: "Authentication request failed." },
      { status: 500 }
    );
  }
}
