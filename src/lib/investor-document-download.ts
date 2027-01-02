import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PRIVATE_BUCKET = "eden-bounty-private";
const PUBLIC_BUCKET = "eden-bounty-public";
const SIGNED_URL_TTL_SECONDS = 60;
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

type InvestorActor = { id: string; email?: string | null };
type InvestorDocumentTable = "investor_kit_documents" | "investor_dividends" | "investor_content";

export async function createInvestorDocumentDownloadResponse(
  actor: InvestorActor,
  table: InvestorDocumentTable,
  resource: string,
  documentId: string,
  investorScoped: boolean,
) {
  if (!UUID_PATTERN.test(documentId)) {
    return NextResponse.json({ detail: "Document not found." }, { status: 404 });
  }

  const admin = createSupabaseAdminClient();
  const columns = table === "investor_content"
    ? "id,storage_key,document_filename,is_published,is_private"
    : "id,storage_key,document_filename,is_published";
  let query = admin
    .from(table)
    .select(columns)
    .eq("id", documentId)
    .eq("is_published", true);

  if (investorScoped) query = query.eq("investor_id", actor.id);
  if (table === "investor_content") query = query.eq("status", "PUBLISHED");

  const { data: document, error } = await query.maybeSingle();
  if (error) {
    console.error("Investor document lookup failed", {
      resource,
      investorId: actor.id,
      code: error.code ?? null,
    });
    return NextResponse.json({ detail: "Unable to retrieve this document." }, { status: 500 });
  }

  if (!document?.storage_key) {
    return NextResponse.json(
      { detail: "This document is not yet available in secure cloud storage." },
      { status: 409, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  if (table === "investor_content" && document.is_private === false) {
    const { data: publicFile } = admin.storage.from(PUBLIC_BUCKET).getPublicUrl(document.storage_key);
    return NextResponse.redirect(publicFile.publicUrl, {
      headers: { "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer" },
    });
  }

  const filename = (document.document_filename || "investor-document.pdf")
    .split(/[\\/]/)
    .pop()!
    .replace(/[\\r\\n"']/g, "_")
    .slice(0, 180);

  const { data: signed, error: signingError } = await admin.storage
    .from(PRIVATE_BUCKET)
    .createSignedUrl(document.storage_key, SIGNED_URL_TTL_SECONDS, {
      download: filename || "investor-document.pdf",
    });

  if (signingError || !signed?.signedUrl) {
    console.error("Investor document signed URL creation failed", {
      resource,
      investorId: actor.id,
      code: signingError?.name ?? null,
    });
    return NextResponse.json({ detail: "Unable to download this document." }, { status: 404 });
  }

  const { error: auditError } = await admin.from("security_monitor_events").insert({
    event_type: "STORAGE_OBJECT_SIGNED_URL_ISSUED",
    actor_id: actor.id,
    actor_email: actor.email ?? null,
    role: "INVESTOR",
    metadata: {
      resource,
      bucket: PRIVATE_BUCKET,
      object_path: document.storage_key,
      signed_url_ttl_seconds: SIGNED_URL_TTL_SECONDS,
      delivery_confirmation: "not_available_signed_url_issuance_only",
    },
  });

  if (auditError) {
    console.error("Investor document download audit insert failed", {
      resource,
      investorId: actor.id,
      code: auditError.code ?? null,
    });
    return NextResponse.json(
      { detail: "Unable to audit document access. Please try again." },
      { status: 503, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  return NextResponse.redirect(signed.signedUrl, {
    headers: {
      "Cache-Control": "no-store, private",
      "Referrer-Policy": "no-referrer",
    },
  });
}
