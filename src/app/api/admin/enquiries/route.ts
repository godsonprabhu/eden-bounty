import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";

const UpdateEnquirySchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["NEW", "IN_REVIEW", "QUOTED", "CONVERTED", "CLOSED"]).optional(),
  assigned_admin_id: z.string().uuid().nullable().optional(),
});

export async function GET() {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const { data, error } = await auth.supabase
    .from("enquiries")
    .select("id, reference_number, full_name, company_name, business_email, country, current_division_id, product_focus, status, assigned_admin_id, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ detail: "Failed to load enquiries." }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
}

export async function PATCH(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  try {
    const parsed = UpdateEnquirySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid enquiry update payload." }, { status: 422 });
    }

    const { id, ...updates } = parsed.data;
    const { data, error } = await auth.supabase
      .from("enquiries")
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("id, reference_number, status, assigned_admin_id")
      .single();

    if (error) {
      return NextResponse.json({ detail: "Unable to update enquiry." }, { status: 400 });
    }
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ detail: "Unable to process enquiry update." }, { status: 500 });
  }
}
