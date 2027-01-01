import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import { recordSecurityMonitorEvent } from "@/lib/security/monitor-event";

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
  await recordSecurityMonitorEvent({ eventType: error ? "INVESTOR_CONTENT_ACCESS_FAILED" : "INVESTOR_CONTENT_ACCESSED", actorId: auth.user.id, actorEmail: auth.user.email, role: "INVESTOR", resource: "investor_content", outcome: error ? "failed" : "success", metadata: { section: section ?? "all", returned_count: error ? 0 : (data ?? []).length } });
  if (error) return NextResponse.json({ detail: "Failed to load investor content." }, { status: 500 });
  return NextResponse.json({ data: data ?? [] }, { headers: { "Cache-Control": "no-store, private" } });
}
