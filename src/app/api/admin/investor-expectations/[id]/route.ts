import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const UpdateSchema = z.object({
  review_status: z.enum(["SUBMITTED", "UNDER_REVIEW", "REVIEWED", "ACCEPTED", "DECLINED"]).optional(),
  management_response: z.string().trim().max(5000).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator privileges required." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ detail: "A valid expectation ID is required." }, { status: 400 });
  }
  const parsed = UpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ detail: "Invalid expectation review." }, { status: 422 });

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("investor_expectations")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) return NextResponse.json({ detail: "Unable to save expectation review." }, { status: 500 });
  if (!data) return NextResponse.json({ detail: "Investor expectation not found." }, { status: 404 });
  return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store, private" } });
}
