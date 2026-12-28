import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkPublicRateLimit } from "@/lib/public-intake";

const MessageSchema = z.object({
  message: z.string().trim().min(1).max(10000),
});

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("conversation_messages")
    .select("id, conversation_id, sender_id, sender_type, message_body, message_type, is_read, created_at")
    .eq("conversation_id", id)
    .eq("is_internal_only", false)
    .neq("message_type", "INTERNAL_NOTE")
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ detail: "Failed to load messages." }, { status: 500 });
  }
  return NextResponse.json({ messages: data ?? [] });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!await checkPublicRateLimit(`comm:msg:${user.id}:${ip}`, "chat-message")) {
    return NextResponse.json(
      { detail: "Rate limit exceeded. Please slow down." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  const parsed = MessageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ detail: "Invalid message payload." }, { status: 422 });
  }

  const msgId = crypto.randomUUID();
  const { error } = await supabase.from("conversation_messages").insert({
    id: msgId,
    conversation_id: id,
    sender_id: user.id,
    sender_type: user.app_metadata?.role === "INVESTOR" ? "INVESTOR" : "CUSTOMER",
    message_body: parsed.data.message,
    message_type: "TEXT",
    is_internal_only: false,
  });

  if (error) {
    return NextResponse.json({ detail: "Failed to send message." }, { status: 500 });
  }
  return NextResponse.json({ id: msgId }, { status: 201 });
}
