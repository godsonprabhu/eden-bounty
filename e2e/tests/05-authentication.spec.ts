import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";
import { adminEmail, customerBEmail, customerEmail, loginCustomer, loginAdmin, ids, testPassword } from "../test-helpers";

test("Next.js proxy trusts official production domains, preserves Vercel preview rules, and rejects unrelated origins", async () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const prevNodeEnv = mutableEnv.NODE_ENV;
  const prevSiteUrl = mutableEnv.NEXT_PUBLIC_SITE_URL;
  const prevVercelUrl = mutableEnv.VERCEL_URL;
  const prevAllowed = mutableEnv.VERCEL_ALLOWED_ORIGINS;

  try {
    mutableEnv.NODE_ENV = "production";
    delete mutableEnv.NEXT_PUBLIC_SITE_URL;
    mutableEnv.VERCEL_URL = "eden-bounty-client-git-preview.vercel.app";
    delete mutableEnv.VERCEL_ALLOWED_ORIGINS;

    for (const trustedOrigin of [
      "https://www.edenbounty.org",
      "https://edenbounty.org",
      "https://eden-bounty-client.vercel.app",
    ]) {
      const url = new URL(trustedOrigin);
      const req = new NextRequest(`${trustedOrigin}/api/v1/public/contact`, {
        method: "POST",
        headers: {
          host: url.host,
          "x-forwarded-proto": "https",
          origin: trustedOrigin,
        },
      });
      const res = await proxy(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("x-middleware-request-origin")).toBe(trustedOrigin);
    }

    // Vercel preview deployment URLs remain trusted and normalize to canonical origin.
    const previewReq = new NextRequest("https://eden-bounty-client-git-preview.vercel.app/api/v1/public/contact", {
      method: "POST",
      headers: {
        host: "eden-bounty-client-git-preview.vercel.app",
        "x-forwarded-proto": "https",
        origin: "https://eden-bounty-client-git-preview.vercel.app",
      },
    });
    const previewRes = await proxy(previewReq);
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get("x-middleware-request-origin")).toBe("https://eden-bounty-client.vercel.app");

    // When NEXT_PUBLIC_SITE_URL is configured, preview requests normalize to it.
    mutableEnv.NEXT_PUBLIC_SITE_URL = "https://www.edenbounty.org";
    const previewWithSiteRes = await proxy(previewReq);
    expect(previewWithSiteRes.status).toBe(200);
    expect(previewWithSiteRes.headers.get("x-middleware-request-origin")).toBe("https://www.edenbounty.org");

    // Unrelated, subdomain, mismatched, and non-HTTPS origins are rejected with 403.
    const rejectedCases: Array<{ url: string; headers: Record<string, string> }> = [
      {
        url: "https://unrelated.example/api/v1/public/contact",
        headers: { host: "unrelated.example", "x-forwarded-proto": "https", origin: "https://unrelated.example" },
      },
      {
        url: "https://sub.edenbounty.org/api/v1/public/contact",
        headers: { host: "sub.edenbounty.org", "x-forwarded-proto": "https", origin: "https://sub.edenbounty.org" },
      },
      {
        url: "https://edenbounty.org.evil.example/api/v1/public/contact",
        headers: { host: "edenbounty.org.evil.example", "x-forwarded-proto": "https", origin: "https://edenbounty.org.evil.example" },
      },
      {
        url: "http://www.edenbounty.org/api/v1/public/contact",
        headers: { host: "www.edenbounty.org", "x-forwarded-proto": "http", origin: "http://www.edenbounty.org" },
      },
      {
        url: "https://www.edenbounty.org/api/v1/public/contact",
        headers: { host: "www.edenbounty.org", "x-forwarded-proto": "https", origin: "https://unrelated.example" },
      },
      {
        url: "https://www.edenbounty.org/api/v1/public/contact",
        headers: { host: "www.edenbounty.org", "x-forwarded-proto": "https", origin: "null" },
      },
    ];

    for (const c of rejectedCases) {
      const req = new NextRequest(c.url, { method: "POST", headers: c.headers });
      const res = await proxy(req);
      expect(res.status).toBe(403);
      expect((await res.json()).detail).toBe("Request origin not permitted by security policy");
    }
  } finally {
    mutableEnv.NODE_ENV = prevNodeEnv;
    if (prevSiteUrl === undefined) delete mutableEnv.NEXT_PUBLIC_SITE_URL;
    else mutableEnv.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
    if (prevVercelUrl === undefined) delete mutableEnv.VERCEL_URL;
    else mutableEnv.VERCEL_URL = prevVercelUrl;
    if (prevAllowed === undefined) delete mutableEnv.VERCEL_ALLOWED_ORIGINS;
    else mutableEnv.VERCEL_ALLOWED_ORIGINS = prevAllowed;
  }
});

test("same-origin API proxy normalizes the trusted frontend origin and rejects foreign origins", async ({ request }) => {
  const frontendOrigin = new URL(process.env.PW_BASE_URL!).origin;
  const accepted = await request.get(`${process.env.PW_BASE_URL}/api/v1/auth/me`, {
    headers: { Origin: frontendOrigin },
  });
  // A 401 confirms the request reached FastAPI's session validation instead of failing its origin check.
  expect(accepted.status()).toBe(401);

  const rejected = await request.post(`${process.env.PW_BASE_URL}/api/v1/auth/login`, {
    headers: { Origin: "https://attacker.example" },
    data: { email: "nobody@example.invalid", password: "not-a-real-password" },
  });
  expect(rejected.status()).toBe(403);
  expect((await rejected.json()).detail).toBe("Request origin not permitted by security policy");
});

test("forgot-password refuses to claim OTP dispatch when email delivery is unavailable", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(customerEmail);
  await page.getByRole("button", { name: /Send 6-Digit Code/ }).click();
  await expect(page.getByText(/email delivery is currently unavailable/i)).toBeVisible();
  await expect(page.getByText(/verification code has been dispatched/i)).toHaveCount(0);
});

test("google oauth callback handles missing parameters and invalid state gracefully", async ({ page }) => {
  await page.goto("/auth/google/callback");
  await expect(page.getByText(/Missing Google authorization parameters/i)).toBeVisible();

  await page.goto("/auth/google/callback?code=fake-code&state=invalid-state");
  await expect(page.getByText(/Invalid or expired Google OAuth state/i)).toBeVisible();
});

test("administrator reset link changes password and revokes the existing session", async ({ browser }) => {
  test.setTimeout(90_000);
  const customerContext = await browser.newContext();
  const customerPage = await customerContext.newPage();
  await loginCustomer(customerPage);
  const beforeReset = await customerPage.request.get(`${process.env.PW_BASE_URL}/api/v1/customer/me`);
  expect(beforeReset.status()).toBe(200);

  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await loginAdmin(adminPage);
  await adminPage.goto(`/admin/customers/${ids.customerAId}`);
  await adminPage.getByRole("button", { name: "Send password reset link" }).click();
  await adminPage.getByRole("button", { name: "Issue reset link" }).click();
  const link = adminPage.getByRole("textbox", { name: "password reset link" });
  await expect(link).toBeVisible();
  const resetUrl = await link.inputValue();
  await customerPage.goto(resetUrl);
  await customerPage.getByLabel("New password", { exact: true }).fill(process.env.PW_RESET_PASSWORD!);
  await customerPage.getByLabel("Confirm password", { exact: true }).fill(process.env.PW_RESET_PASSWORD!);
  await customerPage.getByRole("button", { name: "Save password" }).click();
  await expect(customerPage.getByText(/any other signed-in sessions were signed out/i)).toBeVisible();
  const revoked = await customerPage.request.get(`${process.env.PW_BASE_URL}/api/v1/customer/me`);
  expect(revoked.status()).toBe(401);

  await customerPage.goto("/login");
  const form = customerPage.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill(customerEmail);
  await form.getByLabel("Password", { exact: true }).fill(process.env.PW_RESET_PASSWORD!);
  await form.getByRole("button", { name: "Sign in" }).click();
  await customerPage.waitForURL(/\/account(?:$|\/)/);
  await customerContext.close();
  await adminContext.close();
});

test("expired portal sessions are rejected", async ({ page }) => {
  await loginCustomer(page, customerBEmail);
  try {
    execFileSync("backend/.venv/bin/python", ["e2e/expire_session.py", customerBEmail], {
      env: { ...process.env, PYTHONPATH: "backend" },
      stdio: "pipe",
      encoding: "utf-8",
    });
  } catch (err: unknown) {
    const error = err as { stdout?: string; stderr?: string; message?: string };
    const details = [error.message, error.stderr, error.stdout].filter(Boolean).join("\n--- Subprocess Output ---\n");
    throw new Error(`Failed to execute expire_session.py for ${customerBEmail}:\n${details}`);
  }
  const expired = await page.request.get(`${process.env.PW_BASE_URL}/api/v1/customer/me`);
  expect(expired.status()).toBe(401);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login/);
});

test("admin session uses a browser-session-only cookie by default, persists across tabs/refreshes, and revokes on logout", async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext();
  const page = await context.newPage();

  // 1. Default sign-in (Remember Me unchecked) -> browser-session-only cookie (expires === -1)
  await loginAdmin(page);
  const cookies = await context.cookies();
  const adminCookie = cookies.find((c) => c.name === "eb_admin_session");
  expect(adminCookie).toBeDefined();
  expect(adminCookie!.httpOnly).toBe(true);
  expect(adminCookie!.expires).toBe(-1);

  // 2. Page refresh keeps session valid
  await page.reload();
  await page.waitForURL(/\/admin/);
  await expect(page.getByRole("button", { name: "Log out of console" })).toBeVisible();
  expect((await page.request.get(`${process.env.PW_BASE_URL}/api/v1/auth/me`)).status()).toBe(200);

  // 3. Second tab in same browser context shares valid session
  const secondTab = await context.newPage();
  await secondTab.goto("/admin/enquiries");
  await expect(secondTab).toHaveURL(/\/admin\/enquiries/);
  expect((await secondTab.request.get(`${process.env.PW_BASE_URL}/api/v1/auth/me`)).status()).toBe(200);

  // 4. Simulated browser restart (fresh context without session cookies) does NOT silently authenticate
  const reopenedContext = await browser.newContext();
  const reopenedPage = await reopenedContext.newPage();
  await reopenedPage.goto("/admin");
  await expect(reopenedPage).toHaveURL(/\/login/);
  await reopenedContext.close();

  // 5. Logout revokes server-side session across all tabs
  const logoutBtn = page.getByRole("button", { name: "Log out of console" });
  await expect(logoutBtn).toBeVisible();
  await logoutBtn.click();
  await expect(page).toHaveURL(/\/login/);
  expect((await page.request.get(`${process.env.PW_BASE_URL}/api/v1/auth/me`)).status()).toBe(401);
  expect((await secondTab.request.get(`${process.env.PW_BASE_URL}/api/v1/auth/me`)).status()).toBe(401);

  // 6. Explicit "Keep me signed in on this device" sets a persistent cookie
  await page.goto("/login");
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill(adminEmail);
  await form.locator('input[autocomplete="current-password"]').fill(testPassword);
  await form.getByLabel("Keep me signed in on this device").check();
  await form.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/admin(?:$|\/)/);

  const persistentCookies = await context.cookies();
  const persistentAdminCookie = persistentCookies.find((c) => c.name === "eb_admin_session");
  expect(persistentAdminCookie).toBeDefined();
  expect(persistentAdminCookie!.expires).toBeGreaterThan(Date.now() / 1000 + 3600);

  const logoutBtn2 = page.getByRole("button", { name: "Log out of console" });
  await expect(logoutBtn2).toBeVisible();
  await logoutBtn2.click();
  await expect(page).toHaveURL(/\/login/);
  await context.close();
});

test("admin login avoids duplicate /auth/me, emits safe Server-Timing, handles concurrent 60s activity updates, and rejects idle/absolute expiration", async ({ page }) => {
  test.setTimeout(90_000);
  let meCallsDuringLogin = 0;
  let serverTimingHeader = "";
  let sessionCookieHeader = "";

  page.on("request", (req) => {
    if (req.url().includes("/api/v1/auth/me") && req.method() === "GET") {
      meCallsDuringLogin += 1;
    }
  });
  page.on("response", (res) => {
    if (res.url().includes("/api/v1/auth/login") && res.request().method() === "POST") {
      serverTimingHeader = res.headers()["server-timing"] ?? "";
      sessionCookieHeader = res.headers()["set-cookie"] ?? "";
    }
  });

  await Promise.all([
    page.waitForResponse((res) => res.url().includes("/api/v1/auth/me")),
    page.goto("/login"),
  ]);
  meCallsDuringLogin = 0;

  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill(adminEmail);
  await form.locator('input[autocomplete="current-password"]').fill(testPassword);
  await form.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/admin(?:$|\/)/);

  // Confirm no duplicate /auth/me call was issued during login
  expect(meCallsDuringLogin).toBe(0);
  // Confirm safe Server-Timing metrics (no tokens/passwords/emails)
  expect(serverTimingHeader).toMatch(/db;dur=\d+\.\d+, argon2;dur=\d+\.\d+, total;dur=\d+\.\d+/);
  expect(serverTimingHeader).not.toContain(adminEmail);
  // Confirm HttpOnly, SameSite=lax, Path=/, and no Max-Age/Expires on default session-only cookie
  if (sessionCookieHeader) {
    expect(sessionCookieHeader.toLowerCase()).toContain("httponly");
    expect(sessionCookieHeader.toLowerCase()).toContain("samesite=lax");
    expect(sessionCookieHeader.toLowerCase()).toContain("path=/");
    expect(sessionCookieHeader.toLowerCase()).not.toContain("max-age=");
  }

  // Concurrent requests around the 60s activity-update threshold all succeed cleanly
  execFileSync("backend/.venv/bin/python", ["e2e/expire_session.py", adminEmail, "admin-activity-stale"], {
    env: { ...process.env, PYTHONPATH: "backend" },
    stdio: "pipe",
  });
  const concurrentValid = await Promise.all(
    Array.from({ length: 5 }, () => page.request.get(`${process.env.PW_BASE_URL}/api/v1/auth/me`))
  );
  for (const res of concurrentValid) {
    expect(res.status()).toBe(200);
  }

  // Idle timeout (> 30 min inactivity) rejects parallel requests and cannot be revived
  execFileSync("backend/.venv/bin/python", ["e2e/expire_session.py", adminEmail, "admin-idle"], {
    env: { ...process.env, PYTHONPATH: "backend" },
    stdio: "pipe",
  });
  const concurrentIdle = await Promise.all(
    Array.from({ length: 3 }, () => page.request.get(`${process.env.PW_BASE_URL}/api/v1/auth/me`))
  );
  for (const res of concurrentIdle) {
    expect(res.status()).toBe(401);
  }

  // Re-login and test absolute expiration (> 8 hours) independently with parallel requests
  await loginAdmin(page);
  execFileSync("backend/.venv/bin/python", ["e2e/expire_session.py", adminEmail, "admin-absolute"], {
    env: { ...process.env, PYTHONPATH: "backend" },
    stdio: "pipe",
  });
  const concurrentAbsolute = await Promise.all(
    Array.from({ length: 3 }, () => page.request.get(`${process.env.PW_BASE_URL}/api/v1/auth/me`))
  );
  for (const res of concurrentAbsolute) {
    expect(res.status()).toBe(401);
  }
});
