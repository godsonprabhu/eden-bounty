// ----------------------------------------------------------------------
// CSRF protection utilities for Eden Bounty admin CMS API
//
// Double-submit cookie pattern:
// 1. Server sets `eb_csrf_token` cookie (non-HttpOnly so JS can read it,
//    SameSite=Strict so it is not sent cross-site).
// 2. Frontend reads the cookie and sends it as `X-CSRF-Token` header.
// 3. Server verifies header value matches cookie value.
// 4. Origin header is validated for state-changing requests.
// ----------------------------------------------------------------------

import { NextResponse } from "next/server";

const CSRF_COOKIE_NAME = "eb_csrf_token";
const CSRF_HEADER_NAME = "x-csrf-token";

export function generateCsrfToken(): string {
  return crypto.randomUUID();
}

export function getCsrfTokenFromCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(";").map((c) => c.trim());
  for (const cookie of cookies) {
    const [name, ...valueParts] = cookie.split("=");
    if (name === CSRF_COOKIE_NAME) {
      return valueParts.join("=");
    }
  }
  return null;
}

export function setCsrfTokenCookie(token: string): NextResponse {
  const isProduction = process.env.NODE_ENV === "production";
  const response = NextResponse.json({ csrf_token: token });
  response.cookies.set(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    sameSite: "strict",
    secure: isProduction,
    path: "/",
    maxAge: 60 * 60 * 8, // 8 hours
  });
  return response;
}

export function clearCsrfTokenCookie(): NextResponse {
  const response = NextResponse.json({ csrf_token: "" });
  response.cookies.set(CSRF_COOKIE_NAME, "", {
    httpOnly: false,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}

// Expected origin for same-origin requests. Derived from NEXT_PUBLIC_SUPABASE_URL
// fallback to the request origin itself when not configured.
function expectedOrigin(requestUrl: URL): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through to request origin
    }
  }
  return requestUrl.origin;
}

export function verifyCsrfToken(request: Request): NextResponse | null {
  const cookieToken = getCsrfTokenFromCookie(request.headers.get("cookie"));
  const headerToken = request.headers.get(CSRF_HEADER_NAME);

  if (!cookieToken || !headerToken) {
    return NextResponse.json({ detail: "CSRF token required." }, { status: 403 });
  }

  // Constant-time-ish comparison to avoid trivial timing leakage.
  if (cookieToken.length !== headerToken.length) {
    return NextResponse.json({ detail: "CSRF token mismatch." }, { status: 403 });
  }
  let diff = 0;
  for (let i = 0; i < cookieToken.length; i++) {
    diff |= cookieToken.charCodeAt(i) ^ headerToken.charCodeAt(i);
  }
  if (diff !== 0) {
    return NextResponse.json({ detail: "CSRF token mismatch." }, { status: 403 });
  }

  // Origin validation for state-changing requests.
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originUrl = new URL(origin);
      const expected = expectedOrigin(new URL(request.url));
      if (originUrl.origin !== expected) {
        return NextResponse.json({ detail: "Origin not allowed." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ detail: "Invalid origin header." }, { status: 403 });
    }
  }

  return null;
}

export { CSRF_COOKIE_NAME, CSRF_HEADER_NAME };
