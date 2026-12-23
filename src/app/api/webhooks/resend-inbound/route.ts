import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { generateReferenceNumber, stripHeaderInjection } from "@/lib/public-intake";

const InboundEmailSchema = z.object({
  from: z.string().trim().min(3).max(320),
  to: z.union([z.string(), z.array(z.string())]).optional(),
  subject: z.string().trim().max(255).optional().default("Inbound Email"),
  text: z.string().max(20000).optional().default(""),
  html: z.string().max(50000).optional(),
  message_id: z.string().max(512).optional(),
  in_reply_to: z.string().max(512).optional(),
  references: z.string().max(2000).optional(),
});

const AUTHORISED_ALIASES = ["info@edenbounty.org", "vimal@edenbounty.org", "selva@edenbounty.org"];

function resolveRecipientAlias(toField: string | string[] | undefined): string {
  const list = Array.isArray(toField) ? toField : toField ? [toField] : [];
  const lower = list.map((s) => s.toLowerCase());
  for (const alias of AUTHORISED_ALIASES) {
    if (lower.some((item) => item.includes(alias))) return alias;
  }
  return list[0]?.trim().toLowerCase() || "info@edenbounty.org";
}

function verifySvixSignature(payload: string, headers: Headers, secret: string): boolean {
  const svixId = headers.get("svix-id");
  const svixTimestamp = headers.get("svix-timestamp");
  const svixSignature = headers.get("svix-signature");
  if (!svixId || !svixTimestamp || !svixSignature || !secret) return false;

  const rawSecret = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const key = Buffer.from(rawSecret, "base64");
  const signedContent = `${svixId}.${svixTimestamp}.${payload}`;
  const expected = crypto.createHmac("sha256", key).update(signedContent).digest("base64");

  return svixSignature.split(" ").some((sig) => {
    const parts = sig.split(",");
    const val = parts.length === 2 ? parts[1] : parts[0];
    try {
      return crypto.timingSafeEqual(Buffer.from(val), Buffer.from(expected));
    } catch {
      return false;
    }
  });
}

export async function POST(request: Request) {
  const secret = (process.env.RESEND_WEBHOOK_SECRET || "").trim();
  const rawBody = await request.text();

  if (!verifySvixSignature(rawBody, request.headers, secret)) {
    return NextResponse.json({ detail: "Invalid webhook signature." }, { status: 401 });
  }

  try {
    const parsed = InboundEmailSchema.safeParse(JSON.parse(rawBody));
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid inbound email payload." }, { status: 422 });
    }

    const svixId = request.headers.get("svix-id") || crypto.randomUUID();
    const admin = createSupabaseAdminClient();

    const { data: existing } = await admin
      .from("enquiries")
      .select("reference_number")
      .eq("idempotency_key", svixId)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ success: true, duplicate: true, reference_number: existing.reference_number });
    }

    const d = parsed.data;
    const refNum = generateReferenceNumber("EB-CNT");
    const { error } = await admin.from("enquiries").insert({
      id: crypto.randomUUID(),
      reference_number: refNum,
      full_name: stripHeaderInjection(d.from.split("<")[0] || d.from),
      company_name: "Inbound Email",
      business_email: stripHeaderInjection(d.from).toLowerCase(),
      contact_number: "N/A",
      country: "N/A",
      initial_division_id: "general-contact",
      current_division_id: "general-contact",
      product_focus: stripHeaderInjection(d.subject),
      quantity: 1,
      unit_of_measurement: "N/A",
      specifications: d.text || "(HTML email)",
      status: "NEW",
      idempotency_key: svixId,
    });

    if (error) {
      return NextResponse.json({ detail: "Unable to store inbound email." }, { status: 400 });
    }

    // Also ingest into Unified Communication Centre (private EMAIL channel)
    const externalMsgId = d.message_id || svixId;
    const { data: dupMeta } = await admin
      .from("communication_email_metadata")
      .select("conversation_id")
      .eq("external_message_id", externalMsgId)
      .maybeSingle();

    if (!dupMeta) {
      let convId: string | null = null;
      if (d.in_reply_to) {
        const { data: parentMeta } = await admin
          .from("communication_email_metadata")
          .select("conversation_id")
          .eq("external_message_id", d.in_reply_to)
          .maybeSingle();
        convId = parentMeta?.conversation_id ?? null;
      }

      if (!convId) {
        convId = crypto.randomUUID();
        await admin.from("conversations").insert({
          id: convId,
          user_id: null,
          subject: stripHeaderInjection(d.subject),
          channel: "EMAIL",
          status: "OPEN",
        });
      }

      const msgId = crypto.randomUUID();
      await admin.from("conversation_messages").insert({
        id: msgId,
        conversation_id: convId,
        sender_id: null,
        sender_type: "EXTERNAL_EMAIL",
        message_body: d.text || "(HTML email)",
        message_type: "EMAIL",
        is_internal_only: false,
      });

      await admin.from("communication_email_metadata").insert({
        id: crypto.randomUUID(),
        conversation_id: convId,
        external_message_id: externalMsgId,
        in_reply_to: d.in_reply_to || null,
        references_header: d.references || null,
        sender_email: stripHeaderInjection(d.from).toLowerCase(),
        recipient_email: resolveRecipientAlias(d.to),
        email_subject: stripHeaderInjection(d.subject),
        direction: "INBOUND",
        delivery_status: "RECEIVED",
        received_at: new Date().toISOString(),
      });

      await admin.from("communication_notifications").insert({
        id: crypto.randomUUID(),
        user_id: null,
        conversation_id: convId,
        message_id: msgId,
        notification_type: "ADMIN_NEW_EMAIL",
        is_read: false,
      });
    }

    return NextResponse.json({ success: true, reference_number: refNum }, { status: 201 });
  } catch {
    return NextResponse.json({ detail: "Unable to process inbound webhook." }, { status: 500 });
  }
}
