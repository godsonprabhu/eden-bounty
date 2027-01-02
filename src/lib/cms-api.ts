/**
 * EDEN BOUNTY Sdn. Bhd. — CMS & Content Management API Client
 * Type-safe interface for Investor Content, Services, and Company Management.
 */

// Always use the same-origin Next.js rewrite so session cookies remain first-party.
const API_BASE_URL = "";
const PRIVATE_INVESTOR_BUCKET = "eden-bounty-private";
const PUBLIC_INVESTOR_BUCKET = "eden-bounty-public";

// ----------------------------------------------------------------------
// CSRF token management
// ----------------------------------------------------------------------

let cachedCsrfToken: string | null = null;

async function getCsrfToken(): Promise<string | null> {
  if (cachedCsrfToken) return cachedCsrfToken;
  try {
    const res = await fetch(`${API_BASE_URL}/api/csrf`, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "include",
      cache: "no-store",
    });
    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as { csrf_token?: string };
      if (json.csrf_token) {
        cachedCsrfToken = json.csrf_token;
        return cachedCsrfToken;
      }
    }
  } catch {
    // CSRF token fetch failed; callers will proceed without it and receive 403 if required.
  }
  return null;
}

async function ensureCsrfToken(csrfToken: string | null): Promise<string | null> {
  if (csrfToken) return csrfToken;
  return getCsrfToken();
}

export interface Envelope<T> {
  data: T;
  message?: string | null;
}

// ----------------------------------------------------------------------
// 1. Investor Content Types
// ----------------------------------------------------------------------

export interface InvestorContentItem {
  id: string;
  section: string;
  title: string;
  financial_year?: number | null;
  fiscal_year?: number | null;
  category?: string | null;
  description?: string | null;
  subtitle?: string | null;
  quarter?: string | null;
  metrics?: Record<string, unknown> | null;
  agenda?: string | string[] | null;
  event_date?: string | null;
  published_date?: string | null;
  effective_date?: string | null;
  priority?: "NORMAL" | "HIGH" | "URGENT" | string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED" | string;
  is_published: boolean;
  document_url?: string | null;
  document_filename?: string | null;
  document_size?: string | null;
  storage_key?: string | null;
  storage_status?: "READY" | "LEGACY_STORAGE" | "NO_FILE";
  cover_image_url?: string | null;
  display_order: number;
  is_private: boolean;
  migration_status: string;
  has_document: boolean;
  published_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvestorContentPayload {
  section: string;
  title: string;
  financial_year?: number | null;
  fiscal_year?: number | null;
  category?: string | null;
  description?: string | null;
  subtitle?: string | null;
  quarter?: string | null;
  metrics?: Record<string, unknown> | null;
  agenda?: string | string[] | null;
  event_date?: string | null;
  published_date?: string | null;
  effective_date?: string | null;
  priority?: "NORMAL" | "HIGH" | "URGENT" | string | null;
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED" | string;
  is_published?: boolean;
  document_url?: string | null;
  document_filename?: string | null;
  document_size?: string | null;
  cover_image_url?: string | null;
  display_order?: number;
  is_private?: boolean;
}

// ----------------------------------------------------------------------
// 2. Services Types
// ----------------------------------------------------------------------

export interface ServiceSpecification {
  label: string;
  value: string;
}

export interface ServiceDocument {
  title: string;
  url: string;
  size?: string;
  type?: string;
}

export interface ServiceItem {
  id: string;
  code?: string | null;
  name: string;
  sector?: string | null;
  accent_color?: string | null;
  image: string;
  images?: string[] | null;
  description: string;
  scope_focus?: string | null;
  highlights?: string[] | null;
  capabilities?: string[] | null;
  product_offerings?: string[] | null;
  packaging_options?: string[] | null;
  specifications?: ServiceSpecification[] | null;
  target_customers?: string[] | null;
  applications?: string[] | null;
  documents?: ServiceDocument[] | null;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ServicePayload {
  id?: string;
  code?: string | null;
  name: string;
  sector?: string | null;
  accent_color?: string | null;
  image: string;
  images?: string[] | null;
  description: string;
  scope_focus?: string | null;
  highlights?: string[] | null;
  capabilities?: string[] | null;
  product_offerings?: string[] | null;
  packaging_options?: string[] | null;
  specifications?: ServiceSpecification[] | null;
  target_customers?: string[] | null;
  applications?: string[] | null;
  documents?: ServiceDocument[] | null;
  display_order?: number;
  is_active?: boolean;
}

// ----------------------------------------------------------------------
// 3. Company & Director Types
// ----------------------------------------------------------------------

export interface CoreValue {
  title: string;
  description: string;
}

export interface ContactLabelValue {
  label: string;
  value: string;
}

export interface CompanySetting {
  id: number;
  legal_name: string;
  registration_number: string;
  description?: string | null;
  about?: string | null;
  mission?: string | null;
  vision?: string | null;
  core_values?: CoreValue[] | null;
  registered_address?: string | null;
  office_address?: string | null;
  corporate_email?: string | null;
  telephone?: string | null;
  other_contacts?: ContactLabelValue[] | null;
  website?: string | null;
  enquiry_contact?: Record<string, string> | null;
  incorporation_details?: string | null;
  media?: Record<string, string> | null;
  updated_at: string;
}

export interface DirectorItem {
  id: string;
  full_name: string;
  designation: string;
  category: string;
  photo_url?: string | null;
  photo_storage_key?: string | null;
  bio?: string | null;
  experience?: string | null;
  linkedin_url?: string | null;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DirectorPayload {
  full_name: string;
  designation: string;
  category: string;
  photo_url?: string | null;
  bio?: string | null;
  experience?: string | null;
  linkedin_url?: string | null;
  display_order?: number;
  is_active?: boolean;
}

// ----------------------------------------------------------------------
// Generic Request Helper
// ----------------------------------------------------------------------

async function handleCmsResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errorDetail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err.detail) {
        errorDetail = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
      } else if (err.message) {
        errorDetail = err.message;
      }
    } catch {
      // non-JSON
    }
    throw new Error(errorDetail);
  }
  return res.json();
}

function makeHeaders(csrfToken?: string | null, isJson = true): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (isJson) {
    headers["Content-Type"] = "application/json";
  }
  if (csrfToken) {
    headers["X-CSRF-Token"] = csrfToken;
  }
  return headers;
}


interface PrivateStorageUploadResult {
  path: string;
  size: number;
  contentType: string;
}

async function uploadPrivateInvestorFile(
  prefix: string,
  file: File,
  csrfToken: string | null,
  bucket = PRIVATE_INVESTOR_BUCKET,
): Promise<PrivateStorageUploadResult> {
  const form = new FormData();
  form.append("file", file);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (csrfToken) headers["X-CSRF-Token"] = csrfToken;

  const res = await fetch(`${API_BASE_URL}/api/admin/storage/${prefix}?bucket=${encodeURIComponent(bucket)}`, {
    method: "POST",
    headers,
    credentials: "include",
    body: form,
  });
  return handleCmsResponse<PrivateStorageUploadResult>(res);
}

async function deletePrivateInvestorFile(
  storageKey: string,
  csrfToken: string | null,
  bucket = PRIVATE_INVESTOR_BUCKET,
): Promise<void> {
  const encodedPath = storageKey.split("/").map(encodeURIComponent).join("/");
  const res = await fetch(`${API_BASE_URL}/api/admin/storage/${encodedPath}?bucket=${encodeURIComponent(bucket)}`, {
    method: "DELETE",
    headers: makeHeaders(csrfToken, false),
    credentials: "include",
  });
  await handleCmsResponse(res);
}

async function fetchAdminCmsRecord<T>(
  resourcePath: string,
  csrfToken: string | null,
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/${resourcePath}`, {
    headers: makeHeaders(csrfToken, false),
    credentials: "include",
    cache: "no-store",
  });
  const env = await handleCmsResponse<Envelope<T>>(res);
  return env.data;
}

function ensureLegacyDocumentMigrated(record: {
  storage_key?: string | null;
  storage_status?: "READY" | "LEGACY_STORAGE" | "NO_FILE";
}) {
  if (!record.storage_key && record.storage_status === "LEGACY_STORAGE") {
    throw new Error(
      "This attachment is still on legacy file storage. Migrate the existing file before replacing, detaching, or deleting it.",
    );
  }
}

// ----------------------------------------------------------------------
// Investor Content API Calls
// ----------------------------------------------------------------------

export async function fetchAdminInvestorContent(
  section?: string,
  csrfToken?: string | null
): Promise<InvestorContentItem[]> {
  const q = section ? `?section=${encodeURIComponent(section)}` : "";
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investor-content${q}`, {
    method: "GET",
    headers: makeHeaders(csrfToken, false),
    credentials: "include",
  });
  const env = await handleCmsResponse<Envelope<InvestorContentItem[]>>(res);
  return env.data;
}

export async function createAdminInvestorContent(
  payload: InvestorContentPayload,
  csrfToken: string | null
): Promise<InvestorContentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investor-content`, {
    method: "POST",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = await handleCmsResponse<Envelope<InvestorContentItem>>(res);
  return env.data;
}

export async function updateAdminInvestorContent(
  id: string,
  payload: Partial<InvestorContentPayload>,
  csrfToken: string | null
): Promise<InvestorContentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investor-content/${id}`, {
    method: "PUT",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = await handleCmsResponse<Envelope<InvestorContentItem>>(res);
  return env.data;
}

export async function togglePublishInvestorContent(
  id: string,
  isPublished: boolean,
  csrfToken: string | null
): Promise<InvestorContentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investor-content/${id}/publish`, {
    method: "POST",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify({ is_published: isPublished }),
  });
  const env = await handleCmsResponse<Envelope<InvestorContentItem>>(res);
  return env.data;
}

export async function deleteAdminInvestorContent(
  id: string,
  csrfToken: string | null
): Promise<void> {
  const token = await ensureCsrfToken(csrfToken);
  const current = await fetchAdminCmsRecord<InvestorContentItem>(`investor-content/${encodeURIComponent(id)}`, token);
  ensureLegacyDocumentMigrated(current);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investor-content/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: makeHeaders(token, true),
    credentials: "include",
  });
  await handleCmsResponse(res);
  if (current.storage_key) {
    const oldBucket = current.is_private ? PRIVATE_INVESTOR_BUCKET : PUBLIC_INVESTOR_BUCKET;
    await deletePrivateInvestorFile(current.storage_key, token, oldBucket).catch(() => undefined);
  }
}

// ----------------------------------------------------------------------
// Services API Calls
// ----------------------------------------------------------------------

export async function fetchAdminServices(csrfToken?: string | null): Promise<ServiceItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/services`, {
    method: "GET",
    headers: makeHeaders(csrfToken, false),
    credentials: "include",
  });
  const env = await handleCmsResponse<Envelope<ServiceItem[]>>(res);
  return env.data;
}

export async function createAdminService(
  payload: ServicePayload,
  csrfToken: string | null
): Promise<ServiceItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/services`, {
    method: "POST",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = await handleCmsResponse<Envelope<ServiceItem>>(res);
  return env.data;
}

export async function updateAdminService(
  id: string,
  payload: Partial<ServicePayload>,
  csrfToken: string | null
): Promise<ServiceItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/services/${id}`, {
    method: "PUT",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = await handleCmsResponse<Envelope<ServiceItem>>(res);
  return env.data;
}

export async function togglePublishService(
  id: string,
  isActive: boolean,
  csrfToken: string | null
): Promise<ServiceItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/services/${id}/publish`, {
    method: "PATCH",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify({ is_active: isActive }),
  });
  const env = await handleCmsResponse<Envelope<ServiceItem>>(res);
  return env.data;
}

export async function deleteAdminService(
  id: string,
  csrfToken: string | null
): Promise<void> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/services/${id}`, {
    method: "DELETE",
    headers: makeHeaders(token, true),
    credentials: "include",
  });
  await handleCmsResponse(res);
}

// ----------------------------------------------------------------------
// Company Profile & Directors API Calls
// ----------------------------------------------------------------------

export async function fetchAdminCompanyProfile(csrfToken?: string | null): Promise<CompanySetting> {
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/company/profile`, {
    method: "GET",
    headers: makeHeaders(csrfToken, false),
    credentials: "include",
  });
  const env = await handleCmsResponse<Envelope<CompanySetting>>(res);
  return env.data;
}

export async function updateAdminCompanyProfile(
  payload: Partial<CompanySetting>,
  csrfToken: string | null
): Promise<CompanySetting> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/company/profile`, {
    method: "PUT",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = await handleCmsResponse<Envelope<CompanySetting>>(res);
  return env.data;
}

export async function fetchAdminDirectors(csrfToken?: string | null): Promise<DirectorItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/company/directors`, {
    method: "GET",
    headers: makeHeaders(csrfToken, false),
    credentials: "include",
  });
  const env = await handleCmsResponse<Envelope<DirectorItem[]>>(res);
  return env.data;
}

export async function createAdminDirector(
  payload: DirectorPayload,
  csrfToken: string | null
): Promise<DirectorItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/company/directors`, {
    method: "POST",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = await handleCmsResponse<Envelope<DirectorItem>>(res);
  return env.data;
}

export async function updateAdminDirector(
  id: string,
  payload: Partial<DirectorPayload>,
  csrfToken: string | null
): Promise<DirectorItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/company/directors/${id}`, {
    method: "PUT",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = await handleCmsResponse<Envelope<DirectorItem>>(res);
  return env.data;
}

export async function deleteAdminDirector(
  id: string,
  csrfToken: string | null
): Promise<void> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/company/directors/${id}`, {
    method: "DELETE",
    headers: makeHeaders(token, true),
    credentials: "include",
  });
  await handleCmsResponse(res);
}

// ----------------------------------------------------------------------
// Investor Comments (Feedback / Questions) API Calls
// ----------------------------------------------------------------------

export interface InvestorCommentItem {
  id: string;
  investor_id: string;
  subject: string;
  comment: string;
  status: "NEW" | "REVIEWED" | "REPLIED";
  created_at: string;
  updated_at: string;
}

export interface AdminInvestorCommentItem extends InvestorCommentItem {
  investor_email: string;
  investor_name: string;
  admin_notes: string | null;
}

export interface InvestorAlertPreferences {
  email: string;
  disclosure: boolean;
  financial_statement: boolean;
  annual_report: boolean;
  announcements: boolean;
  consent: boolean;
  updated_at?: string;
}

export async function fetchInvestorAlertPreferences(): Promise<InvestorAlertPreferences | null> {
  const res = await fetch("/api/investor/alerts", {
    headers: { Accept: "application/json" },
    credentials: "include",
  });
  if (!res.ok) return null;
  const env = await res.json();
  return env.data || null;
}

export async function saveInvestorAlertPreferences(payload: {
  email: string;
  publications: string[];
  consent: boolean;
}): Promise<void> {
  const res = await fetch("/api/investor/alerts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to update alert preferences.");
  }
}

export async function submitInvestorComment(payload: {
  subject?: string;
  comment: string;
}): Promise<InvestorCommentItem> {
  const res = await fetch(`${API_BASE_URL}/api/portal/investor/comments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorCommentItem };
  return env.data;
}

export async function fetchMyInvestorComments(): Promise<InvestorCommentItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/portal/investor/comments`, {
    headers: {
      Accept: "application/json",
    },
    credentials: "include",
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorCommentItem[] };
  return env.data || [];
}

export async function fetchAdminInvestorComments(params?: {
  status?: string;
  search?: string;
}): Promise<AdminInvestorCommentItem[]> {
  const q = new URLSearchParams();
  if (params?.status && params.status !== "ALL") {
    q.set("status", params.status);
  }
  if (params?.search && params.search.trim()) {
    q.set("search", params.search.trim());
  }
  const url = `${API_BASE_URL}/api/admin/cms/investor-comments${q.toString() ? `?${q.toString()}` : ""}`;
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
    },
    credentials: "include",
  });
  const env = (await handleCmsResponse(res)) as { data: AdminInvestorCommentItem[] };
  return env.data || [];
}

export async function updateAdminInvestorCommentStatus(
  commentId: string,
  payload: {
    status?: "NEW" | "REVIEWED" | "REPLIED";
    admin_notes?: string | null;
  },
  csrfToken: string | null
): Promise<AdminInvestorCommentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investor-comments/${commentId}/status`, {
    method: "PATCH",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = (await handleCmsResponse(res)) as { data: AdminInvestorCommentItem };
  return env.data;
}

// ----------------------------------------------------------------------
// 6. Investor-Specific Kit & Dividend Management
// ----------------------------------------------------------------------

export interface InvestorOptionItem {
  id: string;
  email: string;
  full_name: string;
  company_name?: string | null;
  is_active: boolean;
}

export interface InvestorKitDocumentItem {
  id: string;
  investor_id: string;
  title: string;
  description?: string | null;
  category: string;
  financial_year?: number | null;
  document_url?: string | null;
  document_filename?: string | null;
  document_size?: string | null;
  storage_key?: string | null;
  storage_status?: "READY" | "LEGACY_STORAGE" | "NO_FILE";
  is_published: boolean;
  published_at?: string | null;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface InvestorKitDocumentPayload {
  investor_id?: string;
  title: string;
  description?: string | null;
  category: string;
  financial_year?: number | null;
  document_url?: string | null;
  document_filename?: string | null;
  document_size?: string | null;
  storage_key?: string | null;
  is_published?: boolean;
  display_order?: number;
}

export interface InvestorDividendItem {
  id: string;
  investor_id: string;
  financial_year: number;
  period: string;
  dividend_rate?: string | null;
  gross_amount?: number | null;
  net_amount?: number | null;
  currency: string;
  payout_policy: string;
  status: string;
  declaration_date?: string | null;
  record_date?: string | null;
  payment_date?: string | null;
  description?: string | null;
  document_url?: string | null;
  document_filename?: string | null;
  document_size?: string | null;
  storage_key?: string | null;
  storage_status?: "READY" | "LEGACY_STORAGE" | "NO_FILE";
  is_published: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface InvestorDividendPayload {
  investor_id?: string;
  financial_year: number;
  period: string;
  dividend_rate?: string | null;
  gross_amount?: number | null;
  net_amount?: number | null;
  currency?: string;
  payout_policy?: string;
  status?: string;
  declaration_date?: string | null;
  record_date?: string | null;
  payment_date?: string | null;
  description?: string | null;
  document_url?: string | null;
  document_filename?: string | null;
  document_size?: string | null;
  storage_key?: string | null;
  is_published?: boolean;
  display_order?: number;
}

export async function fetchAdminInvestors(
  _search?: string,
  csrfToken?: string | null
): Promise<InvestorOptionItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/admin/portal-users`, {
    headers: makeHeaders(csrfToken, false),
    credentials: "include",
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorOptionItem[] };
  return env.data || [];
}

export async function fetchAdminInvestorKitDocuments(
  investorId: string,
  csrfToken?: string | null
): Promise<InvestorKitDocumentItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investors/${investorId}/kit-documents`, {
    headers: makeHeaders(csrfToken, false),
    credentials: "include",
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorKitDocumentItem[] };
  return env.data || [];
}

export async function createAdminInvestorKitDocument(
  investorId: string,
  payload: InvestorKitDocumentPayload,
  csrfToken: string | null
): Promise<InvestorKitDocumentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investors/${investorId}/kit-documents`, {
    method: "POST",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorKitDocumentItem };
  return env.data;
}

export async function updateAdminInvestorKitDocument(
  id: string,
  payload: Partial<InvestorKitDocumentPayload>,
  csrfToken: string | null
): Promise<InvestorKitDocumentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/kit-documents/${id}`, {
    method: "PUT",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorKitDocumentItem };
  return env.data;
}

export async function deleteAdminInvestorKitDocument(
  id: string,
  csrfToken: string | null
): Promise<void> {
  const token = await ensureCsrfToken(csrfToken);
  const current = await fetchAdminCmsRecord<InvestorKitDocumentItem>(`kit-documents/${encodeURIComponent(id)}`, token);
  ensureLegacyDocumentMigrated(current);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/kit-documents/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: makeHeaders(token, true),
    credentials: "include",
  });
  await handleCmsResponse(res);
  if (current.storage_key) await deletePrivateInvestorFile(current.storage_key, token).catch(() => undefined);
}

export async function togglePublishInvestorKitDocument(
  id: string,
  csrfToken: string | null
): Promise<InvestorKitDocumentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/kit-documents/${id}/publish`, {
    method: "PATCH",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify({}),
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorKitDocumentItem };
  return env.data;
}

export async function fetchAdminInvestorDividends(
  investorId: string,
  csrfToken?: string | null
): Promise<InvestorDividendItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investors/${investorId}/dividends`, {
    headers: makeHeaders(csrfToken, false),
    credentials: "include",
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorDividendItem[] };
  return env.data || [];
}

export async function createAdminInvestorDividend(
  investorId: string,
  payload: InvestorDividendPayload,
  csrfToken: string | null
): Promise<InvestorDividendItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investors/${investorId}/dividends`, {
    method: "POST",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorDividendItem };
  return env.data;
}

export async function updateAdminInvestorDividend(
  id: string,
  payload: Partial<InvestorDividendPayload>,
  csrfToken: string | null
): Promise<InvestorDividendItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/dividends/${id}`, {
    method: "PUT",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorDividendItem };
  return env.data;
}

export async function deleteAdminInvestorDividend(
  id: string,
  csrfToken: string | null
): Promise<void> {
  const token = await ensureCsrfToken(csrfToken);
  const current = await fetchAdminCmsRecord<InvestorDividendItem>(`dividends/${encodeURIComponent(id)}`, token);
  ensureLegacyDocumentMigrated(current);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/dividends/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: makeHeaders(token, true),
    credentials: "include",
  });
  await handleCmsResponse(res);
  if (current.storage_key) await deletePrivateInvestorFile(current.storage_key, token).catch(() => undefined);
}

export async function togglePublishInvestorDividend(
  id: string,
  csrfToken: string | null
): Promise<InvestorDividendItem> {
  const token = await ensureCsrfToken(csrfToken);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/dividends/${id}/publish`, {
    method: "PATCH",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify({}),
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorDividendItem };
  return env.data;
}

export async function fetchInvestorKitDocuments(): Promise<InvestorKitDocumentItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/portal/investor/kit-documents`, {
    headers: {
      Accept: "application/json",
    },
    credentials: "include",
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorKitDocumentItem[] };
  return env.data || [];
}

export async function fetchInvestorDividends(): Promise<InvestorDividendItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/portal/investor/dividends`, {
    headers: {
      Accept: "application/json",
    },
    credentials: "include",
  });
  const env = (await handleCmsResponse(res)) as { data: InvestorDividendItem[] };
  return env.data || [];
}

// ----------------------------------------------------------------------
// 7. Authenticated Private Investor Document Uploads & Downloads
// ----------------------------------------------------------------------

export function getAdminKitDocumentDownloadUrl(id: string): string {
  return `/api/admin/investor-documents/kit-documents/${encodeURIComponent(id)}/download`;
}

export function getAdminDividendDocumentDownloadUrl(id: string): string {
  return `/api/admin/investor-documents/dividends/${encodeURIComponent(id)}/download`;
}

export async function uploadAdminInvestorKitDocumentFile(
  investorId: string,
  file: File,
  meta: {
    title: string;
    category?: string;
    financial_year?: number | null;
  },
  csrfToken: string | null
): Promise<InvestorKitDocumentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const uploaded = await uploadPrivateInvestorFile(
    `investor-kit/${encodeURIComponent(investorId)}`,
    file,
    token,
  );
  try {
    const created = await createAdminInvestorKitDocument(investorId, {
      title: meta.title.trim(),
      category: meta.category?.trim() || "Investor Pack",
      financial_year: meta.financial_year ?? null,
      document_url: "",
      document_filename: file.name,
      document_size: String(file.size),
      storage_key: uploaded.path,
      is_published: true,
    }, token);
    return {
      ...created,
      document_url: getAdminKitDocumentDownloadUrl(created.id),
      storage_status: "READY",
    };
  } catch (error) {
    await deletePrivateInvestorFile(uploaded.path, token).catch(() => undefined);
    throw error;
  }
}

export async function replaceAdminInvestorKitDocumentFile(
  id: string,
  file: File,
  csrfToken: string | null
): Promise<InvestorKitDocumentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const current = await fetchAdminCmsRecord<InvestorKitDocumentItem>(`kit-documents/${encodeURIComponent(id)}`, token);
  ensureLegacyDocumentMigrated(current);
  const uploaded = await uploadPrivateInvestorFile(
    `investor-kit/${encodeURIComponent(current.investor_id)}`,
    file,
    token,
  );
  try {
    const updated = await updateAdminInvestorKitDocument(id, {
      storage_key: uploaded.path,
      document_url: getAdminKitDocumentDownloadUrl(id),
      document_filename: file.name,
      document_size: String(file.size),
    }, token);
    if (current.storage_key) await deletePrivateInvestorFile(current.storage_key, token).catch(() => undefined);
    return { ...updated, storage_status: "READY" };
  } catch (error) {
    await deletePrivateInvestorFile(uploaded.path, token).catch(() => undefined);
    throw error;
  }
}

export async function uploadAdminInvestorDividendDocument(
  dividendId: string,
  file: File,
  csrfToken: string | null
): Promise<InvestorDividendItem> {
  const token = await ensureCsrfToken(csrfToken);
  const current = await fetchAdminCmsRecord<InvestorDividendItem>(`dividends/${encodeURIComponent(dividendId)}`, token);
  ensureLegacyDocumentMigrated(current);
  const uploaded = await uploadPrivateInvestorFile(
    `investor-dividends/${encodeURIComponent(current.investor_id)}`,
    file,
    token,
  );
  try {
    const updated = await updateAdminInvestorDividend(dividendId, {
      storage_key: uploaded.path,
      document_url: getAdminDividendDocumentDownloadUrl(dividendId),
      document_filename: file.name,
      document_size: String(file.size),
    }, token);
    if (current.storage_key) await deletePrivateInvestorFile(current.storage_key, token).catch(() => undefined);
    return { ...updated, storage_status: "READY" };
  } catch (error) {
    await deletePrivateInvestorFile(uploaded.path, token).catch(() => undefined);
    throw error;
  }
}

export async function detachAdminInvestorDividendDocument(
  dividendId: string,
  csrfToken: string | null
): Promise<InvestorDividendItem> {
  const token = await ensureCsrfToken(csrfToken);
  const current = await fetchAdminCmsRecord<InvestorDividendItem>(`dividends/${encodeURIComponent(dividendId)}`, token);
  ensureLegacyDocumentMigrated(current);
  const updated = await updateAdminInvestorDividend(dividendId, {
    storage_key: null,
    document_url: null,
    document_filename: null,
    document_size: null,
  }, token);
  if (current.storage_key) await deletePrivateInvestorFile(current.storage_key, token).catch(() => undefined);
  return { ...updated, storage_status: "NO_FILE" };
}

// ----------------------------------------------------------------------
// 8. Authenticated Public Media, Corporate Profile PDF & Director Photo
// ----------------------------------------------------------------------

export interface AdminMediaUploadResult {
  url: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  size_formatted: string;
}

export async function uploadAdminMediaFile(
  file: File,
  csrfToken: string | null
): Promise<AdminMediaUploadResult> {
  const token = await ensureCsrfToken(csrfToken);
  const q = new URLSearchParams({ filename: file.name });
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": file.type || "application/octet-stream",
  };
  if (token) {
    headers["X-CSRF-Token"] = token;
  }

  const res = await fetch(
    `${API_BASE_URL}/api/admin/storage/media?${q.toString()}`,
    {
      method: "POST",
      headers,
      credentials: "include",
      body: file,
    }
  );
  const env = (await handleCmsResponse(res)) as Envelope<AdminMediaUploadResult>;
  return env.data;
}

export function getAdminCompanyProfilePdfDownloadUrl(): string {
  return `${API_BASE_URL}/api/admin/storage/company/profile.pdf`;
}

export async function uploadAdminCompanyProfilePdf(
  file: File,
  csrfToken: string | null
): Promise<CompanySetting> {
  const token = await ensureCsrfToken(csrfToken);
  const q = new URLSearchParams({ filename: file.name });
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/pdf",
  };
  if (token) {
    headers["X-CSRF-Token"] = token;
  }

  const res = await fetch(
    `${API_BASE_URL}/api/admin/storage/company?${q.toString()}`,
    {
      method: "POST",
      headers,
      credentials: "include",
      body: file,
    }
  );
  const env = (await handleCmsResponse(res)) as Envelope<CompanySetting>;
  return env.data;
}

export async function detachAdminCompanyProfilePdf(
  csrfToken: string | null
): Promise<CompanySetting> {
  const token = await ensureCsrfToken(csrfToken);
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (token) {
    headers["X-CSRF-Token"] = token;
  }

  const res = await fetch(
    `${API_BASE_URL}/api/admin/storage/company`,
    {
      method: "DELETE",
      headers,
      credentials: "include",
    }
  );
  const env = (await handleCmsResponse(res)) as Envelope<CompanySetting>;
  return env.data;
}

export function getAdminDirectorPhotoUrl(id: string): string {
  return `/api/admin/storage/directors/${encodeURIComponent(id)}/photo`;
}

export async function uploadAdminDirectorPhoto(
  directorId: string,
  file: File,
  csrfToken: string | null
): Promise<DirectorItem> {
  const token = await ensureCsrfToken(csrfToken);
  const q = new URLSearchParams({ filename: file.name });
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": file.type || "application/octet-stream",
  };
  if (token) {
    headers["X-CSRF-Token"] = token;
  }

  const res = await fetch(
    `${API_BASE_URL}/api/admin/storage/directors/${encodeURIComponent(directorId)}/photo?${q.toString()}`,
    {
      method: "POST",
      headers,
      credentials: "include",
      body: file,
    }
  );
  const env = (await handleCmsResponse(res)) as Envelope<DirectorItem>;
  return env.data;
}

export async function detachAdminDirectorPhoto(
  directorId: string,
  csrfToken: string | null
): Promise<DirectorItem> {
  const token = await ensureCsrfToken(csrfToken);
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (token) {
    headers["X-CSRF-Token"] = token;
  }

  const res = await fetch(
    `${API_BASE_URL}/api/admin/storage/directors/${encodeURIComponent(directorId)}/photo`,
    {
      method: "DELETE",
      headers,
      credentials: "include",
    }
  );
  const env = (await handleCmsResponse(res)) as Envelope<DirectorItem>;
  return env.data;
}

// ----------------------------------------------------------------------
// 9. Authenticated Common Sections Document Uploads, Downloads & Visibility
// ----------------------------------------------------------------------

export interface InvestorContentUploadOptions {
  csrfToken?: string | null;
  isPrivate?: boolean; // defaults to true
}

export function getAdminInvestorContentDownloadUrl(id: string): string {
  return `/api/admin/investor-documents/investor-content/${encodeURIComponent(id)}/download`;
}

export async function uploadAdminInvestorContentDocument(
  id: string,
  file: File,
  options?: InvestorContentUploadOptions
): Promise<InvestorContentItem> {
  const isPrivate = options?.isPrivate ?? true;
  const token = await ensureCsrfToken(options?.csrfToken ?? null);
  const current = await fetchAdminCmsRecord<InvestorContentItem>(`investor-content/${encodeURIComponent(id)}`, token);
  ensureLegacyDocumentMigrated(current);
  const targetBucket = isPrivate ? PRIVATE_INVESTOR_BUCKET : PUBLIC_INVESTOR_BUCKET;
  const uploaded = await uploadPrivateInvestorFile(
    `investor-content/${encodeURIComponent(id)}`,
    file,
    token,
    targetBucket,
  );
  try {
    const res = await fetch(`${API_BASE_URL}/api/admin/cms/investor-content/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: makeHeaders(token, true),
      credentials: "include",
      body: JSON.stringify({
        storage_key: uploaded.path,
        document_url: getAdminInvestorContentDownloadUrl(id),
        document_filename: file.name,
        document_size: String(file.size),
        is_private: isPrivate,
      }),
    });
    const env = await handleCmsResponse<Envelope<InvestorContentItem>>(res);
    if (current.storage_key) {
      const oldBucket = current.is_private ? PRIVATE_INVESTOR_BUCKET : PUBLIC_INVESTOR_BUCKET;
      await deletePrivateInvestorFile(current.storage_key, token, oldBucket).catch(() => undefined);
    }
    return { ...env.data, storage_status: "READY", has_document: true };
  } catch (error) {
    await deletePrivateInvestorFile(uploaded.path, token).catch(() => undefined);
    throw error;
  }
}

export async function detachAdminInvestorContentDocument(
  id: string,
  csrfToken: string | null
): Promise<InvestorContentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const current = await fetchAdminCmsRecord<InvestorContentItem>(`investor-content/${encodeURIComponent(id)}`, token);
  ensureLegacyDocumentMigrated(current);
  const res = await fetch(`${API_BASE_URL}/api/admin/cms/investor-content/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: makeHeaders(token, true),
    credentials: "include",
    body: JSON.stringify({
      storage_key: null,
      document_url: null,
      document_filename: null,
      document_size: null,
    }),
  });
  const env = await handleCmsResponse<Envelope<InvestorContentItem>>(res);
  if (current.storage_key) {
    const oldBucket = current.is_private ? PRIVATE_INVESTOR_BUCKET : PUBLIC_INVESTOR_BUCKET;
    await deletePrivateInvestorFile(current.storage_key, token, oldBucket).catch(() => undefined);
  }
  return { ...env.data, storage_status: "NO_FILE", has_document: false };
}

export async function changeAdminInvestorContentVisibility(
  id: string,
  isPrivate: boolean,
  csrfToken: string | null
): Promise<InvestorContentItem> {
  const token = await ensureCsrfToken(csrfToken);
  const current = await fetchAdminCmsRecord<InvestorContentItem>(`investor-content/${encodeURIComponent(id)}`, token);
  ensureLegacyDocumentMigrated(current);

  const res = await fetch(
    `${API_BASE_URL}/api/admin/investor-documents/investor-content/${encodeURIComponent(id)}/visibility`,
    {
      method: "POST",
      headers: makeHeaders(token, true),
      credentials: "include",
      body: JSON.stringify({ is_private: isPrivate }),
    },
  );
  const env = await handleCmsResponse<Envelope<InvestorContentItem>>(res);
  return env.data;
}

/**
 * Fetches published investor content for the authenticated investor portal.
 * Protected by investor_auth on the backend; throws ApiError on failure.
 */
export async function fetchInvestorContent(section?: string): Promise<InvestorContentItem[]> {
  const query = section ? `?section=${encodeURIComponent(section)}` : "";
  const res = await fetch(`${API_BASE_URL}/api/portal/investor/content${query}`, {
    headers: { Accept: "application/json" },
    credentials: "include",
    cache: "no-store",
  });
  const env = await handleCmsResponse<Envelope<InvestorContentItem[]>>(res);
  return env.data || [];
}




