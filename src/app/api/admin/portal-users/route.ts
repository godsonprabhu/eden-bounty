import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";

const ManagePortalUserSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(["CUSTOMER", "INVESTOR"]).optional(),
  is_active: z.boolean().optional(),
  archive_action: z.enum(["ARCHIVE", "RESTORE"]).optional(),
});

export async function GET() {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const { data, error } = await auth.supabase
    .from("portal_users")
    .select("id, email, role, full_name, company_name, country, is_active, archived_at, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: "Failed to load portal users." }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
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
