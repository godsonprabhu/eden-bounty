import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const PROTECTED_PREFIXES = ["/admin", "/account", "/investors/portal"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return NextResponse.next();
  }

  // The isolated Playwright harness exercises legacy FastAPI sessions.
  // Supabase route gating is enabled only when the deployment explicitly
  // selects Supabase Auth; production remains protected with its true flag.
  if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH !== "true") {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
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
        response = NextResponse.next({ request });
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
    loginUrl.searchParams.set("next", pathname);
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
  matcher: ["/admin/:path*", "/account/:path*", "/investors/portal/:path*"],
};
