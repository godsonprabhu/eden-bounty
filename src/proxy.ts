import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const PROTECTED_PREFIXES = ["/admin", "/account", "/investors/portal"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Generate a per-request nonce and pass the policy to Next.js so framework
  // scripts receive the same nonce that browsers enforce in the response CSP.
  const nonceBytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = btoa(String.fromCharCode(...nonceBytes));
  // Next.js development runtime uses eval for webpack/HMR and opens a
  // WebSocket for hot reload. Without these development-only sources, the
  // browser cannot hydrate React: forms stay disabled, consent UI never mounts,
  // and every interactive acceptance flow appears broken. Production remains
  // nonce-only and does not receive unsafe-eval.
  const isDevelopment = process.env.NODE_ENV !== "production";
  const scriptSources = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    "https:",
    ...(isDevelopment ? ["'unsafe-eval'"] : []),
  ];
  const connectSources = [
    "'self'",
    "https:",
    "wss:",
    ...(isDevelopment ? ["ws:"] : []),
  ];
  const csp = [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    `connect-src ${connectSources.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  let response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);

  if (!PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return response;
  }

  // Legacy FastAPI sessions must be validated at the edge before any
  // protected admin HTML is served. The client-side auth provider remains a
  // UX guard only; it is not an authorization boundary.
  if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH !== "true") {
    if (pathname.startsWith("/admin")) {
      const backendUrl = process.env.INTERNAL_BACKEND_URL;
      if (!backendUrl) {
        return NextResponse.redirect(new URL("/login?reason=auth-unavailable", request.url));
      }
      try {
        const sessionCheck = await fetch(new URL("/api/v1/auth/me", backendUrl), {
          method: "GET",
          headers: {
            Accept: "application/json",
            Cookie: request.headers.get("cookie") ?? "",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        if (!sessionCheck.ok) {
          const loginUrl = request.nextUrl.clone();
          loginUrl.pathname = "/login";
          loginUrl.searchParams.set("returnUrl", `${pathname}${request.nextUrl.search}`);
          return NextResponse.redirect(loginUrl);
        }
      } catch {
        // Fail closed: an unavailable auth backend must never expose admin pages.
        return NextResponse.redirect(new URL("/login?reason=auth-unavailable", request.url));
      }
    }
    return response;
  }
  const refreshedCookies: Array<{
    name: string;
    value: string;
    options: Record<string, unknown>;
  }> = [];

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    // Fail closed for protected routes when auth cannot be configured.
    return NextResponse.redirect(new URL("/login?reason=auth-unavailable", request.url));
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          refreshedCookies.push({ name, value, options: options ?? {} });
        });
        response = NextResponse.next({ request: { headers: requestHeaders } });
        response.headers.set("Content-Security-Policy", csp);
        refreshedCookies.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = pathname.startsWith("/investors/portal")
      ? "/investors/login"
      : "/login";
    loginUrl.searchParams.set("returnUrl", `${pathname}${request.nextUrl.search}`);
    const redirect = NextResponse.redirect(loginUrl);
    // Preserve Supabase cookie clears/rotations even on auth redirects.
    refreshedCookies.forEach(({ name, value, options }) => {
      redirect.cookies.set(name, value, options);
    });
    return redirect;
  }

  const role = user.app_metadata?.role as string | undefined;
  const allowedForPath =
    pathname.startsWith("/admin")
      ? role === "ADMIN" || role === "SUPER_ADMIN"
      : pathname.startsWith("/account")
        ? role === "CUSTOMER"
        : role === "INVESTOR";

  if (!allowedForPath) {
    const destination =
      role === "ADMIN" || role === "SUPER_ADMIN"
        ? "/admin"
        : role === "INVESTOR"
          ? "/investors/portal"
          : role === "CUSTOMER"
            ? "/account"
            : "/login?reason=invalid-role";
    const redirect = NextResponse.redirect(new URL(destination, request.url));
    refreshedCookies.forEach(({ name, value, options }) => {
      redirect.cookies.set(name, value, options);
    });
    return redirect;
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
