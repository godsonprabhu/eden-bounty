import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  checkPublicRateLimit,
  generateReferenceNumber,
  isAllowedPublicIntakeOrigin,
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
  idempotency_key: z.string().trim().min(16).max(128).optional(),
});

export async function POST(request: Request) {
  if (!isAllowedPublicIntakeOrigin(request.headers)) {
    return NextResponse.json({ detail: "Request origin not permitted by security policy" }, { status: 403 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
  if (!await checkPublicRateLimit(ip, "contact")) {
    return NextResponse.json({ detail: "Too many requests. Please try again later." }, {
      status: 429,
      headers: { "Retry-After": "60", "Cache-Control": "no-store" },
    });
  }

  try {
    const raw = await request.json();
    const parsed = ContactSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid contact payload." }, { status: 422 });
    }

    const d = parsed.data;
    const idempotencyKey = d.idempotency_key || request.headers.get("Idempotency-Key")?.trim() || undefined;
    if (idempotencyKey && (idempotencyKey.length < 16 || idempotencyKey.length > 128)) {
      return NextResponse.json({ detail: "Invalid idempotency key." }, { status: 422 });
    }
    if (d.website_url_hp) {
      return NextResponse.json({
        success: true,
        data: { reference_number: generateReferenceNumber("EB-CNT"), status: "NEW", message: "Contact enquiry received." },
      }, { status: 201 });
    }

    if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH !== "true") {
      const backendUrl = process.env.INTERNAL_BACKEND_URL;
      if (!backendUrl) {
        return NextResponse.json({ detail: "Contact service is not configured." }, { status: 503 });
      }
      const nameParts = d.full_name.trim().split(/\s+/);
      const firstName = nameParts.shift() || "";
      const lastName = nameParts.join(" ") || firstName;
      const upstream = await fetch(new URL("/api/v1/public/contact", backendUrl), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
          ...(request.headers.get("origin") ? { Origin: request.headers.get("origin")! } : {}),
        },
        body: JSON.stringify({
          first_name: firstName,
          last_name: lastName,
          email: d.business_email,
          company_name: d.company_name || "Individual",
          country: d.country || "N/A",
          comments: d.message,
          website_url_hp: d.website_url_hp,
          ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
        }),
        cache: "no-store",
      });
      const body = await upstream.json().catch(() => ({ detail: "Contact service returned an invalid response." }));
      return NextResponse.json(body, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
    }

    const admin = createSupabaseAdminClient();
    if (idempotencyKey) {
      const { data: existing, error: lookupError } = await admin
        .from("enquiries")
        .select("reference_number, status")
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (lookupError) {
        return NextResponse.json({ detail: "Unable to verify contact submission status." }, { status: 503 });
      }
      if (existing) {
        return NextResponse.json({ success: true, data: {
          reference_number: existing.reference_number,
          status: existing.status,
          message: `Contact enquiry received. Reference ${existing.reference_number}.`,
        } }, { status: 200, headers: { "Cache-Control": "no-store" } });
      }
    }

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
      idempotency_key: idempotencyKey || crypto.randomUUID(),
    });

    if (error) {
      if (idempotencyKey && error.code === "23505") {
        const { data: existing } = await admin.from("enquiries")
          .select("reference_number, status")
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();
        if (existing) {
          return NextResponse.json({ success: true, data: {
            reference_number: existing.reference_number,
            status: existing.status,
            message: `Contact enquiry received. Reference ${existing.reference_number}.`,
          } }, { status: 200, headers: { "Cache-Control": "no-store" } });
        }
      }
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
