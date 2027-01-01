import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store, private" };

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator access required." }, { status: 403, headers });
  }
  const id = Number(new URL(request.url).searchParams.get("incident_id"));
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ detail: "A valid incident_id is required." }, { status: 400, headers });
  }
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("security_monitor_incident_notes")
    .select("id,incident_id,author_id,note,created_at")
    .eq("incident_id", id).order("created_at", { ascending: false }).limit(200);
  if (error) return NextResponse.json({ detail: "Investigation notes are unavailable. Confirm the incident-register migration has been applied." }, { status: 503, headers });
  return NextResponse.json({ notes: data ?? [] }, { headers });
}

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator access required." }, { status: 403, headers });
  }
  let body: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return NextResponse.json({ detail: "Invalid request body." }, { status: 400, headers });
    }
    body = value as Record<string, unknown>;
  } catch {
    return NextResponse.json({ detail: "Invalid JSON request body." }, { status: 400, headers });
  }
  const incidentId = typeof body.incident_id === "number" && Number.isSafeInteger(body.incident_id) && body.incident_id > 0 ? body.incident_id : null;
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (!incidentId) return NextResponse.json({ detail: "A valid incident_id is required." }, { status: 400, headers });
  if (!note || note.length > 8000) return NextResponse.json({ detail: "Note must contain 1–8000 characters." }, { status: 400, headers });

  const admin = createSupabaseAdminClient();
  const { data: incident, error: incidentError } = await admin.from("security_monitor_incidents")
    .select("id").eq("id", incidentId).maybeSingle();
  if (incidentError) return NextResponse.json({ detail: "Incident records are unavailable." }, { status: 503, headers });
  if (!incident) return NextResponse.json({ detail: "Incident not found." }, { status: 404, headers });

  const { data, error } = await admin.from("security_monitor_incident_notes")
    .insert({ incident_id: incidentId, author_id: auth.user.id, note })
    .select("id,incident_id,author_id,note,created_at").single();
  if (error || !data) return NextResponse.json({ detail: "Investigation note could not be saved." }, { status: 503, headers });
  return NextResponse.json({ note: data }, { status: 201, headers });
}
