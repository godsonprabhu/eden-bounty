import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PatchConversationSchema = z.object({
  status: z.enum(["OPEN", "PENDING", "REPLIED", "RESOLVED", "CLOSED"]).optional(),
  assigned_admin_id: z.string().uuid().nullable().optional(),
});

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const admin = createSupabaseAdminClient();

  const { data: conversation, error: convErr } = await admin
    .from("conversations")
    .select("id, user_id, subject, channel, status, assigned_admin_id, created_at, updated_at, resolved_at")
    .eq("id", id)
    .maybeSingle();

  if (convErr || !conversation) {
    return NextResponse.json({ detail: "Conversation not found." }, { status: 404 });
  }

  const { data: messages, error: msgErr } = await admin
    .from("conversation_messages")
    .select("id, conversation_id, sender_id, sender_type, message_body, message_type, is_internal_only, is_read, created_at")
    .eq("conversation_id", id)
    .order("created_at", { ascending: true });

  if (msgErr) {
    return NextResponse.json({ detail: "Failed to load messages." }, { status: 500 });
  }

  return NextResponse.json({ conversation, messages: messages ?? [] });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const parsed = PatchConversationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ detail: "Invalid update payload." }, { status: 422 });
  }

  const admin = createSupabaseAdminClient();
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.status !== undefined) {
    updates.status = parsed.data.status;
    updates.resolved_at = parsed.data.status === "RESOLVED" || parsed.data.status === "CLOSED" ? new Date().toISOString() : null;
  }
  if (parsed.data.assigned_admin_id !== undefined) {
    updates.assigned_admin_id = parsed.data.assigned_admin_id;
  }

  const { data, error } = await admin
    .from("conversations")
    .update(updates)
    .eq("id", id)
    .select("id, status, assigned_admin_id, updated_at, resolved_at")
    .single();

  if (error) {
    return NextResponse.json({ detail: "Failed to update conversation." }, { status: 500 });
  }
  return NextResponse.json({ conversation: data });
}
