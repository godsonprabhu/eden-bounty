import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";

const CreateOrderSchema = z.object({
  customer_id: z.string().uuid(),
  enquiry_id: z.string().uuid().optional(),
  division_id: z.string().trim().min(1).max(100),
  product_description: z.string().trim().min(1).max(1000),
  quantity: z.coerce.number().positive(),
  unit_of_measurement: z.string().trim().min(1).max(50),
  total_amount: z.coerce.number().nonnegative().optional(),
  currency: z.string().trim().min(3).max(10).default("USD"),
  customer_note: z.string().trim().max(2000).optional(),
});

export async function GET() {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const { data, error } = await auth.supabase
    .from("orders")
    .select("id, reference_number, customer_id, division_id, product_description, quantity, unit_of_measurement, total_amount, currency, status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ detail: "Failed to load orders." }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  try {
    const parsed = CreateOrderSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid order payload." }, { status: 422 });
    }

    const refNum = `EB-ORD-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const { data, error } = await auth.supabase
      .from("orders")
      .insert({
        id: crypto.randomUUID(),
        reference_number: refNum,
        ...parsed.data,
        status: "CONFIRMED",
        created_by_admin_id: auth.user.id,
      })
      .select("id, reference_number, status, created_at")
      .single();

    if (error) {
      return NextResponse.json({ detail: "Unable to create order." }, { status: 400 });
    }
    return NextResponse.json({ data }, { status: 201 });
  } catch {
    return NextResponse.json({ detail: "Unable to process order." }, { status: 500 });
  }
}
