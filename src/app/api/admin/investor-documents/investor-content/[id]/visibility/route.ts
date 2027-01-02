import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { verifyCsrfToken } from "@/lib/csrf";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PRIVATE_BUCKET = "eden-bounty-private";
const PUBLIC_BUCKET = "eden-bounty-public";
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;
  const csrf = verifyCsrfToken(request);
  if (csrf) return csrf;

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ detail: "Investor content not found." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body.is_private !== "boolean") {
    return NextResponse.json({ detail: "is_private must be a boolean." }, { status: 422 });
  }

  const admin = createSupabaseAdminClient();
  const { data: current, error: lookupError } = await admin
    .from("investor_content")
    .select("id,storage_key,is_private,document_filename,document_url")
    .eq("id", id)
    .maybeSingle();

  if (lookupError) {
    return NextResponse.json({ detail: "Unable to retrieve investor content." }, { status: 500 });
  }
  if (!current) {
    return NextResponse.json({ detail: "Investor content not found." }, { status: 404 });
  }

  const targetPrivate = body.is_private as boolean;
  if (!current.storage_key && current.document_url && current.is_private !== targetPrivate) {
    return NextResponse.json(
      { detail: "Migrate the legacy attachment before changing its visibility." },
      { status: 409 },
    );
  }
  if (!current.storage_key || current.is_private === targetPrivate) {
    const { data, error } = await admin
      .from("investor_content")
      .update({ is_private: targetPrivate, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error) {
      return NextResponse.json({ detail: "Unable to update document visibility." }, { status: 500 });
    }
    return NextResponse.json({
      data: {
        ...data,
        document_url: current.storage_key
          ? `/api/admin/investor-documents/investor-content/${id}/download`
          : null,
        storage_status: current.storage_key ? "READY" : "NO_FILE",
        has_document: Boolean(current.storage_key),
      },
    });
  }

  const sourceBucket = current.is_private ? PRIVATE_BUCKET : PUBLIC_BUCKET;
  const targetBucket = targetPrivate ? PRIVATE_BUCKET : PUBLIC_BUCKET;
  const { data: sourceFile, error: downloadError } = await admin.storage
    .from(sourceBucket)
    .download(current.storage_key);

  if (downloadError || !sourceFile) {
    return NextResponse.json(
      { detail: "The current attachment is missing from its storage bucket. Visibility was not changed." },
      { status: 409 },
    );
  }

  const fileBytes = Buffer.from(await sourceFile.arrayBuffer());
  if (fileBytes.length <= 0 || fileBytes.length > 10 * 1024 * 1024) {
    return NextResponse.json({ detail: "The stored attachment is outside the permitted size range." }, { status: 422 });
  }

  const { error: uploadError } = await admin.storage.from(targetBucket).upload(
    current.storage_key,
    fileBytes,
    { contentType: "application/pdf", upsert: true },
  );
  if (uploadError) {
    return NextResponse.json({ detail: "Unable to move the attachment to the requested visibility bucket." }, { status: 500 });
  }

  const { error: sourceCleanupError } = await admin.storage
    .from(sourceBucket)
    .remove([current.storage_key]);
  if (sourceCleanupError) {
    await admin.storage.from(targetBucket).remove([current.storage_key]);
    return NextResponse.json(
      { detail: "The old attachment could not be removed, so visibility was not changed." },
      { status: 503 },
    );
  }

  const { data: updated, error: updateError } = await admin
    .from("investor_content")
    .update({ is_private: targetPrivate, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();

  if (updateError) {
    const { error: restoreError } = await admin.storage.from(sourceBucket).upload(
      current.storage_key,
      fileBytes,
      { contentType: sourceFile.type || "application/pdf", upsert: true },
    );
    await admin.storage.from(targetBucket).remove([current.storage_key]);
    if (restoreError) {
      console.error("Investor content source restore failed after visibility update error", {
        contentId: id,
        sourceBucket,
        code: restoreError.name ?? null,
      });
    }
    return NextResponse.json(
      { detail: "Visibility update failed. The original attachment was restored where possible." },
      { status: 500 },
    );
  }

  const { error: auditError } = await admin.from("security_monitor_events").insert([
    {
      event_type: "STORAGE_OBJECT_UPLOADED",
      actor_id: auth.user.id,
      actor_email: auth.user.email ?? null,
      role: "ADMIN",
      metadata: {
        bucket: targetBucket,
        object_path: current.storage_key,
        operation: "investor_content_visibility_move",
        is_private: targetPrivate,
      },
    },
    {
      event_type: "STORAGE_OBJECT_DELETED",
      actor_id: auth.user.id,
      actor_email: auth.user.email ?? null,
      role: "ADMIN",
      metadata: {
        bucket: sourceBucket,
        object_path: current.storage_key,
        operation: "investor_content_visibility_move",
      },
    },
  ]);
  if (auditError) {
    console.error("Investor content visibility audit insert failed", {
      contentId: id,
      code: auditError.code ?? null,
    });
  }

  return NextResponse.json({
    data: {
      ...updated,
      document_url: `/api/admin/investor-documents/investor-content/${id}/download`,
      storage_status: "READY",
      has_document: true,
    },
  });
}
