import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";

const host = "127.0.0.1";
const port = 4173;
const baseUrl = `http://${host}:${port}`;
const env = {
  ...process.env,
  HOSTNAME: host,
  PORT: String(port),
  NEXT_PUBLIC_USE_SUPABASE_AUTH: "true",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "ci-placeholder-not-a-secret",
  NEXT_PUBLIC_SITE_URL: baseUrl,
  SUPABASE_SERVICE_ROLE_KEY: "ci-placeholder-not-a-secret",
  NEXT_TELEMETRY_DISABLED: "1",
};

const server = spawn(
  "npm",
  ["run", "dev", "--", "--webpack", "--hostname", host, "--port", String(port)],
  { env, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" }
);
let serverOutput = "";
server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if (server.exitCode !== null) throw new Error("Next.js server exited before becoming ready.");
    try {
      const response = await fetch(`${baseUrl}/reset-password`);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await delay(1000);
  }
  if (!ready) throw new Error("Next.js server did not become ready.\n" + serverOutput);
  console.log("PASS: isolated Next.js server is ready.");

  browser = await chromium.launch({ headless: true, channel: "chrome" });

  async function verifyDeferredUntilClick(path, expectedRequestPart, routePattern) {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(20000);
    const authRequests = [];
    page.on("request", (request) => {
      if (request.url().includes("/auth/v1/verify") || request.url().includes("/auth/v1/token?grant_type=pkce")) {
        authRequests.push(request.url());
      }
    });
    await page.route(routePattern, (route) =>
      route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ code: "otp_expired", message: "Invalid or expired test token" }),
      })
    );
    if (path.includes("?code=")) {
      // Supabase PKCE exchange requires the verifier saved during the original auth request.
      await page.addInitScript(() => {
        localStorage.setItem("sb-example-auth-token-code-verifier", "ci-dummy-code-verifier");
      });
    }

    await page.goto(`${baseUrl}${path}`);
    await page.getByRole("button", { name: "Continue to password reset" }).waitFor();
    await page.waitForTimeout(1200);
    if (authRequests.length !== 0) {
      throw new Error("One-time recovery credential was exchanged during page load.");
    }

    // Refreshing the landing page must not consume or discard the one-time credential.
    await page.reload();
    await page.getByRole("button", { name: "Continue to password reset" }).waitFor();
    await page.waitForTimeout(500);
    if (authRequests.length !== 0) {
      throw new Error("One-time recovery credential was exchanged during a page refresh.");
    }

    const exchange = page.waitForRequest((request) => request.url().includes(expectedRequestPart));
    await page.getByRole("button", { name: "Continue to password reset" }).click();
    await exchange;
    if (authRequests.length !== 1) {
      throw new Error(`Expected exactly one explicit token exchange; observed ${authRequests.length}.`);
    }
    if (new URL(page.url()).search) {
      throw new Error("Recovery credential remained in the address bar after explicit confirmation.");
    }
    await page.getByText(/This link is invalid or has expired/i).waitFor();
    await page.close();
  }

  console.log("Testing token_hash recovery flow...");
  await verifyDeferredUntilClick(
    "/reset-password?token_hash=ci-dummy-recovery-token&type=recovery",
    "/auth/v1/verify",
    "**/auth/v1/verify**"
  );
  console.log("PASS: token_hash recovery OTP is not consumed by initial page load or refresh; explicit click triggers verification.");

  console.log("Testing PKCE recovery flow...");
  await verifyDeferredUntilClick(
    "/reset-password?code=ci-dummy-pkce-code",
    "/auth/v1/token?grant_type=pkce",
    "**/auth/v1/token*"
  );
  console.log("PASS: PKCE authorization code is not exchanged by initial page load or refresh; explicit click triggers exchange.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (server.pid && process.platform !== "win32") {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      server.kill("SIGTERM");
    }
  } else {
    server.kill("SIGTERM");
  }
}
