import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendAuthEmail } from "@/lib/server/resend-auth-email";

const ManagePortalUserSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(["CUSTOMER", "INVESTOR"]).optional(),
  is_active: z.boolean().optional(),
  archive_action: z.enum(["ARCHIVE", "RESTORE"]).optional(),
});

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const params = new URL(request.url).searchParams;
  const role = params.get("role");
  if (role !== "CUSTOMER" && role !== "INVESTOR") {
    return NextResponse.json({ detail: "A valid portal role is required." }, { status: 400 });
  }
  if (role === "INVESTOR" && auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Forbidden." }, { status: 403 });
  }
  let query = auth.supabase
    .from("portal_users")
    .select("id, email, role, full_name, company_name, country, is_active, archived_at, created_at, last_login_at, locked_until")
    .eq("role", role)
    .order("created_at", { ascending: false });
  if (params.get("include_archived") !== "true") query = query.is("archived_at", null);
  const search = params.get("search")?.trim();
  if (search) query = query.or(`email.ilike.%${search}%,full_name.ilike.%${search}%,company_name.ilike.%${search}%`);
  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ detail: "Failed to load portal users." }, { status: 500 });
  }
  const admin = createSupabaseAdminClient();
  const authUsers = new Map<string, { confirmed_at: string | null }>();
  for (let page = 1; ; page += 1) {
    const { data: authPage, error: authError } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (authError) return NextResponse.json({ detail: "Unable to verify invitation status." }, { status: 502 });
    for (const authUser of authPage.users) authUsers.set(authUser.id, { confirmed_at: authUser.confirmed_at ?? null });
    if (authPage.users.length < 1000) break;
  }

  return NextResponse.json({
    data: (data ?? []).map((row) => ({
      ...row,
      invitation_pending: !authUsers.get(row.id)?.confirmed_at,
    })),
  }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function PATCH(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  try {
    const parsed = ManagePortalUserSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid portal user update payload." }, { status: 422 });
    }

    const { user_id, role, is_active, archive_action } = parsed.data;
    const { error } = await auth.supabase.rpc("admin_manage_portal_user", {
      p_user_id: user_id,
      p_role: role ?? null,
      p_is_active: is_active ?? null,
      p_archive_action: archive_action ?? null,
    });

    if (error) {
      return NextResponse.json({ detail: "Unable to update portal user." }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ detail: "Unable to process portal user update." }, { status: 500 });
  }
}


const CreatePortalUserSchema = z.object({
  role: z.enum(["CUSTOMER", "INVESTOR"]),
  email: z.string().trim().email().max(255),
  full_name: z.string().trim().min(1).max(150),
  company_name: z.string().trim().max(200).optional().default(""),
  contact_number: z.string().trim().max(50).optional().default(""),
  country: z.string().trim().max(100).optional().default(""),
});

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN" && (await request.clone().json().catch(() => ({})))?.role === "INVESTOR") {
    return NextResponse.json({ detail: "Only a super administrator can create investor accounts." }, { status: 403 });
  }

  const parsed = CreatePortalUserSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ detail: "Invalid account details." }, { status: 422 });
  const input = parsed.data;
  const email = input.email.toLowerCase();

  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const admin = createSupabaseAdminClient();
  const { data: existing, error: lookupError } = await admin.from("portal_users").select("id").eq("email", email).maybeSingle();
  if (lookupError) return NextResponse.json({ detail: "Unable to verify email availability." }, { status: 500 });
  if (existing) return NextResponse.json({ detail: "An account with this email already exists." }, { status: 409 });

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.edenbounty.org";
  // Create the Auth identity without sending an email. The profile and role must exist
  // before a usable invitation link is generated or exposed to an administrator.
  // generateLink(type=invite) creates the unconfirmed Auth identity and its invitation
  // token without sending email. This avoids creating a user first and then trying to
  // generate a second invite for an identity that already exists.
  const { data: invitation, error: invitationError } = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: {
      data: { full_name: input.full_name },
      redirectTo: new URL("/reset-password", siteUrl).toString(),
    },
  });
  const authUser = invitation?.user;
  const actionLink = invitation?.properties?.action_link;
  if (invitationError || !authUser || !actionLink) {
    const duplicate = /already|registered|exists/i.test(invitationError?.message || "");
    return NextResponse.json({ detail: duplicate ? "An account with this email already exists." : "Supabase could not create the invitation identity." }, { status: duplicate ? 409 : 502 });
  }

  const userId = authUser.id;
  const rollback = async () => {
    await admin.from("portal_users").delete().eq("id", userId);
    await admin.auth.admin.deleteUser(userId);
  };

  const { error: roleError } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { role: input.role },
  });
  if (roleError) {
    await rollback();
    return NextResponse.json({ detail: "Could not assign the portal role; account creation was rolled back." }, { status: 500 });
  }

  const { data: profile, error: profileError } = await admin.from("portal_users").insert({
    id: userId,
    email,
    password_hash: "!supabase-auth-managed",
    auth_provider: "SUPABASE",
    role: input.role,
    full_name: input.full_name,
    company_name: input.company_name || null,
    contact_number: input.contact_number || null,
    country: input.country || null,
    is_active: true,
    failed_login_attempts: 0,
    created_by_admin_id: auth.user.id,
  }).select("id,email,role,full_name,company_name,contact_number,country,is_active,archived_at,last_login_at,locked_until,created_at").single();

  if (profileError || !profile) {
    await rollback();
    const duplicate = profileError?.code === "23505";
    return NextResponse.json({ detail: duplicate ? "An account with this email already exists." : "Portal profile creation failed; the authentication identity was rolled back." }, { status: duplicate ? 409 : 500 });
  }

  // The link is returned only after role metadata and the matching profile exist.
  // Supabase's default email OTP/invite expiry is one hour; project configuration may override it.


  const delivered = await sendAuthEmail({
    to: email,
    name: input.full_name,
    link: actionLink,
    kind: "invite",
  });
  if (!delivered) {
    await rollback();
    return NextResponse.json(
      { detail: "The account was rolled back because the invitation email could not be sent. Verify Resend configuration and try again." },
      { status: 503 },
    );
  }

  return NextResponse.json({
    ...profile,
    invitation: { purpose: "INVITE", delivery: "EMAIL", delivery_status: "SENT", expires_at: null, link: null },
  }, { status: 201, headers: { "Cache-Control": "no-store, private" } });
}
