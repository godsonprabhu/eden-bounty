/**
 * Small typed client for the customer portal, investor portal and the newer admin screens.
 *
 * - Always sends the HttpOnly session cookie (`credentials: "include"`); tokens are never read
 *   or stored by JavaScript.
 * - State-changing requests carry the per-session CSRF token in `X-CSRF-Token`.
 * - Authorisation is decided by the API. Nothing here grants access; a 401/403 is simply surfaced.
 */

// Always use the same-origin Next.js rewrite so session cookies remain first-party.
const API_BASE_URL = "";

export class ApiError extends Error {
  status: number;
  detail: string;
  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export interface ApiOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** JSON body. */
  body?: unknown;
  /** Raw body (file upload); sent as-is with `contentType`. */
  raw?: Blob;
  contentType?: string;
  csrf?: string | null;
  signal?: AbortSignal;
}

const FALLBACK: Record<number, string> = {
  401: "Your session has ended. Please sign in again.",
  403: "You do not have permission to do that.",
  404: "The requested record was not found.",
  409: "That conflicts with an existing record.",
  413: "The file is too large.",
  415: "That file type is not accepted.",
  429: "Too many attempts. Please wait a few minutes and try again.",
};

const NEXT_API_ROUTES: Record<string, string> = {
  "/public/cms/services": "/api/public/cms/services",
  "/public/services": "/api/public/cms/services",
  "/public/cms/directors": "/api/public/cms/directors",
  "/public/directors": "/api/public/cms/directors",
  "/public/cms/company": "/api/public/cms/company",
  "/public/company": "/api/public/cms/company",
  "/public/rfq/enquire": "/api/public/rfq/enquire",
  "/public/contact": "/api/public/contact",
  "/customer/me": "/api/auth/supabase/me",
  "/customer/profile": "/api/portal/customer/profile",
  "/customer/password": "/api/portal/customer/password",
  "/investor/me": "/api/auth/supabase/me",
  "/investor/profile": "/api/portal/investor/profile",
  "/investor/password": "/api/portal/investor/password",
  "/investor/login": "/api/auth/supabase/login",
  "/customer/logout": "/api/auth/supabase/logout",
  "/investor/logout": "/api/auth/supabase/logout",
  "/customer/orders": "/api/portal/customer/orders",
  "/customer/enquiries": "/api/portal/customer/enquiries",
  "/investor/overview": "/api/portal/investor/overview",
  "/investor/content": "/api/portal/investor/content",
  "/investor/comments": "/api/portal/investor/comments",
  "/investor/expectations": "/api/portal/investor/expectations",
  "/admin/overview": "/api/admin/overview",
  "/admin/enquiries": "/api/admin/enquiries",
  "/admin/orders": "/api/admin/orders",
  "/admin/portal-users": "/api/admin/portal-users",
  "/admin/investor-updates": "/api/admin/investor-updates",
  "/admin/investor-expectations": "/api/admin/investor-expectations",
  "/admin/audit": "/api/admin/audit",
};

export function apiUrl(path: string): string {
  if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH === "true") {
    const cleanPath = path.split("?")[0];
    const uuidPattern = "([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})";
    const dynamicEnquiry = cleanPath.match(new RegExp("^/admin/enquiries/" + uuidPattern + "$", "i"));
    if (dynamicEnquiry) return `${API_BASE_URL}/api/admin/enquiries/${dynamicEnquiry[1]}`;
    const dynamicExpectation = cleanPath.match(new RegExp("^/admin/investor-expectations/" + uuidPattern + "$", "i"));
    if (dynamicExpectation) return `${API_BASE_URL}/api/admin/investor-expectations/${dynamicExpectation[1]}`;
    const dynamicInvestorUpdate = cleanPath.match(/^\/admin\/investor-updates\/([0-9a-f-]+)$/i);
    if (dynamicInvestorUpdate) return `${API_BASE_URL}/api/admin/investor-updates/${dynamicInvestorUpdate[1]}`;
    // Keep portal-user detail and action requests on the same-origin Supabase API.
    // The legacy /api/v1 fallback expects a different session cookie and causes
    // false SESSION EXPIRED errors when an admin opens an investor record.
    const dynamicPortalUser = cleanPath.match(
      /^\/admin\/portal-users\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(\/(?:password-link|restore|archive))?$/i
    );
    if (dynamicPortalUser) {
      return `${API_BASE_URL}/api/admin/portal-users/${dynamicPortalUser[1]}${dynamicPortalUser[2] ?? ""}`;
    }
    const mapped = NEXT_API_ROUTES[cleanPath];
    if (mapped) {
      const qs = path.includes("?") ? path.slice(path.indexOf("?")) : "";
      return `${API_BASE_URL}${mapped}${qs}`;
    }
  }
  if (path.startsWith("/api/")) {
    return `${API_BASE_URL}${path}`;
  }
  return `${API_BASE_URL}/api/v1${path}`;
}

/** Calls the API and returns the `data` member of the response envelope (or the whole body if there is none). */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = "GET", body, raw, contentType, csrf, signal } = options;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (raw) headers["Content-Type"] = contentType || "application/octet-stream";
  else if (body !== undefined) headers["Content-Type"] = "application/json";
  if (csrf) headers["X-CSRF-Token"] = csrf;

  const controller = signal ? null : new AbortController();
  const timeoutId = controller ? setTimeout(() => controller.abort(), 25_000) : null;

  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      method,
      headers,
      credentials: "include",
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal: signal ?? controller?.signal,
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      if (signal?.aborted) throw err;
      throw new ApiError(408, "Request timed out. The server may be starting up—please try again.");
    }
    throw new ApiError(0, "Unable to reach the server. Please check your connection and try again.");
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }

  if (res.ok) {
    const json = (await res.json().catch(() => ({}))) as { data?: T };
    return (json && typeof json === "object" && "data" in json ? json.data : json) as T;
  }

  let detail = FALLBACK[res.status] || (res.status >= 500 ? "Something went wrong on our side. Please try again." : `Request failed (${res.status}).`);
  try {
    const json = await res.json();
    if (typeof json.detail === "string") detail = json.detail;
    else if (Array.isArray(json.detail) && json.detail[0]?.msg) detail = String(json.detail[0].msg).replace(/^Value error, /, "");
  } catch {
    /* non-JSON error body */
  }

  if (res.status === 401 && typeof window !== "undefined") {
    // Only the session identity endpoint can establish that the portal session
    // itself is invalid. A data endpoint may return 401 because it is still
    // backed by a legacy API/session contract; do not turn that into a global
    // logout/redirect loop. Its caller should display the request error.
    const isSessionCheck = path === "/customer/me" || path === "/investor/me";
    if (isSessionCheck) {
      const area = path.startsWith("/investor") ? "investor" : "customer";
      window.dispatchEvent(new CustomEvent("eb:portal-unauthorized", { detail: { area } }));
    }
  }
  throw new ApiError(res.status, detail);
}
