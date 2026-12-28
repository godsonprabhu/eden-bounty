import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PublishSchema = z.object({ is_published: z.boolean() }).strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator privileges required." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ detail: "A valid announcement ID is required." }, { status: 400 });
  }

  const parsed = PublishSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ detail: "Invalid announcement publication state." }, { status: 422 });
  }

  const isPublished = parsed.data.is_published;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("investor_updates")
    .update({
      is_published: isPublished,
      published_at: isPublished ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .is("investor_id", null)
    .select("id, investor_id, title, body, is_published, published_at, created_at")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ detail: "Failed to update investor announcement." }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ detail: "Investor announcement not found." }, { status: 404 });
  }

  return NextResponse.json({ data }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
