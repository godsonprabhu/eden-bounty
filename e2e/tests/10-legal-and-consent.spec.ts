import { expect, test } from "@playwright/test";
import { loginInvestor } from "../test-helpers";

test("public legal pages, footer links, registration links, and cookie consent persistence work without auth", async ({ page }) => {
  // 1. Legal pages load publicly without authentication
  await page.goto("/privacy-policy");
  await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();
  await expect(page.getByText(/PDPA/i).first()).toBeVisible();
  await expect(page.getByText(/Google OAuth 2\.0/i).first()).toBeVisible();
  await expect(page.getByText("info@edenbounty.org").first()).toBeVisible();

  await page.goto("/terms");
  await expect(page.getByRole("heading", { name: "Terms & Conditions" })).toBeVisible();

  await page.goto("/cookie-policy");
  await expect(page.getByRole("heading", { name: "Cookie Policy" })).toBeVisible();
  await expect(page.getByText("eb_investor_session").first()).toBeVisible();
  await expect(page.getByText("eb_google_pkce").first()).toBeVisible();

  await page.goto("/investor-terms");
  await expect(page.getByRole("heading", { name: "Investor Portal Terms" })).toBeVisible();

  // 2. Cookie consent banner appears, Reject Optional persists after reload, and can be reopened
  await page.goto("/");
  const consentDialog = page.getByRole("dialog", { name: "Cookie and privacy preferences" });
  await expect(consentDialog).toBeVisible();
  await consentDialog.getByRole("button", { name: "Reject Optional" }).click();
  await expect(consentDialog).toBeHidden();

  const storedAfterReject = await page.evaluate(() => window.localStorage.getItem("eb_cookie_consent"));
  expect(storedAfterReject).toBeTruthy();
  const parsedReject = JSON.parse(storedAfterReject!);
  expect(parsedReject.version).toBe(1);
  expect(parsedReject.necessary).toBe(true);
  expect(parsedReject.optional).toBe(false);

  await page.reload();
  await expect(consentDialog).toBeHidden();

  // Reopen via footer Cookie Preferences button, Customize -> Save Preferences
  const footer = page.locator("footer");
  await footer.getByRole("button", { name: "Cookie Preferences" }).click();
  await expect(consentDialog).toBeVisible();
  await consentDialog.getByLabel("Enable optional cookies").check();
  await consentDialog.getByRole("button", { name: "Save Preferences" }).click();
  await expect(consentDialog).toBeHidden();

  const storedAfterSave = await page.evaluate(() => window.localStorage.getItem("eb_cookie_consent"));
  expect(JSON.parse(storedAfterSave!).optional).toBe(true);

  // 3. Footer links navigate properly
  await footer.getByRole("link", { name: "Privacy Policy" }).click();
  await page.waitForURL("**/privacy-policy");

  // 4. Registration consent links work
  await page.goto("/register");
  await expect(page.locator("a[href='/terms']").first()).toBeVisible();
  await expect(page.locator("a[href='/privacy-policy']").first()).toBeVisible();
});

test("rejecting optional cookies preserves investor authentication, Google OAuth button, and Investor Alerts consent", async ({ page }) => {
  await page.goto("/investors/login");
  const consentDialog = page.getByRole("dialog", { name: "Cookie and privacy preferences" });
  if (await consentDialog.isVisible()) {
    await consentDialog.getByRole("button", { name: "Reject Optional" }).click();
  }

  // Google OAuth button remains functional on Customer Login (/login), not on Investor Login
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /Continue with Google/i })).toBeVisible();

  await page.goto("/investors/login");
  await expect(page.locator("#main").getByRole("link", { name: "Investor Terms" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Continue with Google/i })).toHaveCount(0);

  // Necessary session cookie login still works after Reject Optional
  await loginInvestor(page);
  await page.goto("/investors/portal?section=alerts");
  await expect(page.getByRole("heading", { name: /Investor Alerts/i })).toBeVisible();

  // Existing Privacy Notice consent validation remains intact
  await page.getByRole("button", { name: "Privacy Notice" }).click();
  await expect(page.getByRole("heading", { name: "Privacy Notice" })).toBeVisible();
});
