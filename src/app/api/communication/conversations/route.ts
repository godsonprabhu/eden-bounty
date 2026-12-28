import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkPublicRateLimit } from "@/lib/public-intake";

const CreateConversationSchema = z.object({
  subject: z.string().trim().min(2).max(255),
  message: z.string().trim().min(1).max(10000),
});

async function getAuthenticatedPortalUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return { error: NextResponse.json({ detail: "Authentication required." }, { status: 401 }) };
  }
  const role = user.app_metadata?.role as string | undefined;
  if (role !== "CUSTOMER" && role !== "INVESTOR") {
    return { error: NextResponse.json({ detail: "Forbidden." }, { status: 403 }) };
  }
  return { supabase, user };
}

export async function GET() {
  const auth = await getAuthenticatedPortalUser();
  if (auth.error) return auth.error;

  const { data, error } = await auth.supabase
    .from("conversations")
    .select("id, subject, channel, status, created_at, updated_at, resolved_at")
    .eq("user_id", auth.user.id)
    .eq("channel", "WEBSITE_CHAT")
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: "Failed to load conversations." }, { status: 500 });
  }
  return NextResponse.json({ conversations: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedPortalUser();
  if (auth.error) return auth.error;

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!await checkPublicRateLimit(`comm:conv:${auth.user.id}:${ip}`, "chat-conversation")) {
    return NextResponse.json(
      { detail: "Rate limit exceeded. Please wait before starting another conversation." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  const parsed = CreateConversationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ detail: "Invalid conversation payload." }, { status: 422 });
  }

  const convId = crypto.randomUUID();
  const msgId = crypto.randomUUID();

  const { error: convErr } = await auth.supabase.from("conversations").insert({
    id: convId,
    user_id: auth.user.id,
    subject: parsed.data.subject,
    channel: "WEBSITE_CHAT",
    status: "OPEN",
  });

  if (convErr) {
    return NextResponse.json({ detail: "Failed to create conversation." }, { status: 500 });
  }

  const { error: msgErr } = await auth.supabase.from("conversation_messages").insert({
    id: msgId,
    conversation_id: convId,
    sender_id: auth.user.id,
    sender_type: auth.user.app_metadata?.role === "INVESTOR" ? "INVESTOR" : "CUSTOMER",
    message_body: parsed.data.message,
    message_type: "TEXT",
    is_internal_only: false,
  });

  if (msgErr) {
    return NextResponse.json({ detail: "Failed to save initial message." }, { status: 500 });
  }

  return NextResponse.json({ id: convId, message_id: msgId }, { status: 201 });
}
