import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";

const UpdateEnquirySchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["NEW", "IN_REVIEW", "QUOTED", "CONVERTED", "CLOSED"]).optional(),
  assigned_admin_id: z.string().uuid().nullable().optional(),
});

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim().toLowerCase() ?? "";
  const status = searchParams.get("status")?.trim() ?? "";
  const division = searchParams.get("division")?.trim() ?? "";
  const assignedAdminId = searchParams.get("assigned_admin_id")?.trim() ?? "";
  const createdFrom = searchParams.get("created_from")?.trim() ?? "";
  const createdTo = searchParams.get("created_to")?.trim() ?? "";
  const page = Math.max(1, Number(searchParams.get("page") || "1") || 1);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") || "25") || 25));
  const sortOrder = searchParams.get("sort_order") === "asc";
  const requestedSort = searchParams.get("sort_by") || "created_at";
  const sortColumn = (["created_at", "reference_number", "company_name", "status"] as const)
    .includes(requestedSort as "created_at" | "reference_number" | "company_name" | "status")
    ? requestedSort as "created_at" | "reference_number" | "company_name" | "status"
    : "created_at";

  let query = auth.supabase
    .from("enquiries")
    .select(
      "id, reference_number, full_name, company_name, business_email, country, current_division_id, product_focus, status, assigned_admin_id, created_at"
    )
    .order(sortColumn, { ascending: sortOrder });

  if (status) query = query.eq("status", status);
  if (division) query = query.eq("current_division_id", division);
  if (assignedAdminId) query = query.eq("assigned_admin_id", assignedAdminId);
  if (createdFrom) query = query.gte("created_at", createdFrom);
  if (createdTo) query = query.lte("created_at", createdTo);

  const { data, error } = await query.limit(500);

  if (error) {
    return NextResponse.json({ detail: "Failed to load enquiries." }, { status: 500 });
  }

  let filtered = data ?? [];
  if (q) {
    filtered = filtered.filter((row) =>
      [row.reference_number, row.full_name, row.company_name, row.business_email, row.product_focus]
        .filter((v): v is string => typeof v === "string")
        .some((v) => v.toLowerCase().includes(q))
    );
  }

  const total = filtered.length;
  const start = (page - 1) * limit;
  const paged = filtered.slice(start, start + limit);

  return NextResponse.json({
    data: paged,
    total,
    page,
    limit,
    total_pages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  try {
    const parsed = UpdateEnquirySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid enquiry update payload." }, { status: 422 });
    }

    const { id, ...updates } = parsed.data;
    const { data, error } = await auth.supabase
      .from("enquiries")
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("id, reference_number, status, assigned_admin_id")
      .single();

    if (error) {
      return NextResponse.json({ detail: "Unable to update enquiry." }, { status: 400 });
    }
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ detail: "Unable to process enquiry update." }, { status: 500 });
  }
}
