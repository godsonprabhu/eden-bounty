import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const MarkReadSchema = z.object({
  id: z.string().uuid().optional(),
  mark_all: z.boolean().optional(),
});

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("communication_notifications")
    .select("id, conversation_id, message_id, notification_type, is_read, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ detail: "Failed to load notifications." }, { status: 500 });
  }

  const items = data ?? [];
  const unread_count = items.filter((n) => !n.is_read).length;
  return NextResponse.json({ notifications: items, unread_count });
}

export async function PATCH(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }

  const parsed = MarkReadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || (!parsed.data.id && !parsed.data.mark_all)) {
    return NextResponse.json({ detail: "Invalid notification payload." }, { status: 422 });
  }

  let query = supabase
    .from("communication_notifications")
    .update({ is_read: true })
    .eq("user_id", user.id);

  if (parsed.data.id) {
    query = query.eq("id", parsed.data.id);
  } else {
    query = query.eq("is_read", false);
  }

  const { data: updated, error } = await query.select("id");
  if (error) {
    return NextResponse.json({ detail: "Failed to update notifications." }, { status: 500 });
  }
  if (parsed.data.id && (!updated || updated.length === 0)) {
    return NextResponse.json({ detail: "Notification not found." }, { status: 404 });
  }
  return NextResponse.json({ success: true, updated_count: updated?.length ?? 0 });
}
