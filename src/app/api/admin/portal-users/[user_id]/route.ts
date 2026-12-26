import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const ProfileUpdate = z.object({
  full_name: z.string().trim().min(1).max(150).optional(),
  company_name: z.string().trim().max(200).nullable().optional(),
  contact_number: z.string().trim().max(50).nullable().optional(),
  country: z.string().trim().max(100).nullable().optional(),
  is_active: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one field is required.");

type Context = { params: Promise<{ user_id: string }> };

type DivisionRow = { id: string; code: string; name: string };
type HasDivisionId = { division_id: string | null };

async function attachDivision<T extends HasDivisionId>(rows: T[], admin: ReturnType<typeof createSupabaseAdminClient>) {
  return Promise.all(rows.map(async (row) => {
    if (!row.division_id) return { ...row, division: null };
    const { data: division } = await admin.from("divisions").select("id,code,name").eq("id", row.division_id).maybeSingle();
    const fallback: DivisionRow = { id: row.division_id, code: row.division_id, name: row.division_id };
    return { ...row, division: division ?? fallback };
  }));
}

function validUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function GET(_request: Request, context: Context) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  const { user_id } = await context.params;
  if (!validUuid(user_id)) return NextResponse.json({ detail: "Invalid account id." }, { status: 400 });

  const admin = createSupabaseAdminClient();
  const { data: user, error } = await admin.from("portal_users")
    .select("id,email,role,full_name,company_name,contact_number,country,is_active,archived_at,created_at,last_login_at,locked_until")
    .eq("id", user_id).maybeSingle();
  if (error) return NextResponse.json({ detail: "Unable to load account." }, { status: 500 });
  if (!user) return NextResponse.json({ detail: "Account not found." }, { status: 404 });
  if (user.role === "INVESTOR" && auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Forbidden." }, { status: 403 });
  }

  const [authUserResult, ordersResult, enquiriesResult, investmentsResult, documentsResult, tokensResult] = await Promise.all([
    admin.auth.admin.getUserById(user_id),
    user.role === "CUSTOMER"
      ? admin.from("orders").select("id,reference_number,division_id,product_description,quantity,unit_of_measurement,total_amount,currency,status,created_at,updated_at").eq("customer_id", user_id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    user.role === "CUSTOMER"
      ? admin.from("enquiries").select("id,reference_number,company_name,product_focus,status,created_at").eq("customer_id", user_id).is("deleted_at", null).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    user.role === "INVESTOR"
      ? admin.from("investments").select("id,reference_number,division_id,amount,currency,invested_on,status,summary,created_at").eq("investor_id", user_id).order("invested_on", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    user.role === "INVESTOR"
      ? admin.from("investor_documents").select("id,title,category,original_filename,content_type,size_bytes,is_published,published_at,created_at").eq("investor_id", user_id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    admin.from("portal_auth_tokens").select("purpose,created_at,expires_at,used_at,revoked_at").eq("portal_user_id", user_id).is("used_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1),
  ]);

  if ([ordersResult, enquiriesResult, investmentsResult, documentsResult, tokensResult].some((result) => result.error)) {
    return NextResponse.json({ detail: "Unable to load account history." }, { status: 500 });
  }

  const authUser = authUserResult.data.user;
  const invitationPending = !!authUser && !authUser.email_confirmed_at && !authUser.confirmed_at;
  const activeToken = tokensResult.data?.[0];
  const [orders, enquiries, investments, documents] = await Promise.all([
    attachDivision(ordersResult.data ?? [], admin),
    Promise.resolve(enquiriesResult.data ?? []),
    attachDivision(investmentsResult.data ?? [], admin),
    Promise.resolve(documentsResult.data ?? []),
  ]);

  return NextResponse.json({
    ...user,
    invitation_pending: invitationPending,
    active_link: activeToken ? { purpose: activeToken.purpose, created_at: activeToken.created_at, expires_at: activeToken.expires_at } : null,
    reset_requested_at: null,
    last_link_email: null,
    orders,
    enquiries,
    investments,
    documents,
  }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function PATCH(request: Request, context: Context) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  const { user_id } = await context.params;
  if (!validUuid(user_id)) return NextResponse.json({ detail: "Invalid account id." }, { status: 400 });

  const parsed = ProfileUpdate.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ detail: "Invalid account update." }, { status: 422 });

  const admin = createSupabaseAdminClient();
  const { data: current, error: lookupError } = await admin.from("portal_users")
    .select("id,email,role,full_name,company_name,contact_number,country,is_active,archived_at")
    .eq("id", user_id).maybeSingle();
  if (lookupError) return NextResponse.json({ detail: "Unable to verify account." }, { status: 500 });
  if (!current) return NextResponse.json({ detail: "Account not found." }, { status: 404 });
  if (current.role === "INVESTOR" && auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Forbidden." }, { status: 403 });
  }
  if (current.archived_at) return NextResponse.json({ detail: "Restore the account before editing it." }, { status: 409 });

  const { is_active, ...profileFields } = parsed.data;
  const updates = Object.fromEntries(Object.entries(profileFields).map(([key, value]) => [key, value === "" ? null : value]));
  const { data: updated, error } = await admin.from("portal_users").update({
    ...updates,
    ...(is_active === undefined ? {} : { is_active }),
    updated_at: new Date().toISOString(),
  }).eq("id", user_id).select("id,email,role,full_name,company_name,contact_number,country,is_active,archived_at").single();
  if (error || !updated) return NextResponse.json({ detail: "Unable to update account." }, { status: 500 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    actor_admin_id: auth.user.id,
    actor_email: auth.user.email ?? null,
    action: is_active === undefined ? "PORTAL_USER_UPDATED" : is_active ? "PORTAL_USER_ACTIVATED" : "PORTAL_USER_DEACTIVATED",
    entity_table: "portal_users",
    entity_id: user_id,
    old_state: current,
    new_state: updated,
  });
  if (auditError) return NextResponse.json({ detail: "Account was updated but audit logging failed. Contact support before retrying." }, { status: 500 });

  if (is_active === false) {
    await admin.auth.admin.updateUserById(user_id, { ban_duration: "876000h" });
  } else if (is_active === true) {
    await admin.auth.admin.updateUserById(user_id, { ban_duration: "none" });
  }
  return NextResponse.json({ success: true, data: updated }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(_request: Request, context: Context) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  const { user_id } = await context.params;
  if (!validUuid(user_id)) return NextResponse.json({ detail: "Invalid account id." }, { status: 400 });
  const admin = createSupabaseAdminClient();
  const { data: user, error } = await admin.from("portal_users").select("id,email,role,archived_at").eq("id", user_id).maybeSingle();
  if (error) return NextResponse.json({ detail: "Unable to verify account." }, { status: 500 });
  if (!user) return NextResponse.json({ detail: "Account not found." }, { status: 404 });
  if (user.role !== "INVESTOR" || auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Permanent deletion is restricted to super administrators managing archived investors." }, { status: 403 });
  }
  if (!user.archived_at) return NextResponse.json({ detail: "Archive the investor before permanent deletion." }, { status: 409 });

  const checks = await Promise.all([
    admin.from("investments").select("id", { count: "exact", head: true }).eq("investor_id", user_id),
    admin.from("investor_documents").select("id", { count: "exact", head: true }).eq("investor_id", user_id),
    admin.from("investor_kit_documents").select("id", { count: "exact", head: true }).eq("investor_id", user_id),
    admin.from("investor_dividends").select("id", { count: "exact", head: true }).eq("investor_id", user_id),
    admin.from("investor_updates").select("id", { count: "exact", head: true }).eq("investor_id", user_id),
    admin.from("investor_comments").select("id", { count: "exact", head: true }).eq("investor_id", user_id),
  ]);
  if (checks.some((result) => result.error)) return NextResponse.json({ detail: "Unable to verify historical records; deletion was blocked." }, { status: 500 });
  if (checks.some((result) => (result.count ?? 0) > 0)) {
    return NextResponse.json({ detail: "This investor has historical or protected records and cannot be permanently deleted. Keep the account archived." }, { status: 409 });
  }

  const { error: authDeleteError } = await admin.auth.admin.deleteUser(user_id);
  if (authDeleteError) return NextResponse.json({ detail: "Unable to delete the authentication identity." }, { status: 500 });
  const { error: profileDeleteError } = await admin.from("portal_users").delete().eq("id", user_id);
  if (profileDeleteError) return NextResponse.json({ detail: "Authentication identity deleted but profile cleanup failed. Immediate database repair is required." }, { status: 500 });
  return NextResponse.json({ success: true });
}
