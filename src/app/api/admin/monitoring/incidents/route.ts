import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store, private" };
const severities = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"] as const;
const statuses = ["OPEN", "ACKNOWLEDGED", "INVESTIGATING", "RESOLVED", "FALSE_POSITIVE"] as const;

async function authorize() {
  const auth = await requireAdminUser();
  if ("error" in auth) return { response: auth.error } as const;
  if (auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return { response: NextResponse.json({ detail: "Super administrator access required." }, { status: 403, headers }) } as const;
  }
  return { auth } as const;
}

function jsonError(detail: string, status = 400) {
  return NextResponse.json({ detail }, { status, headers });
}

export async function GET() {
  const access = await authorize();
  if ("response" in access) return access.response;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("security_monitor_incidents")
    .select("id,fingerprint,title,description,severity,status,source,first_seen_at,last_seen_at,occurrence_count,assigned_to,acknowledged_at,resolved_at,resolution,created_at,updated_at")
    .order("last_seen_at", { ascending: false })
    .limit(200);
  if (error) return jsonError("Incident records are unavailable. Confirm the incident-register migration has been applied.", 503);
  return NextResponse.json({ incidents: data ?? [] }, { headers });
}

export async function POST(request: Request) {
  const access = await authorize();
  if ("response" in access) return access.response;
  let body: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) return jsonError("Invalid request body.");
    body = value as Record<string, unknown>;
  } catch {
    return jsonError("Invalid JSON request body.");
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const severity = body.severity;
  const source = typeof body.source === "string" ? body.source.trim() : "";
  const fingerprint = typeof body.fingerprint === "string" ? body.fingerprint.trim() : "";
  if (title.length < 4 || title.length > 200) return jsonError("Title must contain 4–200 characters.");
  if (!description || description.length > 8000) return jsonError("Description must contain 1–8000 characters.");
  if (!severities.includes(severity as typeof severities[number])) return jsonError("Invalid incident severity.");
  if (!source || source.length > 80) return jsonError("Source must contain 1–80 characters.");
  if (!fingerprint || fingerprint.length > 200) return jsonError("A stable incident fingerprint is required.");

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("security_monitor_incidents").upsert({
    fingerprint, title, description, severity, source,
    last_seen_at: new Date().toISOString(),
  }, { onConflict: "fingerprint", ignoreDuplicates: false })
    .select("id,fingerprint,title,description,severity,status,source,first_seen_at,last_seen_at,occurrence_count,assigned_to,acknowledged_at,resolved_at,resolution,created_at,updated_at")
    .single();
  if (error || !data) return jsonError("Incident could not be recorded.", 503);
  return NextResponse.json({ incident: data }, { status: 201, headers });
}

export async function PATCH(request: Request) {
  const access = await authorize();
  if ("response" in access) return access.response;
  let body: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) return jsonError("Invalid request body.");
    body = value as Record<string, unknown>;
  } catch {
    return jsonError("Invalid JSON request body.");
  }

  const id = typeof body.id === "number" && Number.isSafeInteger(body.id) && body.id > 0 ? body.id : null;
  if (!id) return jsonError("A valid incident ID is required.");
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.status !== undefined) {
    if (!statuses.includes(body.status as typeof statuses[number])) return jsonError("Invalid incident status.");
    updates.status = body.status;
    if (body.status === "ACKNOWLEDGED") updates.acknowledged_at = new Date().toISOString();
    if (body.status === "RESOLVED" || body.status === "FALSE_POSITIVE") updates.resolved_at = new Date().toISOString();
    else updates.resolved_at = null;
  }
  if (body.assigned_to !== undefined) {
    if (body.assigned_to !== null && (typeof body.assigned_to !== "string" || !/^[0-9a-f-]{36}$/i.test(body.assigned_to))) return jsonError("Invalid assignee ID.");
    updates.assigned_to = body.assigned_to;
  }
  if (body.resolution !== undefined) {
    if (typeof body.resolution !== "string" || body.resolution.length > 8000) return jsonError("Resolution must be 0–8000 characters.");
    updates.resolution = body.resolution.trim() || null;
  }
  if (Object.keys(updates).length === 1) return jsonError("No supported incident changes supplied.");

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("security_monitor_incidents").update(updates).eq("id", id)
    .select("id,fingerprint,title,description,severity,status,source,first_seen_at,last_seen_at,occurrence_count,assigned_to,acknowledged_at,resolved_at,resolution,created_at,updated_at")
    .maybeSingle();
  if (error) return jsonError("Incident could not be updated.", 503);
  if (!data) return jsonError("Incident not found.", 404);
  return NextResponse.json({ incident: data }, { headers });
}
