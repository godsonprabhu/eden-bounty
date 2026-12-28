import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PatchEnquirySchema = z.object({
  status: z.enum(["NEW", "IN_REVIEW", "QUOTED", "WON", "LOST", "CLOSED"]).optional(),
  assigned_admin_id: z.string().uuid().nullable().optional(),
  internal_notes: z.string().max(4000).nullable().optional(),
}).strict();

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ detail: "Invalid enquiry ID." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: enquiry, error } = await admin.from("enquiries").select("*").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ detail: "Failed to load enquiry dossier." }, { status: 500 });
  if (!enquiry) return NextResponse.json({ detail: "Enquiry not found." }, { status: 404 });

  const divisionIds = [enquiry.initial_division_id, enquiry.current_division_id].filter((v): v is string => typeof v === "string");
  const [divisionsResult, assignmentsResult, statusResult, notesResult] = await Promise.all([
    divisionIds.length
      ? admin.from("divisions").select("id,code,name,accent_color").in("id", divisionIds)
      : Promise.resolve({ data: [], error: null }),
    admin.from("enquiry_assignments").select("*").eq("enquiry_id", id).order("assigned_at", { ascending: false }),
    admin.from("enquiry_status_history").select("*").eq("enquiry_id", id).order("created_at", { ascending: false }),
    admin.from("enquiry_notes").select("*").eq("enquiry_id", id).order("created_at", { ascending: false }),
  ]);

  // Keep the dossier usable even when optional history tables have no rows.
  // A failed optional history query is surfaced rather than silently rendering partial history.
  if ([divisionsResult, assignmentsResult, statusResult, notesResult].some((result) => result.error)) {
    return NextResponse.json({ detail: "The enquiry exists, but its dossier history could not be loaded." }, { status: 500 });
  }

  const divisions = divisionsResult.data ?? [];
  const fallbackDivision = { id: "", code: "", name: "Unassigned" };
  const initialDivision = divisions.find((d) => d.id === enquiry.initial_division_id) ?? fallbackDivision;
  const currentDivision = divisions.find((d) => d.id === enquiry.current_division_id) ?? fallbackDivision;

  return NextResponse.json({
    data: {
      ...enquiry,
      initial_division: initialDivision,
      current_division: currentDivision,
      assigned_admin: null,
      assignments: assignmentsResult.data ?? [],
      status_history: statusResult.data ?? [],
      notes: notesResult.data ?? [],
    },
  }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ detail: "Invalid enquiry ID." }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  const parsed = PatchEnquirySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ detail: "Invalid enquiry update payload." }, { status: 422 });

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("enquiries")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id).select().single();
  if (error) return NextResponse.json({ detail: "Failed to update enquiry." }, { status: 400 });
  return NextResponse.json({ data });
}
