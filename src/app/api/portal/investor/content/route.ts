import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import { recordSecurityMonitorEvent } from "@/lib/security/monitor-event";

const PUBLIC_BUCKET = "eden-bounty-public";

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
    .select("id,section,title,financial_year,category,description,metrics,agenda,event_date,priority,status,is_published,published_at,document_url,document_filename,document_size,storage_key,is_private,migration_status,display_order,created_at,updated_at")
    .eq("is_published", true)
    .eq("status", "PUBLISHED")
    .order("display_order", { ascending: true })
    .order("published_at", { ascending: false });

  if (section) query = query.eq("section", section);

  const { data, error } = await query;
  await recordSecurityMonitorEvent({
    eventType: error ? "INVESTOR_CONTENT_ACCESS_FAILED" : "INVESTOR_CONTENT_ACCESSED",
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    role: "INVESTOR",
    resource: "investor_content",
    outcome: error ? "failed" : "success",
    metadata: { section: section ?? "all", returned_count: error ? 0 : (data ?? []).length },
  });
  if (error) return NextResponse.json({ detail: "Failed to load investor content." }, { status: 500 });

  const safeContent = (data ?? []).map(({ storage_key, ...item }) => ({
    ...item,
    document_url: storage_key
      ? item.is_private
        ? `/api/portal/investor/content/${item.id}/download`
        : auth.supabase.storage.from(PUBLIC_BUCKET).getPublicUrl(storage_key).data.publicUrl
      : null,
    storage_status: storage_key ? "READY" : item.document_url ? "LEGACY_STORAGE" : "NO_FILE",
    has_document: Boolean(storage_key || item.document_url),
  }));

  return NextResponse.json({ data: safeContent }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
