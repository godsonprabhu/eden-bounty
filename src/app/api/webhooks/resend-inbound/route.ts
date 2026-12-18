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
});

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
    return NextResponse.json({ success: true, reference_number: refNum }, { status: 201 });
  } catch {
    return NextResponse.json({ detail: "Unable to process inbound webhook." }, { status: 500 });
  }
}
