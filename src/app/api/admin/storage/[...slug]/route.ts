import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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

function getExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
}

function hasExpectedFileSignature(bytes: Buffer, mimeType: string): boolean {
  if (mimeType === "application/pdf") return bytes.subarray(0, 5).equals(Buffer.from("%PDF-"));
  if (mimeType === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mimeType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === "image/webp") {
    return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  }
  return false;
}

export async function GET(_request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  const objectPath = slug.join("/");
  if (!objectPath || objectPath.includes("..")) {
    return NextResponse.json({ detail: "Invalid file path." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.storage.from(PRIVATE_BUCKET).createSignedUrl(objectPath, 60);
  if (error || !data?.signedUrl) {
    return NextResponse.json({ detail: "File not found or unable to sign URL." }, { status: 404 });
  }

  return NextResponse.redirect(data.signedUrl);
}

export async function POST(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  const prefix = slug.join("/");
  if (!prefix || prefix.includes("..")) {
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

  const safeName = sanitizeFilename(file.name);
  const storagePath = `${prefix}/${Date.now()}_${safeName}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  if (!hasExpectedFileSignature(buffer, file.type)) {
    return NextResponse.json({ detail: "File contents do not match the declared file type." }, { status: 415 });
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.storage.from(PRIVATE_BUCKET).upload(storagePath, buffer, {
    contentType: file.type,
    upsert: false,
  });

  if (error) {
    return NextResponse.json({ detail: "Unable to store the uploaded file." }, { status: 500 });
  }

  return NextResponse.json({ path: storagePath, size: file.size, contentType: file.type }, { status: 201 });
}

export async function DELETE(_request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const auth = await requireAdminUser();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  const objectPath = slug.join("/");
  if (!objectPath || objectPath.includes("..")) {
    return NextResponse.json({ detail: "Invalid file path." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.storage.from(PRIVATE_BUCKET).remove([objectPath]);
  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
