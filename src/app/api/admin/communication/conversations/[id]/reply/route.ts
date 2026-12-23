import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendResendNotification } from "@/lib/public-intake";

const AUTHORISED_ALIASES = new Set([
  "info@edenbounty.org",
  "vimal@edenbounty.org",
  "selva@edenbounty.org",
]);

const AdminReplySchema = z.object({
  message: z.string().trim().min(1).max(10000),
  is_internal_only: z.boolean().optional().default(false),
  sender_alias: z.string().email().optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const parsed = AdminReplySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ detail: "Invalid reply payload." }, { status: 422 });
  }

  if (parsed.data.sender_alias && !AUTHORISED_ALIASES.has(parsed.data.sender_alias.toLowerCase())) {
    return NextResponse.json({ detail: "Unauthorised sender alias." }, { status: 403 });
  }

  const admin = createSupabaseAdminClient();
  const { data: conv, error: convErr } = await admin
    .from("conversations")
    .select("id, user_id, channel, subject")
    .eq("id", id)
    .maybeSingle();

  if (convErr || !conv) {
    return NextResponse.json({ detail: "Conversation not found." }, { status: 404 });
  }

  const msgId = crypto.randomUUID();
  const isNote = parsed.data.is_internal_only;
  const { error: msgErr } = await admin.from("conversation_messages").insert({
    id: msgId,
    conversation_id: id,
    sender_id: auth.user.id,
    sender_type: "ADMIN",
    message_body: parsed.data.message,
    message_type: isNote ? "INTERNAL_NOTE" : conv.channel === "EMAIL" ? "EMAIL" : "TEXT",
    is_internal_only: isNote,
  });

  if (msgErr) {
    return NextResponse.json({ detail: "Failed to save reply." }, { status: 500 });
  }

  if (!isNote) {
    await admin.from("conversations").update({ status: "REPLIED", updated_at: new Date().toISOString() }).eq("id", id);
    if (conv.user_id) {
      await admin.from("communication_notifications").insert({
        id: crypto.randomUUID(),
        user_id: conv.user_id,
        conversation_id: id,
        message_id: msgId,
        notification_type: "CUSTOMER_ADMIN_REPLY",
        is_read: false,
      });
    }
    if (conv.channel === "EMAIL") {
      const { data: meta } = await admin
        .from("communication_email_metadata")
        .select("sender_email")
        .eq("conversation_id", id)
        .eq("direction", "INBOUND")
        .limit(1)
        .maybeSingle();
      if (meta?.sender_email) {
        await sendResendNotification(meta.sender_email, `Re: ${conv.subject}`, parsed.data.message).catch(() => {});
      }
    }
  }

  return NextResponse.json({ id: msgId }, { status: 201 });
}
