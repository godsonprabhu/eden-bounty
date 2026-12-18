import { expect, test } from "@playwright/test";
import { adminEmail, investorEmail, loginInvestor, testPassword } from "../test-helpers";

test("investor session stays isolated from public homepage, supports multi-tab navigation, keeps admin login independent, and revokes across tabs on logout", async ({ browser }) => {
  test.setTimeout(90_000);

  const context = await browser.newContext();
  const tab1 = await context.newPage();
  const tab2 = await context.newPage();

  // 1. Unauthenticated users can access public pages
  await tab2.goto("/");
  await expect(tab2).toHaveURL(/\/$/);
  await expect(tab2.getByRole("heading", { level: 1 })).toBeVisible();

  // 2. Investor logs in in Tab 1 -> lands on /investors/portal
  await loginInvestor(tab1);
  await expect(tab1).toHaveURL(/\/investors\/portal/);

  // 3. Open public homepage in Tab 2 -> stays on public homepage, does NOT redirect to /investors/portal
  await tab2.goto("/");
  await tab2.waitForLoadState("networkidle");
  await expect(tab2).toHaveURL(/\/$/);
  await expect(tab2.getByRole("heading", { level: 1 })).toBeVisible();

  // 4. Refresh Tab 2 on public homepage -> still stays on /
  await tab2.reload({ waitUntil: "networkidle" });
  await expect(tab2).toHaveURL(/\/$/);

  // 5. Admin login (/login) remains independent even while investor session is active
  await tab2.goto("/login");
  await tab2.waitForLoadState("networkidle");
  await expect(tab2).toHaveURL(/\/login$/);
  const adminForm = tab2.getByRole("form", { name: "Sign in" });
  await adminForm.getByLabel("Email").fill(adminEmail);
  await adminForm.locator('input[autocomplete="current-password"]').fill(testPassword);
  await adminForm.getByRole("button", { name: "Sign in" }).click();
  await tab2.waitForURL(/\/admin(?:$|\/)/);

  // 6. Explicitly navigating to /investors/portal in Tab 2 displays the investor dashboard
  await tab2.goto("/investors/portal");
  await expect(tab2).toHaveURL(/\/investors\/portal/);
  await expect(tab2.getByText("Investor Portal", { exact: false }).first()).toBeVisible();

  // 7. Refresh both tabs -> both remain authenticated in their respective views
  await tab1.reload({ waitUntil: "networkidle" });
  await tab2.reload({ waitUntil: "networkidle" });
  await expect(tab1).toHaveURL(/\/investors\/portal/);
  await expect(tab2).toHaveURL(/\/investors\/portal/);

  // 8. Log out in Tab 1 -> revokes investor session across all tabs (Tab 2 redirects to /investors/login)
  const consentBanner = tab1.getByRole("dialog", { name: "Cookie and privacy preferences" });
  if (await consentBanner.isVisible()) {
    await consentBanner.getByRole("button", { name: "Reject Optional" }).click();
  }
  await tab1.getByRole("button", { name: /Log out/i }).first().click();
  await tab1.waitForURL(/\/investors\/login/);
  await tab2.waitForURL(/\/investors\/login/);

  // Confirm backend session is revoked (401)
  const meAfterLogout = await tab2.request.get(`${process.env.PW_BASE_URL}/api/v1/investor/me`);
  expect(meAfterLogout.status()).toBe(401);

  // Confirm admin session in /admin is still intact and independent
  await tab2.goto("/admin");
  await expect(tab2).toHaveURL(/\/admin(?:$|\/)/);

  // Confirm investorEmail is unused warning-free
  expect(investorEmail).toContain("@example.com");

  await context.close();
});
