import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";
import { customerBEmail, customerEmail, loginCustomer, loginAdmin, ids } from "../test-helpers";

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
      const res = proxy(req);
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
    const previewRes = proxy(previewReq);
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get("x-middleware-request-origin")).toBe("https://eden-bounty-client.vercel.app");

    // When NEXT_PUBLIC_SITE_URL is configured, preview requests normalize to it.
    mutableEnv.NEXT_PUBLIC_SITE_URL = "https://www.edenbounty.org";
    const previewWithSiteRes = proxy(previewReq);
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
      const res = proxy(req);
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

test("forgot-password uses a generic response without sending email", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(customerEmail);
  await page.getByRole("button", { name: /Send 6-Digit Code/ }).click();
  await expect(page.getByText(/If an account is associated with this email address/i)).toBeVisible();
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
