import { expect, test } from "@playwright/test";
import { loginInvestor } from "../test-helpers";

test("investor login lands on Overview as first sidebar item, switches MYR/INR, filters performance, and submits expectations", async ({ page }) => {
  test.setTimeout(90_000);

  await loginInvestor(page);
  await expect(page).toHaveURL(/\/investors\/portal/);

  // 1. Overview is the first sidebar item and active by default
  const navButtons = page.locator('nav[aria-label="Investor Relations Sections"] button');
  await expect(navButtons.first()).toContainText("Overview");
  await expect(navButtons.nth(1)).toContainText("Financial Highlights");
  await expect(page.getByRole("heading", { level: 1, name: /Investor Overview/i })).toBeVisible();

  // 2. Key sections and corrected financial labels render cleanly
  await expect(page.getByText("Total Capital Invested")).toBeVisible();
  await expect(page.getByText("Active Investment Principal")).toBeVisible();
  await expect(page.getByText("Current Investment Value")).toBeVisible();
  await expect(page.getByText("Total Recognized Profit", { exact: true })).toBeVisible();
  await expect(page.getByText("Realized ROI")).toBeVisible();
  await expect(page.getByText("Total ROI")).toBeVisible();
  await expect(page.getByText("Where Your Investment Goes")).toBeVisible();
  await expect(page.getByText("Investment Performance")).toBeVisible();
  await expect(page.getByText("My Expectations")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent Activity", exact: true })).toBeVisible();
  await expect(page.getByText("Documents & Announcements")).toBeVisible();

  // 3. Reporting currency toggle MYR -> INR updates summary cards and rate banner
  const currencyGroup = page.getByRole("group", { name: "Reporting currency" });
  // The disposable full-browser suite deliberately runs legacy auth/API mode,
  // while Supabase-specific CI jobs run with NEXT_PUBLIC_USE_SUPABASE_AUTH=true.
  // Supabase mode maps the dashboard to /api/portal/investor/overview;
  // legacy mode uses the full dashboard contract at /api/v1/investor/dashboard.
  const overviewResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    const isOverviewRoute =
      url.pathname === "/api/portal/investor/overview" ||
      url.pathname === "/api/v1/investor/dashboard";
    return isOverviewRoute && url.searchParams.get("currency") === "INR";
  });
  await currencyGroup.getByRole("button", { name: "INR" }).click();
  const inrResponse = await overviewResponse;
  expect(
    inrResponse.ok(),
    `INR overview request failed with HTTP ${inrResponse.status()}: ${await inrResponse.text()}`,
  ).toBeTruthy();
  await expect(page.getByText("Financial Summary (INR)")).toBeVisible();
  await expect(page.getByText(/1 MYR = 19\.2500 INR/)).toBeVisible();

  // 4. Date filter works
  await page.getByRole("group", { name: "Date range filter" }).getByRole("button", { name: "6 Months" }).click();

  // 5. Submit non-binding expectations
  const consentBanner = page.getByRole("dialog", { name: "Cookie and privacy preferences" });
  if (await consentBanner.isVisible()) {
    await consentBanner.getByRole("button", { name: "Reject Optional" }).click();
  }
  await page.getByRole("button", { name: /Submit Expectations/i }).click();
  await page.getByPlaceholder("e.g. 12.5").fill("11.5");
  await page.getByPlaceholder("e.g. 3–5 Years").fill("3 Years");
  await page.getByPlaceholder("Constructive suggestions...").fill("Quarterly division summary");
  await page.locator("form").getByRole("button", { name: /Submit Expectations/i }).click();

  await expect(page.getByText(/Submitted/i).first()).toBeVisible();
  await expect(page.getByText("Quarterly division summary")).toBeVisible();

  // 6. Existing sections remain accessible
  await navButtons.nth(1).click();
  await expect(page.getByRole("heading", { level: 1, name: /Financial Highlights/i })).toBeVisible();
});
