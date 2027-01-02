import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifyCsrfToken } from "@/lib/csrf";

const PRIVATE_BUCKET = "eden-bounty-private";
const PUBLIC_BUCKET = "eden-bounty-public";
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
  bucket = PRIVATE_BUCKET,
) {
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("security_monitor_events").insert({
      event_type: eventType,
      actor_id: actorId,
      actor_email: actorEmail ?? null,
      role: "ADMIN",
      metadata: {
        bucket,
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

const ACTIVE_PDF_NAMES = new Set([
  "JavaScript", "JS", "Launch", "EmbeddedFile", "EmbeddedFiles",
  "RichMedia", "SubmitForm", "ImportData",
]);

function inspectPdf(buffer: Buffer): string | null {
  if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    return "The uploaded file is not a valid PDF.";
  }
  if (!buffer.subarray(Math.max(0, buffer.length - 2048)).includes(Buffer.from("%%EOF"))) {
    return "The PDF appears to be incomplete or damaged.";
  }

  const names = /\/((?:[A-Za-z0-9._+#-]|#[0-9A-Fa-f]{2})+)/g;
  for (const match of buffer.toString("latin1").matchAll(names)) {
    const decoded = match[1].replace(/#([0-9A-Fa-f]{2})/g, (_value, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
    if (ACTIVE_PDF_NAMES.has(decoded)) {
      return "PDFs containing scripts, launch actions, embedded files or form submission are not accepted.";
    }
  }
  return null;
}

export async function GET(_request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  const objectPath = slug.join("/");
  if (!isInvestorStoragePath(objectPath)) {
    return NextResponse.json({ detail: "Invalid file path." }, { status: 400 });
  }

  const requestedBucket = new URL(_request.url).searchParams.get("bucket");
  if (requestedBucket && requestedBucket !== PRIVATE_BUCKET && requestedBucket !== PUBLIC_BUCKET) {
    return NextResponse.json({ detail: "Invalid storage bucket." }, { status: 400 });
  }
  const bucket = requestedBucket === PUBLIC_BUCKET && objectPath.startsWith("investor-content/")
    ? PUBLIC_BUCKET
    : PRIVATE_BUCKET;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.storage.from(bucket).createSignedUrl(objectPath, 60);
  if (error || !data?.signedUrl) {
    return NextResponse.json({ detail: "File not found or unable to sign URL." }, { status: 404 });
  }

  await recordStorageSecurityEvent(auth.user.id, auth.user.email, "STORAGE_OBJECT_SIGNED_URL_ISSUED", objectPath, {
    signed_url_ttl_seconds: 60,
    delivery_confirmation: "not_available_signed_url_issuance_only",
  }, bucket);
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

  const requestedBucket = new URL(request.url).searchParams.get("bucket");
  if (requestedBucket && requestedBucket !== PRIVATE_BUCKET && requestedBucket !== PUBLIC_BUCKET) {
    return NextResponse.json({ detail: "Invalid storage bucket." }, { status: 400 });
  }
  if (requestedBucket === PUBLIC_BUCKET && !prefix.startsWith("investor-content/")) {
    return NextResponse.json({ detail: "Public storage is only permitted for investor content." }, { status: 403 });
  }
  const bucket = requestedBucket === PUBLIC_BUCKET ? PUBLIC_BUCKET : PRIVATE_BUCKET;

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
  const pdfProblem = inspectPdf(buffer);
  if (pdfProblem) {
    return NextResponse.json({ detail: pdfProblem }, { status: 422 });
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.storage.from(bucket).upload(storagePath, buffer, {
    contentType: file.type,
    upsert: false,
  });

  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  await recordStorageSecurityEvent(auth.user.id, auth.user.email, "STORAGE_OBJECT_UPLOADED", storagePath, { size_bytes: file.size, content_type: file.type }, bucket);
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

  const requestedBucket = new URL(_request.url).searchParams.get("bucket");
  if (requestedBucket && requestedBucket !== PRIVATE_BUCKET && requestedBucket !== PUBLIC_BUCKET) {
    return NextResponse.json({ detail: "Invalid storage bucket." }, { status: 400 });
  }
  if (requestedBucket === PUBLIC_BUCKET && !objectPath.startsWith("investor-content/")) {
    return NextResponse.json({ detail: "Public storage is only permitted for investor content." }, { status: 403 });
  }
  const bucket = requestedBucket === PUBLIC_BUCKET ? PUBLIC_BUCKET : PRIVATE_BUCKET;
  const admin = createSupabaseAdminClient();
  const { error } = await admin.storage.from(bucket).remove([objectPath]);
  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  await recordStorageSecurityEvent(auth.user.id, auth.user.email, "STORAGE_OBJECT_DELETED", objectPath, {}, bucket);
  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store, private" } });
}
