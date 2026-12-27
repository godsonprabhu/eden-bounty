import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  checkPublicRateLimit,
  generateReferenceNumber,
  sendResendNotification,
  stripHeaderInjection,
} from "@/lib/public-intake";

const ContactSchema = z.object({
  full_name: z.string().trim().min(2).max(200),
  company_name: z.string().trim().max(200).optional().default("Individual"),
  business_email: z.string().trim().email().max(255),
  contact_number: z.string().trim().max(50).optional().default("N/A"),
  country: z.string().trim().max(100).optional().default("N/A"),
  subject: z.string().trim().min(2).max(255).optional().default("General Contact"),
  message: z.string().trim().min(10).max(5000),
  website_url_hp: z.string().optional(),
});

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
  if (!checkPublicRateLimit(ip)) {
    return NextResponse.json({ detail: "Too many requests. Please try again later." }, { status: 429 });
  }

  try {
    const raw = await request.json();
    const parsed = ContactSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid contact payload." }, { status: 422 });
    }

    const d = parsed.data;
    if (d.website_url_hp) {
      return NextResponse.json({
        success: true,
        data: { reference_number: generateReferenceNumber("EB-CNT"), status: "NEW", message: "Contact enquiry received." },
      }, { status: 201 });
    }

    const admin = createSupabaseAdminClient();
    const refNum = generateReferenceNumber("EB-CNT");
    const { error } = await admin.from("enquiries").insert({
      id: crypto.randomUUID(),
      reference_number: refNum,
      full_name: stripHeaderInjection(d.full_name),
      company_name: stripHeaderInjection(d.company_name),
      business_email: stripHeaderInjection(d.business_email).toLowerCase(),
      contact_number: stripHeaderInjection(d.contact_number),
      country: stripHeaderInjection(d.country),
      initial_division_id: "general-contact",
      current_division_id: "general-contact",
      product_focus: stripHeaderInjection(d.subject),
      quantity: 1,
      unit_of_measurement: "N/A",
      specifications: d.message,
      status: "NEW",
      source_ip: ip,
      idempotency_key: crypto.randomUUID(),
    });

    if (error) {
      return NextResponse.json({ detail: "Unable to register contact enquiry." }, { status: 400 });
    }

    await sendResendNotification(
      "info@edenbounty.org",
      `New Contact Enquiry: ${refNum}`,
      `Reference: ${refNum}\nFrom: ${d.full_name} <${d.business_email}>\nSubject: ${d.subject}`
    );

    return NextResponse.json({
      success: true,
      data: {
        reference_number: refNum,
        status: "NEW",
        message: `Contact enquiry received. Reference ${refNum}.`,
      },
    }, { status: 201 });
  } catch {
    return NextResponse.json({ detail: "Unable to process contact enquiry." }, { status: 500 });
  }
}
