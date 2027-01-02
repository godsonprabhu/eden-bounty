import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PRIVATE_BUCKET = "eden-bounty-private";
const SIGNED_URL_TTL_SECONDS = 60;

function safeDownloadFilename(value: string): string {
  const basename = value.split(/[\\/]/).pop() ?? "investor-document.pdf";
  return basename.replace(/[\r\n\"']/g, "_").slice(0, 180) || "investor-document.pdf";
}

async function recordDownloadRequest(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  actor: { id: string; email?: string | null },
  objectPath: string,
) {
  const { error } = await admin.from("security_monitor_events").insert({
    event_type: "STORAGE_OBJECT_SIGNED_URL_ISSUED",
    actor_id: actor.id,
    actor_email: actor.email ?? null,
    role: "INVESTOR",
    metadata: {
      resource: "investor_document",
      bucket: PRIVATE_BUCKET,
      object_path: objectPath,
      signed_url_ttl_seconds: SIGNED_URL_TTL_SECONDS,
      delivery_confirmation: "not_available_signed_url_issuance_only",
    },
  });
  return !error;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ detail: "Document not found." }, { status: 404 });
  }

  const admin = createSupabaseAdminClient();
  const { data: document, error: documentError } = await admin
    .from("investor_documents")
    .select("storage_key,original_filename")
    .eq("id", id)
    .eq("investor_id", auth.user.id)
    .eq("is_published", true)
    .maybeSingle();

  if (documentError) {
    console.error("Investor document download lookup failed", {
      investorId: auth.user.id,
      code: documentError.code ?? null,
    });
    return NextResponse.json({ detail: "Unable to retrieve this document." }, { status: 500 });
  }

  if (!document?.storage_key) {
    return NextResponse.json({ detail: "Document not found." }, { status: 404 });
  }

  const filename = safeDownloadFilename(document.original_filename);
  const { data: signed, error: signingError } = await admin.storage
    .from(PRIVATE_BUCKET)
    .createSignedUrl(document.storage_key, SIGNED_URL_TTL_SECONDS, { download: filename });

  if (signingError || !signed?.signedUrl) {
    console.error("Investor document signed URL creation failed", {
      investorId: auth.user.id,
      code: signingError?.name ?? null,
    });
    return NextResponse.json({ detail: "Unable to download this document." }, { status: 404 });
  }

  const auditRecorded = await recordDownloadRequest(admin, auth.user, document.storage_key);
  if (!auditRecorded) {
    return NextResponse.json(
      { detail: "Unable to audit document access. Please try again." },
      { status: 503, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  return NextResponse.redirect(signed.signedUrl, {
    headers: { "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer" },
  });
}
