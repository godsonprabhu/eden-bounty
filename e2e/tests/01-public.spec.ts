import { expect, test } from "@playwright/test";
import { loginAdmin } from "../test-helpers";

test("public navigation and active divisions render", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await expect(page).toHaveTitle("Eden Bounty | Trading & Commercial Solutions");
  const primaryNavigation = page.getByRole("navigation", { name: "Primary" });
  const servicesLink = primaryNavigation.getByRole("link", { name: "Services", exact: true });
  await servicesLink.click();
  await expect(page).toHaveURL(/\/services/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: /Mineral Water/ }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /Scrap Trading/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Enquire/ }).first()).toHaveAttribute("href", /\/rfq\?division=/);
});

test("public SEO metadata, sitemap, robots rules, and private noindex are correct", async ({ page }) => {
  test.setTimeout(90_000);
  const canonicalBase = "https://eden-bounty.vercel.app";
  await page.goto("/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", canonicalBase);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Malaysia-based wholesale trading company/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Eden Bounty | Trading & Commercial Solutions");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  if (process.env.GOOGLE_SITE_VERIFICATION) {
    await expect(page.locator('meta[name="google-site-verification"]')).toHaveAttribute("content", process.env.GOOGLE_SITE_VERIFICATION);
  } else {
    await expect(page.locator('meta[name="google-site-verification"]')).toHaveCount(0);
  }
  const graphScripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(graphScripts.length).toBeGreaterThanOrEqual(2);
  expect(graphScripts.map((json) => JSON.parse(json))).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ "@graph": expect.arrayContaining([expect.objectContaining({ "@type": "Organization" }), expect.objectContaining({ "@type": "WebSite" })]) }),
      expect.objectContaining({ "@type": "WebPage" }),
    ]),
  );

  const sitemapResponse = await page.request.get(`${process.env.PW_BASE_URL}/sitemap.xml`);
  expect(sitemapResponse.status()).toBe(200);
  const sitemap = await sitemapResponse.text();
  for (const publicPath of ["", "/about", "/contact", "/services", "/rfq", "/services/mineral-water", "/services/scrap-trading"]) {
    expect(sitemap).toContain(`${canonicalBase}${publicPath}`);
  }
  for (const privateOrRedirected of ["/admin", "/account", "/investors/portal", "/login", "/operations"]) {
    expect(sitemap).not.toContain(`${canonicalBase}${privateOrRedirected}`);
  }

  const robotsResponse = await page.request.get(`${process.env.PW_BASE_URL}/robots.txt`);
  expect(robotsResponse.status()).toBe(200);
  const robots = await robotsResponse.text();
  expect(robots).toContain(`Sitemap: ${canonicalBase}/sitemap.xml`);
  for (const privatePath of ["/admin", "/account", "/investors/portal", "/login", "/api/"]) {
    expect(robots).toContain(`Disallow: ${privatePath}`);
  }
  expect(robots).not.toContain("Disallow: /services");

  for (const publicPath of ["/about", "/contact", "/services", "/rfq", "/services/mineral-water"]) {
    const response = await page.goto(publicPath, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/.+/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${canonicalBase}${publicPath}`);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
    await expect(page.locator('meta[name="robots"]')).not.toHaveAttribute("content", /noindex/);
  }

  for (const privatePath of ["/login", "/register", "/forgot-password", "/reset-password", "/verify-email", "/auth/google/callback", "/investors/login"]) {
    await page.goto(privatePath, { waitUntil: "domcontentloaded" });
    const robotsDirectives = await page.locator('meta[name="robots"]').evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("content") ?? ""),
    );
    expect(robotsDirectives.length).toBeGreaterThan(0);
    expect(robotsDirectives.every((content) => /noindex/i.test(content))).toBe(true);
  }

  await loginAdmin(page);
  const adminRobotsDirectives = await page.locator('meta[name="robots"]').evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("content") ?? ""),
  );
  expect(adminRobotsDirectives.length).toBeGreaterThan(0);
  expect(adminRobotsDirectives.every((content) => /noindex/i.test(content))).toBe(true);
});

test("about and services pages are reachable from the public navigation", async ({ page }) => {
  await page.goto("/");
  const primaryNavigation = page.getByRole("navigation", { name: "Primary" });
  await primaryNavigation.getByRole("link", { name: "About", exact: true }).click();
  await expect(page).toHaveURL(/\/about/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/services");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/all services/i).first()).toBeVisible();
});

test("RFQ enforces required fields and submits synthetic data", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/rfq");
  const nextContact = page.getByRole("button", { name: /Continue to Contact Details/ });
  await expect(nextContact).toBeDisabled();
  await page.getByRole("radio", { name: /Mineral Water/ }).click();
  await nextContact.click();
  await page.getByRole("button", { name: /Continue to Requirements/ }).click();
  await expect(page.getByRole("alert").getByRole("button", { name: "Contact person full name is required." })).toBeVisible();

  await page.locator('input[name="fullName"]').fill("Synthetic Browser Contact");
  await page.locator('input[name="companyName"]').fill("Synthetic Browser Buyer");
  await page.locator('input[name="businessEmail"]').fill(`rfq-${Date.now()}@example.com`);
  await page.locator('input[name="country"]').fill("Malaysia");
  await page.getByRole("button", { name: /Continue to Requirements/ }).click();
  await page.locator('input[name="productFocus"]').fill("Synthetic acceptance bottled water");
  await page.getByRole("button", { name: /Review & Compile RFQ/ }).click();
  await expect(page.getByRole("button", { name: /Submit Official RFQ Online/ })).toBeVisible();

  const submitted = page.waitForResponse((response) =>
    response.url().includes("/api/public/rfq/enquire") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /Submit Official RFQ Online/ }).click();
  const response = await submitted;
  expect(response.status()).toBe(201);
  const confirmation = page.getByRole("region", { name: "Enquiry Submission Confirmation" });
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText(/EB-RFQ-/);
});

test("services layout does not overflow a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/services");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const widths = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
});

test("contact form submits successfully through same-origin proxy and rejects foreign origins", async ({ page, request }) => {
  await page.goto("/contact");
  await page.locator('input[name="firstName"]').fill("Ahmad");
  await page.locator('input[name="lastName"]').fill("Razali");
  await page.locator('input[name="email"]').fill(`contact-${Date.now()}@example.com`);
  await page.locator('input[name="company"]').fill("Apex Logistics Sdn Bhd");
  await page.locator('input[name="country"]').fill("Malaysia");
  await page.locator('textarea[name="comments"]').fill("Requesting corporate liaison contact for commercial partnership.");

  const submitted = page.waitForResponse((response) =>
    response.url().includes("/api/public/contact") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /Send Message/ }).click();
  const response = await submitted;
  expect(response.status()).toBe(201);

  const confirmation = page.getByRole("region", { name: "Contact submission confirmation" });
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText(/EB-CON-/);

  const rejected = await request.post(`${process.env.PW_BASE_URL}/api/v1/public/contact`, {
    headers: { Origin: "https://unrelated-attacker.example" },
    data: {
      first_name: "Ahmad",
      last_name: "Razali",
      email: "ahmad@example.com",
      company_name: "Apex Logistics Sdn Bhd",
      country: "Malaysia",
      comments: "Attempt from an unauthorized origin.",
    },
  });
  expect(rejected.status()).toBe(403);
  expect((await rejected.json()).detail).toBe("Request origin not permitted by security policy");
});
