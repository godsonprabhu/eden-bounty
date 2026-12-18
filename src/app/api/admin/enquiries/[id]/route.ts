import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PatchEnquirySchema = z
  .object({
    status: z.enum(["NEW", "IN_REVIEW", "QUOTED", "WON", "LOST", "CLOSED"]).optional(),
    assigned_admin_id: z.string().uuid().nullable().optional(),
    internal_notes: z.string().max(4000).nullable().optional(),
  })
  .strict();

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("enquiries").select("*").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ detail: "Failed to load enquiry." }, { status: 500 });
  if (!data) return NextResponse.json({ detail: "Enquiry not found." }, { status: 404 });

  return NextResponse.json({ data });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = PatchEnquirySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ detail: "Invalid enquiry update payload." }, { status: 422 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("enquiries")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();

  if (error) return NextResponse.json({ detail: "Failed to update enquiry." }, { status: 400 });
  return NextResponse.json({ data });
}
