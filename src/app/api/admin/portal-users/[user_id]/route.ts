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
  role: z.enum(["CUSTOMER", "INVESTOR"]).optional(),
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

  const { is_active, role, ...profileFields } = parsed.data;
  const updates = Object.fromEntries(Object.entries(profileFields).map(([key, value]) => [key, value === "" ? null : value]));
  const { data: updated, error } = await admin.from("portal_users").update({
    ...updates,
    updated_at: new Date().toISOString(),
  }).eq("id", user_id).select("id,email,role,full_name,company_name,contact_number,country,is_active,archived_at").single();
  if (error || !updated) return NextResponse.json({ detail: "Unable to update account." }, { status: 500 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    actor_admin_id: auth.user.id,
    actor_email: auth.user.email ?? null,
    action: "PORTAL_USER_UPDATED",
    entity_table: "portal_users",
    entity_id: user_id,
    old_state: current,
    new_state: updated,
  });
  if (auditError) return NextResponse.json({ detail: "Account was updated but audit logging failed. Contact support before retrying." }, { status: 500 });

  if (is_active !== undefined || role !== undefined) {
    const { error: statusError } = await auth.supabase.rpc("admin_manage_portal_user", {
      p_user_id: user_id,
      p_role: role ?? null,
      p_is_active: is_active,
      p_archive_action: null,
    });
    if (statusError) {
      return NextResponse.json({ detail: "Profile details were saved, but account status could not be changed." }, { status: 500 });
    }

    const authUpdate: { app_metadata?: { role: string }; ban_duration?: string } = {};
    if (role !== undefined) authUpdate.app_metadata = { role };
    if (is_active !== undefined) authUpdate.ban_duration = is_active ? "none" : "876000h";
    const { error: authError } = await admin.auth.admin.updateUserById(user_id, authUpdate);
    if (authError) {
      const { error: rollbackError } = await auth.supabase.rpc("admin_manage_portal_user", {
        p_user_id: user_id,
        p_role: role === undefined ? null : current.role,
        p_is_active: is_active === undefined ? null : !is_active,
        p_archive_action: null,
      });
      if (rollbackError) {
        return NextResponse.json({ detail: "Auth status update failed and database rollback failed. Keep the account blocked and reconcile its status before use." }, { status: 500 });
      }
      return NextResponse.json({ detail: "Account status change was rolled back because Supabase Auth could not update the session restriction." }, { status: 502 });
    }

    if (is_active === false) {
      const { error: monitoringError } = await admin.from("security_monitor_events").insert({
        event_type: "ACCOUNT_ACCESS_BLOCKED",
        actor_id: user_id,
        actor_email: current.email,
        role: role ?? current.role,
        metadata: {
          scope: "account_deactivation_auth_ban",
          initiated_by: auth.user.id,
          auth_ban_confirmed: true,
        },
      });
      if (monitoringError) {
        return NextResponse.json({
          detail: "Account was deactivated and Auth restriction was applied, but the security event could not be recorded. Monitoring requires reconciliation.",
        }, { status: 503, headers: { "Cache-Control": "no-store, private" } });
      }
    }
  }
  return NextResponse.json({ success: true, data: { ...updated, ...(is_active === undefined ? {} : { is_active }), ...(role === undefined ? {} : { role }) } }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(_request: Request, context: Context) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  const { user_id } = await context.params;
  if (!validUuid(user_id)) return NextResponse.json({ detail: "Invalid account id." }, { status: 400 });

  const admin = createSupabaseAdminClient();
  const { data: user, error } = await admin.from("portal_users")
    .select("id,role,archived_at").eq("id", user_id).maybeSingle();
  if (error) return NextResponse.json({ detail: "Unable to verify account." }, { status: 500 });
  if (!user) return NextResponse.json({ detail: "Account not found." }, { status: 404 });
  if (user.role !== "INVESTOR" || auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Permanent deletion is restricted to super administrators managing archived investors." }, { status: 403 });
  }
  if (!user.archived_at) return NextResponse.json({ detail: "Archive the investor before requesting permanent deletion." }, { status: 409 });

  // Deliberately fail closed until Auth identity removal and all historical foreign-key
  // dependencies can be deleted in one database transaction with an auditable recovery path.
  return NextResponse.json({
    detail: "Permanent deletion is temporarily disabled to protect historical investor records. Keep this account archived.",
  }, { status: 501 });
}
