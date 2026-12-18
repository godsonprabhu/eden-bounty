import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const TABLE_MAP: Record<string, string> = {
  "investor-content": "investor_content",
  services: "services",
  "company/profile": "company_settings",
  "company/directors": "directors",
  "investor-comments": "investor_comments",
  investors: "portal_users",
  "kit-documents": "investor_kit_documents",
  dividends: "investor_dividends",
};

function resolveResource(slug: string[]) {
  if (slug[0] === "company" && slug[1] && TABLE_MAP[`company/${slug[1]}`]) {
    return { table: TABLE_MAP[`company/${slug[1]}`], id: slug[2], action: slug[3] };
  }
  if (slug[0] === "investors" && slug[1] && (slug[2] === "kit-documents" || slug[2] === "dividends")) {
    return {
      table: TABLE_MAP[slug[2]],
      investorId: slug[1],
      id: slug[3],
      action: slug[4],
    };
  }
  const table = TABLE_MAP[slug[0]];
  return table ? { table, id: slug[1], action: slug[2] } : null;
}

export async function GET(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  const resolved = resolveResource(slug);
  if (!resolved) return NextResponse.json({ detail: "Not found" }, { status: 404 });

  const admin = createSupabaseAdminClient();
  let query = admin.from(resolved.table).select("*");
  if (resolved.investorId) query = query.eq("investor_id", resolved.investorId);
  if (resolved.id) query = query.eq("id", resolved.id);
  if (resolved.table === "portal_users") query = query.eq("role", "INVESTOR");

  const { data, error } = await query;
  if (error) return NextResponse.json({ detail: error.message }, { status: 500 });

  return NextResponse.json({ data: resolved.id ? data?.[0] ?? null : data });
}

export async function POST(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  const resolved = resolveResource(slug);
  if (!resolved) return NextResponse.json({ detail: "Not found" }, { status: 404 });

  const admin = createSupabaseAdminClient();
  if (resolved.id && resolved.action === "publish") {
    const { data, error } = await admin
      .from(resolved.table)
      .update({ is_published: true, updated_at: new Date().toISOString() })
      .eq("id", resolved.id)
      .select()
      .single();
    if (error) return NextResponse.json({ detail: error.message }, { status: 500 });
    return NextResponse.json({ data });
  }

  const body = await request.json().catch(() => ({}));
  const payload = resolved.investorId ? { ...body, investor_id: resolved.investorId } : body;
  const { data, error } = await admin.from(resolved.table).insert(payload).select().single();
  if (error) return NextResponse.json({ detail: error.message }, { status: 400 });

  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  const resolved = resolveResource(slug);
  if (!resolved) return NextResponse.json({ detail: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const admin = createSupabaseAdminClient();
  let query = admin.from(resolved.table).update({ ...body, updated_at: new Date().toISOString() });
  if (resolved.id) query = query.eq("id", resolved.id);

  const { data, error } = await query.select().single();
  if (error) return NextResponse.json({ detail: error.message }, { status: 400 });

  return NextResponse.json({ data });
}

export async function DELETE(_request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  const resolved = resolveResource(slug);
  if (!resolved || !resolved.id) return NextResponse.json({ detail: "Not found" }, { status: 404 });

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from(resolved.table).delete().eq("id", resolved.id);
  if (error) return NextResponse.json({ detail: error.message }, { status: 400 });

  return NextResponse.json({ success: true });
}
