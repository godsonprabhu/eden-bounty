import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PRIVATE_BUCKET = "eden-bounty-private";
const PUBLIC_BUCKET = "eden-bounty-public";
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const RESOURCES = {
  "kit-documents": { table: "investor_kit_documents", resource: "investor_kit_document" },
  dividends: { table: "investor_dividends", resource: "investor_dividend_document" },
  "investor-content": { table: "investor_content", resource: "investor_content_document" },
} as const;

export async function GET(
  _request: Request,
  context: { params: Promise<{ kind: string; id: string }> },
) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const { kind, id } = await context.params;
  if (!UUID_PATTERN.test(id) || !Object.hasOwn(RESOURCES, kind)) {
    return NextResponse.json({ detail: "Document not found." }, { status: 404 });
  }

  const config = RESOURCES[kind as keyof typeof RESOURCES];
  if (kind === "dividends" && auth.user.app_metadata?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ detail: "Super administrator access required." }, { status: 403 });
  }
  const admin = createSupabaseAdminClient();
  type DocumentRecord = {
    storage_key: string | null;
    document_filename: string | null;
    is_private?: boolean | null;
  };
  let document: DocumentRecord | null = null;
  let error: { code?: string } | null = null;

  if (kind === "investor-content") {
    const result = await admin
      .from("investor_content")
      .select("storage_key,document_filename,is_published,is_private")
      .eq("id", id)
      .maybeSingle();
    document = result.data as DocumentRecord | null;
    error = result.error;
  } else if (kind === "dividends") {
    const result = await admin
      .from("investor_dividends")
      .select("storage_key,document_filename,is_published")
      .eq("id", id)
      .maybeSingle();
    document = result.data as DocumentRecord | null;
    error = result.error;
  } else {
    const result = await admin
      .from("investor_kit_documents")
      .select("storage_key,document_filename,is_published")
      .eq("id", id)
      .maybeSingle();
    document = result.data as DocumentRecord | null;
    error = result.error;
  }

  if (error) {
    console.error("Admin investor document lookup failed", {
      resource: config.resource,
      code: error.code ?? null,
    });
    return NextResponse.json({ detail: "Unable to retrieve this document." }, { status: 500 });
  }

  if (!document?.storage_key) {
    return NextResponse.json({ detail: "Document is not in Supabase Storage." }, { status: 409 });
  }

  const filename = (document.document_filename || "investor-document.pdf")
    .split(/[\\/]/)
    .pop()!
    .replace(/[\\r\\n"']/g, "_")
    .slice(0, 180);

  const isPublicContent = kind === "investor-content" && document.is_private === false;
  if (isPublicContent) {
    const { data: publicFile } = admin.storage.from(PUBLIC_BUCKET).getPublicUrl(document.storage_key);
    return NextResponse.redirect(publicFile.publicUrl, {
      headers: { "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer" },
    });
  }

  const { data: signed, error: signingError } = await admin.storage
    .from(PRIVATE_BUCKET)
    .createSignedUrl(document.storage_key, 60, { download: filename || "investor-document.pdf" });

  if (signingError || !signed?.signedUrl) {
    return NextResponse.json({ detail: "Unable to download this document." }, { status: 404 });
  }

  const { error: auditError } = await admin.from("security_monitor_events").insert({
    event_type: "STORAGE_OBJECT_SIGNED_URL_ISSUED",
    actor_id: auth.user.id,
    actor_email: auth.user.email ?? null,
    role: "ADMIN",
    metadata: {
      resource: config.resource,
      bucket: PRIVATE_BUCKET,
      object_path: document.storage_key,
      signed_url_ttl_seconds: 60,
      delivery_confirmation: "not_available_signed_url_issuance_only",
    },
  });

  if (auditError) {
    return NextResponse.json({ detail: "Unable to audit document access. Please try again." }, { status: 503 });
  }

  return NextResponse.redirect(signed.signedUrl, {
    headers: { "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer" },
  });
}
