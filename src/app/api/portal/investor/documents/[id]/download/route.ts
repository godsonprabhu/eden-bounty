import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PRIVATE_BUCKET = "eden-bounty-private";
const SIGNED_URL_TTL_SECONDS = 60;

function safeDownloadFilename(value: string): string {
  return value.replace(/[\\/\r\n"]/g, "_").slice(0, 180) || "investor-document";
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const admin = createSupabaseAdminClient();

  // The service-role lookup is constrained by both document ID and the
  // authenticated investor ID. Never accept a storage key from the browser.
  const { data: document, error: documentError } = await admin
    .from("investor_documents")
    .select("id, investor_id, original_filename, storage_key, is_published")
    .eq("id", id)
    .eq("investor_id", auth.user.id)
    .eq("is_published", true)
    .maybeSingle();

  if (documentError || !document || !document.storage_key) {
    return NextResponse.json({ detail: "Document not found." }, { status: 404 });
  }

  const { data: signed, error: signError } = await admin.storage
    .from(PRIVATE_BUCKET)
    .createSignedUrl(document.storage_key, SIGNED_URL_TTL_SECONDS, {
      download: safeDownloadFilename(document.original_filename),
    });

  if (signError || !signed?.signedUrl) {
    return NextResponse.json({ detail: "Unable to prepare document download." }, { status: 404 });
  }

  // This records issuance only. Supabase signed URLs do not provide proof
  // that the browser completed or saved the file.
  const { error: auditError } = await admin.from("security_monitor_events").insert({
    event_type: "STORAGE_OBJECT_SIGNED_URL_ISSUED",
    actor_id: auth.user.id,
    actor_email: auth.user.email ?? null,
    role: "INVESTOR",
    metadata: {
      resource: "investor_document",
      document_id: document.id,
      bucket: PRIVATE_BUCKET,
      signed_url_ttl_seconds: SIGNED_URL_TTL_SECONDS,
      delivery_confirmation: "not_available_signed_url_issuance_only",
    },
  });

  if (auditError) {
    console.error("Investor document access audit insert failed", {
      investorId: auth.user.id,
      documentId: document.id,
      code: auditError.code ?? null,
    });
    return NextResponse.json({ detail: "Unable to audit document access. Please try again." }, { status: 503 });
  }

  return NextResponse.redirect(signed.signedUrl, {
    headers: {
      "Cache-Control": "no-store, private",
      "Referrer-Policy": "no-referrer",
    },
  });
}
