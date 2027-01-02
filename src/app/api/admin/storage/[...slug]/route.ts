import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifyCsrfToken } from "@/lib/csrf";

const PRIVATE_BUCKET = "eden-bounty-private";
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const ALLOWED_EXTENSIONS = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp"]);

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

async function recordStorageSecurityEvent(
  actorId: string,
  actorEmail: string | undefined,
  eventType: "STORAGE_OBJECT_SIGNED_URL_ISSUED" | "STORAGE_OBJECT_UPLOADED" | "STORAGE_OBJECT_DELETED",
  objectPath: string,
  metadata: Record<string, unknown> = {},
) {
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("security_monitor_events").insert({
      event_type: eventType,
      actor_id: actorId,
      actor_email: actorEmail ?? null,
      role: "ADMIN",
      metadata: {
        bucket: PRIVATE_BUCKET,
        object_path: objectPath,
        ...metadata,
      },
    });
  } catch {
    // Storage operations must not expose object metadata or secrets through errors.
  }
}

function getExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
}

function isInvestorStoragePath(path: string, prefixOnly = false): boolean {
  const parts = path.split("/");
  const allowed = new Set(["investor-kit", "investor-dividends", "investor-content"]);
  if (parts.length < (prefixOnly ? 2 : 3) || !allowed.has(parts[0])) return false;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(parts[1])) return false;
  return parts.every((part) => Boolean(part) && part !== "." && part !== "..");
}

export async function GET(_request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  const objectPath = slug.join("/");
  if (!isInvestorStoragePath(objectPath)) {
    return NextResponse.json({ detail: "Invalid file path." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.storage.from(PRIVATE_BUCKET).createSignedUrl(objectPath, 60);
  if (error || !data?.signedUrl) {
    return NextResponse.json({ detail: "File not found or unable to sign URL." }, { status: 404 });
  }

  await recordStorageSecurityEvent(auth.user.id, auth.user.email, "STORAGE_OBJECT_SIGNED_URL_ISSUED", objectPath, {
    signed_url_ttl_seconds: 60,
    delivery_confirmation: "not_available_signed_url_issuance_only",
  });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;
  const csrf = verifyCsrfToken(request);
  if (csrf) return csrf;

  const { slug } = await context.params;
  const prefix = slug.join("/");
  if (!isInvestorStoragePath(prefix, true)) {
    return NextResponse.json({ detail: "Invalid upload path." }, { status: 400 });
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ detail: "Missing file." }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ detail: "File exceeds 10 MB limit." }, { status: 413 });
  }

  const ext = getExtension(file.name);
  if (!ALLOWED_MIME_TYPES.has(file.type) || !ALLOWED_EXTENSIONS.has(ext)) {
    return NextResponse.json({ detail: "Unsupported file type." }, { status: 415 });
  }

  if (ext !== ".pdf" || file.type !== "application/pdf") {
    return NextResponse.json({ detail: "Investor documents must be PDF files." }, { status: 415 });
  }

  const maxKeyLength = prefix.startsWith("investor-content/") ? 255 : 120;
  const maxFilenameLength = Math.max(1, Math.min(120, maxKeyLength - prefix.length - 15));
  const safeName = sanitizeFilename(file.name).slice(0, maxFilenameLength) || "document.pdf";
  const storagePath = `${prefix}/${Date.now()}_${safeName}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const admin = createSupabaseAdminClient();
  const { error } = await admin.storage.from(PRIVATE_BUCKET).upload(storagePath, buffer, {
    contentType: file.type,
    upsert: false,
  });

  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  await recordStorageSecurityEvent(auth.user.id, auth.user.email, "STORAGE_OBJECT_UPLOADED", storagePath, { size_bytes: file.size, content_type: file.type });
  return NextResponse.json({ path: storagePath, size: file.size, contentType: file.type }, { status: 201, headers: { "Cache-Control": "no-store, private" } });
}

export async function DELETE(_request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;
  const csrf = verifyCsrfToken(_request);
  if (csrf) return csrf;

  const { slug } = await context.params;
  const objectPath = slug.join("/");
  if (!isInvestorStoragePath(objectPath)) {
    return NextResponse.json({ detail: "Invalid file path." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.storage.from(PRIVATE_BUCKET).remove([objectPath]);
  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  await recordStorageSecurityEvent(auth.user.id, auth.user.email, "STORAGE_OBJECT_DELETED", objectPath);
  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store, private" } });
}
