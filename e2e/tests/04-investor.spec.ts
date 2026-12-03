import { expect, test } from "@playwright/test";
import { ids, loginInvestor } from "../test-helpers";

test("investor sees their overview, history and approved updates", async ({ page }) => {
  test.setTimeout(75_000);
  await loginInvestor(page);
  await expect(page.getByRole("heading", { name: "Investor Overview" })).toBeVisible();
  await expect(page.getByText("Synthetic Investor A").first()).toBeVisible();

  await page.goto("/investors/portal/investments");
  await expect(page.getByText("EB-INV-PW-0001")).toBeVisible();
  await expect(page.getByText("MYR 50,000.00", { exact: true }).first()).toBeVisible();
  await page.goto("/investors/portal/updates");
  await expect(page.getByText("Synthetic public investor update")).toBeVisible();
  await expect(page.getByText("Synthetic private investor B update")).toHaveCount(0);

});

test("investor document downloads are restricted to the signed-in owner", async ({ page }) => {
  await loginInvestor(page);
  const download = await page.request.get(`${process.env.PW_BASE_URL}/api/v1/investor/documents/${ids.documentAId}/download`);
  expect(download.status()).toBe(200);
  expect(download.headers()["content-type"]).toContain("application/pdf");
  const foreignDocument = await page.request.get(`${process.env.PW_BASE_URL}/api/v1/investor/documents/${ids.documentBId}/download`);
  expect(foreignDocument.status()).toBe(404);
});

test("investor document library renders its permitted documents", async ({ page }) => {
  await loginInvestor(page);
  await page.goto("/investors/portal/documents");
  await expect(page.getByText("Synthetic investor A report").first()).toBeVisible();
  await expect(page.getByText("Synthetic investor B private report")).toHaveCount(0);
});

test("investor portal modules render only real backend data, show clean empty states, and surface API errors without fallback mock figures", async ({ page }) => {
  test.setTimeout(90_000);
  await loginInvestor(page);

  const sections = [
    "highlights",
    "statements",
    "reports",
    "kit",
    "announcements",
    "presentations",
    "meetings",
    "dividends",
    "calendar",
    "alerts",
  ];

  // Verify frontend renders clean empty states with zero hardcoded fallback figures when backend returns no records
  await page.route("**/api/v1/investor/content*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: [] }) })
  );

  for (const section of sections) {
    await page.goto(`/investors/portal?section=${section}`);
    await page.waitForLoadState("networkidle");
    // Removed demo figures must never appear
    await expect(page.getByText("31,958.31")).toHaveCount(0);
    await expect(page.getByText("5,532.79")).toHaveCount(0);
    await expect(page.getByText("13,955.66")).toHaveCount(0);
    await expect(page.getByText("Form 56-1")).toHaveCount(0);
  }

  // Verify API failure surfaces an error state rather than fabricated fallback data
  await page.unroute("**/api/v1/investor/content*");
  await page.route("**/api/v1/investor/content?section=highlights", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ detail: "Simulated backend failure" }) })
  );
  await page.goto("/investors/portal?section=highlights");
  await expect(page.getByRole("alert").filter({ hasText: /Unable to load records/i })).toBeVisible();
  await expect(page.getByText("31,958.31")).toHaveCount(0);
});
