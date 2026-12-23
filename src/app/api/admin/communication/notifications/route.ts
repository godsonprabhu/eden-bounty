import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const MarkReadSchema = z.object({
  id: z.string().uuid().optional(),
  mark_all: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("communication_notifications")
    .select("id, conversation_id, message_id, notification_type, is_read, created_at")
    .is("user_id", null)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ detail: "Failed to load admin notifications." }, { status: 500 });
  }

  const items = data ?? [];
  const unread_count = items.filter((n) => !n.is_read).length;
  return NextResponse.json({ notifications: items, unread_count });
}

export async function PATCH(request: Request) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const parsed = MarkReadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || (!parsed.data.id && !parsed.data.mark_all)) {
    return NextResponse.json({ detail: "Invalid notification payload." }, { status: 422 });
  }

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("communication_notifications")
    .update({ is_read: true })
    .is("user_id", null);

  if (parsed.data.id) {
    query = query.eq("id", parsed.data.id);
  } else {
    query = query.eq("is_read", false);
  }

  const { error } = await query;
  if (error) {
    return NextResponse.json({ detail: "Failed to update notifications." }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
