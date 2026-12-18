import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const API_PROXY_ORIGIN = "https://eden-bounty.vercel.app";
const PRODUCTION_FRONTEND_ORIGINS = [
  "https://www.edenbounty.org",
  "https://edenbounty.org",
  API_PROXY_ORIGIN,
] as const;
const CANONICAL_PRODUCTION_ORIGINS = new Set<string>(PRODUCTION_FRONTEND_ORIGINS);

function exactHttpsOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value.trim());
    if (
      parsed.protocol !== "https:" ||
      parsed.origin !== value.trim().replace(/\/$/, "") ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function vercelHostOrigin(value: string | undefined): string | null {
  if (!value) return null;
  const host = value.trim().replace(/^https:\/\//i, "").replace(/\/$/, "");
  if (!host || /[\s/@?#*]/.test(host)) return null;
  return exactHttpsOrigin(`https://${host}`);
}

function trustedFrontendOrigins(): Set<string> {
  const origins = new Set<string>(PRODUCTION_FRONTEND_ORIGINS);
  const configuredSiteOrigin = exactHttpsOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  if (configuredSiteOrigin) origins.add(configuredSiteOrigin);

  for (const variable of ["VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"]) {
    const origin = vercelHostOrigin(process.env[variable]);
    if (origin) origins.add(origin);
  }

  // Add only explicitly listed HTTPS origins. Wildcards and malformed entries are ignored.
  try {
    const configuredOrigins: unknown = JSON.parse(process.env.VERCEL_ALLOWED_ORIGINS || "[]");
    if (Array.isArray(configuredOrigins)) {
      for (const value of configuredOrigins) {
        if (typeof value === "string") {
          const origin = exactHttpsOrigin(value);
          if (origin) origins.add(origin);
        }
      }
    }
  } catch {
    // Invalid optional configuration does not widen the trusted-origin list.
  }

  if (process.env.NODE_ENV === "development") {
    origins.add("http://localhost:3000");
    origins.add("http://localhost:3001");
    origins.add("http://127.0.0.1:3000");
    origins.add("http://127.0.0.1:3001");
  }
  return origins;
}

function forwardedProxyOrigin(actualOrigin: string): string {
  if (process.env.NODE_ENV === "development") {
    return actualOrigin;
  }
  if (CANONICAL_PRODUCTION_ORIGINS.has(actualOrigin)) {
    return actualOrigin;
  }
  const configuredSiteOrigin = exactHttpsOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  if (configuredSiteOrigin && actualOrigin === configuredSiteOrigin) {
    return actualOrigin;
  }
  return configuredSiteOrigin ?? API_PROXY_ORIGIN;
}

function requestOrigin(request: NextRequest): string | null {
  const originHeader = request.headers.get("origin");
  if (originHeader !== null) {
    if (!originHeader) return null;
    try {
      const parsed = new URL(originHeader);
      return parsed.origin === originHeader ? parsed.origin : null;
    } catch {
      return null;
    }
  }

  const referer = request.headers.get("referer");
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

function publicRequestOrigin(request: NextRequest): string | null {
  // Next's parsed URL can reflect an internal adapter origin. Host is the authority the browser
  // addressed; Vercel's forwarded proto restores HTTPS at its TLS edge.
  const host = request.headers.get("host");
  if (!host) return null;
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",", 1)[0]?.trim();
  const protocol = forwardedProto === "https" || forwardedProto === "http"
    ? `${forwardedProto}:`
    : request.nextUrl.protocol;
  try {
    return new URL(`${protocol}//${host}`).origin;
  } catch {
    return null;
  }
}

function isTrustedFrontendOrigin(origin: string, trustedOrigins: Set<string>): boolean {
  if (trustedOrigins.has(origin)) return true;
  if (process.env.NODE_ENV !== "development") return false;
  try {
    const parsed = new URL(origin);
    return (
      parsed.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * 1. Content-Security-Policy (security remediation, finding 3).
 *
 *    Every page response carries a policy with a fresh per-request nonce. Next.js reads the nonce
 *    from the request's CSP header and puts it on its own scripts; the root layout puts it on the
 *    one inline script of our own (theme initialisation). 'strict-dynamic' lets those trusted
 *    scripts load the page's chunks, while injected inline or third-party scripts are refused.
 *    Pages are therefore rendered per request (a nonce cannot be baked into static HTML).
 *
 *    The site loads nothing from other origins (fonts are self-hosted by next/font, Three.js is
 *    bundled and draws to a canvas), so every fetch directive is 'self'. Styles keep
 *    'unsafe-inline' because Motion and React set element style attributes, which nonces cannot
 *    cover; style injection is far less dangerous than script injection.
 *
 *    CSP_MODE=enforce (default) | report-only | off. Use report-only for a first production
 *    deploy if desired; CSP_REPORT_URI (optional) receives violation reports.
 *
 * 2. Defence-in-depth gate for the three signed-in areas.
 *
 *    Without the matching session cookie the visitor is redirected to the right sign-in page
 *    before any dashboard shell is served. This is a presence check only and is NOT the security
 *    control: every API call is authenticated and authorised server-side by FastAPI (session
 *    lookup, expiry, role and ownership checks), so a forged or mismatched cookie yields no data.
 */
const AREAS: Array<{ prefix: string; cookie: string; login: string; returnUrl: boolean }> = [
  { prefix: "/admin", cookie: process.env.ADMIN_SESSION_COOKIE_NAME || "eb_admin_session", login: "/login", returnUrl: true },
  { prefix: "/account", cookie: process.env.CUSTOMER_SESSION_COOKIE_NAME || "eb_customer_session", login: "/login", returnUrl: false },
  { prefix: "/investors/portal", cookie: process.env.INVESTOR_SESSION_COOKIE_NAME || "eb_investor_session", login: "/investors/login", returnUrl: false },
];

function buildContentSecurityPolicy(nonce: string, isDev: boolean, reportUri?: string): string {
  let supabaseOrigin = "";
  try {
    if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
      supabaseOrigin = ` ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin}`;
    }
  } catch {
    supabaseOrigin = "";
  }
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${supabaseOrigin}${isDev ? " ws: wss:" : ""}`,
    "media-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (reportUri) directives.push(`report-uri ${reportUri}`);
  return directives.join("; ");
}

function cspMode(): "enforce" | "report-only" | "off" {
  const mode = (process.env.CSP_MODE || "enforce").trim().toLowerCase();
  return mode === "report-only" || mode === "off" ? mode : "enforce";
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // The browser talks only to this same-origin endpoint. Official production domains and
  // Vercel deployment/branch aliases are checked exactly here, preserving canonical origins
  // and normalizing preview origins to the canonical origin allowed by FastAPI. The rewrite
  // still forwards the browser's Cookie and CSRF headers unchanged.
  if (pathname === "/api/v1" || pathname.startsWith("/api/v1/")) {
    const actualOrigin = publicRequestOrigin(request);
    const trustedOrigins = trustedFrontendOrigins();
    const suppliedOrigin = requestOrigin(request);
    if (
      !actualOrigin ||
      !isTrustedFrontendOrigin(actualOrigin, trustedOrigins) ||
      (suppliedOrigin !== null && suppliedOrigin !== actualOrigin) ||
      ((request.headers.has("origin") || request.headers.has("referer")) && suppliedOrigin === null)
    ) {
      return NextResponse.json({ detail: "Request origin not permitted by security policy" }, { status: 403 });
    }

    const requestHeaders = new Headers(request.headers);
    if (suppliedOrigin !== null) {
      requestHeaders.set("Origin", forwardedProxyOrigin(actualOrigin));
    }
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  const area = AREAS.find((a) => pathname === a.prefix || pathname.startsWith(`${a.prefix}/`));
  if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH === "true") {
    if (area) {
      const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supaKey =
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

      if (supaUrl && supaKey) {
        let supaRes = NextResponse.next({ request });
        const supabase = createServerClient(supaUrl, supaKey, {
          cookies: {
            getAll() {
              return request.cookies.getAll();
            },
            setAll(cookiesToSet) {
              cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
              supaRes = NextResponse.next({ request });
              cookiesToSet.forEach(({ name, value, options }) =>
                supaRes.cookies.set(name, value, {
                  ...options,
                  httpOnly: true,
                  secure: process.env.NODE_ENV === "production",
                  sameSite: "lax",
                })
              );
            },
          },
        });

        const {
          data: { user },
        } = await supabase.auth.getUser();
        const role = (user?.app_metadata?.role as string | undefined) || "";

        let authorized = false;
        if (user) {
          if (area.prefix === "/admin" && (role === "ADMIN" || role === "SUPER_ADMIN")) {
            const { data } = await supabase.from("admin_users").select("id").eq("id", user.id).maybeSingle();
            authorized = !!data;
          } else if (area.prefix === "/investors/portal" && role === "INVESTOR") {
            const { data } = await supabase.from("portal_users").select("id, role").eq("id", user.id).maybeSingle();
            authorized = data?.role === "INVESTOR";
          } else if (area.prefix === "/account" && role === "CUSTOMER") {
            const { data } = await supabase.from("portal_users").select("id, role").eq("id", user.id).maybeSingle();
            authorized = data?.role === "CUSTOMER";
          }
        }

        if (!authorized) {
          const url = request.nextUrl.clone();
          url.pathname = area.login;
          url.search = area.returnUrl ? `?returnUrl=${encodeURIComponent(pathname + search)}` : "";
          return NextResponse.redirect(url);
        }
      }
    }
  } else if (area && !request.cookies.has(area.cookie)) {
    const url = request.nextUrl.clone();
    url.pathname = area.login;
    url.search = area.returnUrl ? `?returnUrl=${encodeURIComponent(pathname + search)}` : "";
    return NextResponse.redirect(url);
  }

  const mode = cspMode();
  if (mode === "off") return NextResponse.next();

  const nonce = btoa(crypto.randomUUID());
  const policy = buildContentSecurityPolicy(nonce, process.env.NODE_ENV === "development", process.env.CSP_REPORT_URI || undefined);
  const header = mode === "report-only" ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set(header, policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(header, policy);
  return response;
}

export const config = {
  matcher: [
    // API calls pass through the origin-normalizing proxy; static assets and public files do not.
    "/api/v1/:path*",
    "/api/admin/:path*",
    "/api/portal/:path*",
    "/((?!api/|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpe?g|webp|avif|gif|ico|txt|xml|webmanifest|woff2?|ttf|map)$).*)",
  ],
};
