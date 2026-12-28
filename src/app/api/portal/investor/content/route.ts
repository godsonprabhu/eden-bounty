import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";

const ALLOWED_SECTIONS = new Set([
  "highlights",
  "statements",
  "reports",
  "announcements",
  "presentations",
  "meetings",
  "calendar",
]);

export async function GET(request: Request) {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(request.url);
  const section = searchParams.get("section");

  if (section && !ALLOWED_SECTIONS.has(section)) {
    return NextResponse.json({ detail: "Unsupported investor content section." }, { status: 400 });
  }

  let query = auth.supabase
    .from("investor_content")
    .select("*")
    .eq("is_published", true)
    .eq("status", "PUBLISHED")
    .order("display_order", { ascending: true })
    .order("published_at", { ascending: false });

  if (section) query = query.eq("section", section);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ detail: "Failed to load investor content." }, { status: 500 });
  }

  return NextResponse.json({ data: data ?? [] });
}
