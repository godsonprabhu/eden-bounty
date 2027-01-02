import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifyCsrfToken } from "@/lib/csrf";
import {
  resolveResource,
  getResource,
  stripServerControlledFields,
  type CmsResourceConfig,
} from "./resources";

// ----------------------------------------------------------------------
// Authorization
// ----------------------------------------------------------------------

export function checkAuthorization(
  auth: Awaited<ReturnType<typeof requireAdminUser>>,
  resource: CmsResourceConfig,
): NextResponse | null {
  if (auth.error != null) {
    return auth.error as NextResponse;
  }

  const callerRole = (auth.user.app_metadata?.role as string | undefined) || "";
  if (resource.requireSuperAdmin && callerRole !== "SUPER_ADMIN") {
    return NextResponse.json(
      { detail: "Super administrator access required for this resource." },
      { status: 403 },
    );
  }

  return null;
}

// ----------------------------------------------------------------------
// Response helpers
// ----------------------------------------------------------------------

function notFound(detail = "Not found") {
  return NextResponse.json({ detail }, { status: 404 });
}

function badRequest(detail: string) {
  return NextResponse.json({ detail }, { status: 400 });
}

function unprocessable(detail: string) {
  return NextResponse.json({ detail }, { status: 422 });
}

function normalizeAdminDocumentRecord(table: string, value: unknown) {
  if (!value || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  const kinds: Record<string, string> = {
    investor_kit_documents: "kit-documents",
    investor_dividends: "dividends",
    investor_content: "investor-content",
  };
  const kind = kinds[table];
  if (!kind) return value;

  const storageReady = typeof record.storage_key === "string" && record.storage_key.length > 0;
  const legacyAttachment = typeof record.document_url === "string" && record.document_url.length > 0;
  const id = typeof record.id === "string" ? record.id : "";
  return {
    ...record,
    document_url: storageReady && id
      ? `/api/admin/investor-documents/${kind}/${encodeURIComponent(id)}/download`
      : null,
    storage_status: storageReady ? "READY" : legacyAttachment ? "LEGACY_STORAGE" : "NO_FILE",
    has_document: storageReady || legacyAttachment,
  };
}

// ----------------------------------------------------------------------
// GET (read-only, no CSRF required)
// ----------------------------------------------------------------------

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string[] }> },
) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const { slug } = await context.params;
  const resolved = resolveResource(slug);
  if (!resolved) return notFound();

  const resource = getResource(resolved.table);
  if (!resource) return notFound();

  const authz = checkAuthorization(auth, resource);
  if (authz) return authz;

  const admin = createSupabaseAdminClient();
  let query = admin.from(resource.table).select(resource.getColumns.join(", "));

  if (resolved.investorId) {
    query = query.eq("investor_id", resolved.investorId);
  }
  if (resolved.id) {
    query = query.eq(resource.idColumn, resolved.id);
  }

  const { data, error } = await query;
  if (error) return badRequest(error.message);

  const normalized = (data ?? []).map((record: unknown) =>
    normalizeAdminDocumentRecord(resource.table, record)
  );

  return NextResponse.json({
    data: resolved.id ? (normalized[0] ?? null) : normalized,
  });
}

// ----------------------------------------------------------------------
// POST (create or action)
// ----------------------------------------------------------------------

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string[] }> },
) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const csrf = verifyCsrfToken(request);
  if (csrf) return csrf;

  const { slug } = await context.params;
  const resolved = resolveResource(slug);
  if (!resolved) return notFound();

  const resource = getResource(resolved.table);
  if (!resource) return notFound();

  const authz = checkAuthorization(auth, resource);
  if (authz) return authz;

  // Publish action
  if (resolved.action === "publish" && resolved.id) {
    const body = await request.json().catch(() => ({}));
    const isPublished = body?.is_published ?? true;
    const admin = createSupabaseAdminClient();
    const updatePayload: Record<string, unknown> = {
      is_published: isPublished,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await admin
      .from(resource.table)
      .update(updatePayload)
      .eq(resource.idColumn, resolved.id)
      .select()
      .single();
    if (error) return badRequest(error.message);
    return NextResponse.json({ data }, { status: 200 });
  }

  // Create
  const body = await request.json().catch(() => ({}));
  const parsed = resource.insertSchema.safeParse(stripServerControlledFields(body));
  if (!parsed.success) {
    return unprocessable("Invalid payload.");
  }

  const insertPayload: Record<string, unknown> = {
    ...(parsed.data as Record<string, unknown>),
  };
  if (resolved.investorId) {
    insertPayload.investor_id = resolved.investorId;
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from(resource.table)
    .insert(insertPayload)
    .select()
    .single();
  if (error) return badRequest(error.message);

  return NextResponse.json({ data }, { status: 201 });
}

// ----------------------------------------------------------------------
// PUT (full/partial update, matches frontend PUT calls)
// ----------------------------------------------------------------------

export async function PUT(
  request: Request,
  context: { params: Promise<{ slug: string[] }> },
) {
  return PATCH(request, context);
}

// ----------------------------------------------------------------------
// PATCH (partial update or special action)
// ----------------------------------------------------------------------

export async function PATCH(
  request: Request,
  context: { params: Promise<{ slug: string[] }> },
) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const csrf = verifyCsrfToken(request);
  if (csrf) return csrf;

  const { slug } = await context.params;
  const resolved = resolveResource(slug);
  if (!resolved) return notFound();

  const resource = getResource(resolved.table);
  if (!resource) return notFound();

  const authz = checkAuthorization(auth, resource);
  if (authz) return authz;

  if (!resolved.id) {
    return badRequest("Record ID is required for update.");
  }

  // Special action: publish
  if (resolved.action === "publish") {
    const body = await request.json().catch(() => ({}));
    const admin = createSupabaseAdminClient();
    const updatePayload: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (typeof body?.is_published === "boolean") {
      updatePayload.is_published = body.is_published;
    } else if (typeof body?.is_active === "boolean") {
      updatePayload.is_active = body.is_active;
    } else {
      updatePayload.is_published = true;
    }

    const { data, error } = await admin
      .from(resource.table)
      .update(updatePayload)
      .eq(resource.idColumn, resolved.id)
      .select()
      .single();
    if (error) return badRequest(error.message);
    return NextResponse.json({ data }, { status: 200 });
  }

  // Special action: visibility (investor-content)
  if (resolved.action === "visibility" && resolved.table === "investor_content") {
    const body = await request.json().catch(() => ({}));
    if (typeof body?.is_private !== "boolean") {
      return unprocessable("is_private is required for visibility update.");
    }
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from(resource.table)
      .update({ is_private: body.is_private, updated_at: new Date().toISOString() })
      .eq(resource.idColumn, resolved.id)
      .select()
      .single();
    if (error) return badRequest(error.message);
    return NextResponse.json({ data }, { status: 200 });
  }

  // Special action: status (investor-comments)
  if (resolved.action === "status" && resolved.table === "investor_comments") {
    const body = await request.json().catch(() => ({}));
    const statusUpdate: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body?.status === "string") {
      statusUpdate.status = body.status;
    }
    if (body?.admin_notes !== undefined) {
      statusUpdate.admin_notes = body.admin_notes;
    }
    if (Object.keys(statusUpdate).length <= 2) {
      return unprocessable("status or admin_notes is required.");
    }
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from(resource.table)
      .update(statusUpdate)
      .eq(resource.idColumn, resolved.id)
      .select()
      .single();
    if (error) return badRequest(error.message);
    return NextResponse.json({ data }, { status: 200 });
  }

  // Standard field update
  const body = await request.json().catch(() => ({}));
  const parsed = resource.updateSchema.safeParse(stripServerControlledFields(body));
  if (!parsed.success) {
    return unprocessable("Invalid payload.");
  }

  const updatePayload: Record<string, unknown> = {
    ...(parsed.data as Record<string, unknown>),
    updated_at: new Date().toISOString(),
  };

  if (resource.investorScoped && resolved.investorId) {
    updatePayload.investor_id = resolved.investorId;
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from(resource.table)
    .update(updatePayload)
    .eq(resource.idColumn, resolved.id)
    .select()
    .single();
  if (error) return badRequest(error.message);

  return NextResponse.json({ data }, { status: 200 });
}

// ----------------------------------------------------------------------
// DELETE
// ----------------------------------------------------------------------

export async function DELETE(
  request: Request,
  context: { params: Promise<{ slug: string[] }> },
) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const csrf = verifyCsrfToken(request);
  if (csrf) return csrf;

  const { slug } = await context.params;
  const resolved = resolveResource(slug);
  if (!resolved || !resolved.id) return notFound();

  const resource = getResource(resolved.table);
  if (!resource) return notFound();

  const authz = checkAuthorization(auth, resource);
  if (authz) return authz;

  if (!resource.deletable) {
    return NextResponse.json(
      { detail: "Deletion is not supported for this resource." },
      { status: 403 },
    );
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from(resource.table)
    .delete()
    .eq(resource.idColumn, resolved.id);
  if (error) return badRequest(error.message);

  return NextResponse.json({ success: true }, { status: 200 });
}
