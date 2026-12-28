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

const RfqSchema = z.object({
  full_name: z.string().trim().min(2).max(200),
  company_name: z.string().trim().min(1).max(200),
  business_email: z.string().trim().email().max(255),
  contact_number: z.string().trim().min(3).max(50).optional(),
  country: z.string().trim().min(2).max(100),
  division_id: z.string().trim().min(1).max(100),
  product_focus: z.string().trim().min(1).max(255),
  quantity: z.preprocess((value) => value === "" || value === null ? undefined : value, z.coerce.number().positive().optional()),
  unit_of_measurement: z.string().trim().min(1).max(50).optional(),
  specifications: z.string().trim().max(5000).optional().default(""),
  additional_notes: z.string().trim().max(2000).optional(),
  preferred_incoterm: z.string().trim().max(50).optional(),
  target_destination_port: z.string().trim().max(200).optional(),
  idempotency_key: z.string().trim().max(128).optional(),
  website_url_hp: z.string().optional(),
});

export async function POST(request: Request) {
  if (!isAllowedPublicIntakeOrigin(request.headers)) {
    return NextResponse.json({ detail: "Request origin not permitted by security policy" }, { status: 403 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
  if (!await checkPublicRateLimit(ip, "rfq")) {
    return NextResponse.json({ detail: "Too many requests. Please try again later." }, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }

  try {
    const raw = await request.json();
    const parsed = RfqSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid enquiry payload." }, { status: 422 });
    }

    const d = parsed.data;
    const headerIdempotencyKey = request.headers.get("Idempotency-Key")?.trim();
    const idempotencyKey = d.idempotency_key || headerIdempotencyKey || undefined;
    if (idempotencyKey && idempotencyKey.length > 128) {
      return NextResponse.json({ detail: "Invalid idempotency key." }, { status: 422 });
    }
    if (d.website_url_hp) {
      return NextResponse.json({
        success: true,
        data: { reference_number: generateReferenceNumber("EB-RFQ"), status: "NEW", message: "Enquiry received." },
      }, { status: 201 });
    }

    // Legacy deployments persist enquiries through FastAPI/PostgreSQL.
    // Supabase deployments use the service-role path below.
    if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH !== "true") {
      const backendUrl = process.env.INTERNAL_BACKEND_URL;
      if (!backendUrl) {
        return NextResponse.json({ detail: "Enquiry service is not configured." }, { status: 503 });
      }
      const upstream = await fetch(new URL("/api/v1/public/rfq/enquire", backendUrl), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(request.headers.get("origin") ? { Origin: request.headers.get("origin")! } : {}),
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        },
        body: JSON.stringify({ ...d, idempotency_key: idempotencyKey }),
        cache: "no-store",
      });
      const body = await upstream.json().catch(() => ({ detail: "Enquiry service returned an invalid response." }));
      return NextResponse.json(body, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
    }

    const admin = createSupabaseAdminClient();

    if (idempotencyKey) {
      const { data: existing } = await admin
        .from("enquiries")
        .select("reference_number, status")
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (existing) {
        return NextResponse.json({
          success: true,
          data: {
            reference_number: existing.reference_number,
            status: existing.status,
            message: `Enquiry received and registered successfully. Reference ${existing.reference_number}.`,
          },
        }, { status: 201 });
      }
    }

    const refNum = generateReferenceNumber("EB-RFQ");
    const { error } = await admin.from("enquiries").insert({
      id: crypto.randomUUID(),
      reference_number: refNum,
      full_name: stripHeaderInjection(d.full_name),
      company_name: stripHeaderInjection(d.company_name),
      business_email: stripHeaderInjection(d.business_email).toLowerCase(),
      contact_number: d.contact_number ? stripHeaderInjection(d.contact_number) : null,
      country: stripHeaderInjection(d.country),
      initial_division_id: d.division_id,
      current_division_id: d.division_id,
      product_focus: stripHeaderInjection(d.product_focus),
      quantity: d.quantity ?? null,
      unit_of_measurement: d.unit_of_measurement ? stripHeaderInjection(d.unit_of_measurement) : null,
      specifications: d.specifications,
      additional_notes: d.additional_notes ?? null,
      preferred_incoterm: d.preferred_incoterm ?? null,
      target_destination_port: d.target_destination_port ?? null,
      status: "NEW",
      source_ip: ip,
      idempotency_key: idempotencyKey || crypto.randomUUID(),
    });

    if (error) {
      return NextResponse.json({ detail: "Unable to register enquiry." }, { status: 400 });
    }

    await sendResendNotification(
      "info@edenbounty.org",
      `New RFQ Enquiry: ${refNum}`,
      `Reference: ${refNum}\nCompany: ${d.company_name}\nProduct: ${d.product_focus}`
    );

    return NextResponse.json({
      success: true,
      data: {
        reference_number: refNum,
        status: "NEW",
        message: `Enquiry received and registered successfully. Reference ${refNum}.`,
      },
    }, { status: 201 });
  } catch {
    return NextResponse.json({ detail: "Unable to process enquiry." }, { status: 500 });
  }
}
