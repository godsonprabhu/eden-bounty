import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendAuthEmail } from "@/lib/server/resend-auth-email";

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const role = (auth.user.app_metadata?.role as string | undefined) || "";
  if (role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator access required." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const includeInactive = searchParams.get("include_inactive") === "true";

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("admin_users")
    .select("id, email, first_name, last_name, is_active, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (!includeInactive) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ detail: "Failed to load administrators." }, { status: 500 });
  }

  const adminUsers = data ?? [];
  const adminIds = adminUsers.map((row) => row.id as string);
  const rolesByAdminId = new Map<string, string[]>();

  if (adminIds.length > 0) {
    const { data: roleRows, error: rolesError } = await admin
      .from("admin_user_roles")
      .select("admin_user_id, role_id")
      .in("admin_user_id", adminIds);

    if (rolesError) {
      return NextResponse.json({ detail: "Failed to load administrator roles." }, { status: 500 });
    }

    for (const r of roleRows ?? []) {
      const list = rolesByAdminId.get(r.admin_user_id) ?? [];
      list.push(r.role_id);
      rolesByAdminId.set(r.admin_user_id, list);
    }
  }

  const rows = adminUsers.map((row) => ({
    id: row.id,
    email: row.email,
    first_name: row.first_name,
    last_name: row.last_name,
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
    roles: rolesByAdminId.get(row.id as string) ?? [],
  }));

  return NextResponse.json({ data: rows });
}

import { z } from "zod";

const CreateAdminSchema = z
  .object({
    email: z.string().email(),
    first_name: z.string().trim().min(1).max(100),
    last_name: z.string().trim().min(1).max(100),
    password: z.string().min(12),
    role: z.enum(["ADMIN", "SUPER_ADMIN"]).optional(),
  })
  .strict();

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const callerRole = (auth.user.app_metadata?.role as string | undefined) || "";
  if (callerRole !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator access required." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateAdminSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ detail: "Invalid administrator payload." }, { status: 422 });
  }

  const { email, first_name, last_name, password, role } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();
  const assignedRole = role ?? "ADMIN";

  const admin = createSupabaseAdminClient();
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email: normalizedEmail,
    password,
    email_confirm: true,
    app_metadata: { role: assignedRole },
  });

  if (authErr || !created.user) {
    const status = authErr?.message?.toLowerCase().includes("already") ? 409 : 400;
    return NextResponse.json({ detail: authErr?.message || "Unable to create Auth user." }, { status });
  }

  const { data: inserted, error: dbErr } = await admin
    .from("admin_users")
    .insert({
      id: created.user.id,
      email: normalizedEmail,
      password_hash: "supabase-auth",
      first_name,
      last_name,
      is_active: true,
    })
    .select("id, email, first_name, last_name, is_active, created_at, updated_at")
    .single();

  if (dbErr) {
    await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
    return NextResponse.json({ detail: "Failed to create administrator record." }, { status: 500 });
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.edenbounty.org";
  const { data: recovery, error: recoveryError } = await admin.auth.admin.generateLink({
    type: "recovery",
    email: normalizedEmail,
    options: { redirectTo: new URL("/reset-password", siteUrl).toString() },
  });
  const delivered = !recoveryError && !!recovery?.properties?.action_link && await sendAuthEmail({
    to: normalizedEmail,
    name: `${first_name} ${last_name}`,
    link: recovery.properties.action_link,
    kind: "admin-created",
  });

  if (!delivered) {
    await admin.from("admin_users").delete().eq("id", created.user.id);
    await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
    return NextResponse.json(
      { detail: "Administrator creation was rolled back because the account email could not be sent. Verify Resend configuration and retry." },
      { status: 503 },
    );
  }

  return NextResponse.json({ data: inserted, email_delivery: "ACCEPTED" }, { status: 201 });
}

const UpdateAdminSchema = z
  .object({
    id: z.string().uuid(),
    first_name: z.string().trim().min(1).max(100).optional(),
    last_name: z.string().trim().min(1).max(100).optional(),
    is_active: z.boolean().optional(),
    role: z.enum(["ADMIN", "SUPER_ADMIN"]).optional(),
  })
  .strict();

export async function PATCH(request: Request) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const callerRole = (auth.user.app_metadata?.role as string | undefined) || "";
  if (callerRole !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator access required." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = UpdateAdminSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ detail: "Invalid administrator update payload." }, { status: 422 });
  }

  const { id, role, is_active, first_name, last_name } = parsed.data;
  if (id === auth.user.id && is_active === false) {
    return NextResponse.json({ detail: "Cannot deactivate your own account." }, { status: 400 });
  }
  if (id === auth.user.id && role && role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Cannot downgrade your own role." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const dbUpdates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (first_name !== undefined) dbUpdates.first_name = first_name;
  if (last_name !== undefined) dbUpdates.last_name = last_name;
  if (is_active !== undefined) dbUpdates.is_active = is_active;

  const { data: updated, error: dbErr } = await admin
    .from("admin_users")
    .update(dbUpdates)
    .eq("id", id)
    .select("id, email, first_name, last_name, is_active, created_at, updated_at")
    .single();

  if (dbErr || !updated) {
    return NextResponse.json({ detail: "Failed to update administrator." }, { status: 400 });
  }

  if (role !== undefined || is_active !== undefined) {
    const authUpdates: { app_metadata?: { role: string }; ban_duration?: string } = {};
    if (role !== undefined) authUpdates.app_metadata = { role };
    if (is_active !== undefined) authUpdates.ban_duration = is_active ? "none" : "876000h";
    const { error: authErr } = await admin.auth.admin.updateUserById(id, authUpdates);
    if (authErr) {
      return NextResponse.json({ detail: "Updated DB but failed to sync Auth user." }, { status: 500 });
    }
  }

  if (is_active === false) {
    await admin.from("security_monitor_events").insert({
      event_type: "SESSION_REVOKED",
      actor_id: id,
      actor_email: updated.email,
      role: role ?? "ADMIN",
      metadata: { scope: "administrator_deactivated_auth_ban", initiated_by: auth.user.id },
    });
  }

  return NextResponse.json({ data: updated });
}
