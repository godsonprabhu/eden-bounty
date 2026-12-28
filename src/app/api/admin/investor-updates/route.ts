import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const CreateAnnouncementSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
  investor_id: z.null().optional(),
  is_published: z.boolean().default(false),
}).strict();

const PublishAnnouncementSchema = z.object({
  is_published: z.boolean(),
}).strict();

function isSuperAdmin(role: unknown) {
  return role === "SUPER_ADMIN";
}

/** Manage company-wide investor announcements. This screen is SUPER_ADMIN-only. */
export async function GET() {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (!isSuperAdmin(auth.user.app_metadata?.role)) {
    return NextResponse.json({ detail: "Super administrator privileges required." }, { status: 403 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("investor_updates")
    .select("id, investor_id, title, body, is_published, published_at, created_at")
    .is("investor_id", null)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: "Failed to load investor announcements." }, { status: 500 });
  }

  return NextResponse.json({ data: data ?? [] }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (!isSuperAdmin(auth.user.app_metadata?.role)) {
    return NextResponse.json({ detail: "Super administrator privileges required." }, { status: 403 });
  }

  const parsed = CreateAnnouncementSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ detail: "Invalid investor announcement." }, { status: 422 });
  }

  const input = parsed.data;
  const now = new Date().toISOString();
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("investor_updates")
    .insert({
      investor_id: null,
      title: input.title,
      body: input.body,
      is_published: input.is_published,
      published_at: input.is_published ? now : null,
      created_by_admin_id: auth.user.id,
    })
    .select("id, investor_id, title, body, is_published, published_at, created_at")
    .single();

  if (error || !data) {
    return NextResponse.json({ detail: "Failed to create investor announcement." }, { status: 500 });
  }

  return NextResponse.json({ data }, {
    status: 201,
    headers: { "Cache-Control": "no-store, private" },
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (!isSuperAdmin(auth.user.app_metadata?.role)) {
    return NextResponse.json({ detail: "Super administrator privileges required." }, { status: 403 });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id || !z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ detail: "A valid announcement ID is required." }, { status: 400 });
  }

  const parsed = PublishAnnouncementSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ detail: "Invalid announcement publication state." }, { status: 422 });
  }

  const isPublished = parsed.data.is_published;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("investor_updates")
    .update({
      is_published: isPublished,
      published_at: isPublished ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .is("investor_id", null)
    .select("id, investor_id, title, body, is_published, published_at, created_at")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ detail: "Failed to update investor announcement." }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ detail: "Investor announcement not found." }, { status: 404 });
  }

  return NextResponse.json({ data }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
