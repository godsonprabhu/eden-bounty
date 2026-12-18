import { expect, test } from "@playwright/test";
import { ids, investorEmail, loginAdmin, testPassword } from "../test-helpers";

test("admin reviews a seeded enquiry, converts it to an order, and logs out", async ({ page }) => {
  test.setTimeout(80_000);
  await loginAdmin(page);
  const meResponse = await page.request.get(`${process.env.PW_BASE_URL}/api/v1/auth/me`);
  expect(meResponse.status()).toBe(200);
  expect((await meResponse.json()).data.email).toBe(process.env.PW_ADMIN_EMAIL);
  await expect(page.getByRole("link", { name: "Enquiries" })).toBeVisible();

  await page.goto(`/admin/enquiries/${ids.enquiryId}`);
  await expect(page.getByText("Synthetic bottled water acceptance fixture").first()).toBeVisible();
  await page.getByLabel("Internal operational note content").fill("Synthetic Playwright review note");
  await page.getByRole("button", { name: "Add Note" }).click();
  await expect(page.getByText("Internal note appended successfully")).toBeVisible();

  await page.getByRole("button", { name: "Convert to order" }).click();
  await expect(page.getByRole("dialog", { name: /Convert EB-RFQ-PW-FIXTURE-0001 to an order/ })).toBeVisible();
  await page.getByRole("button", { name: "Create order" }).click();
  const createdToast = page.getByText(/Order EB-ORD-/);
  await expect(createdToast).toBeVisible();
  expect((await createdToast.innerText()).match(/EB-ORD-[A-Z0-9-]+/)?.[0]).toBeTruthy();

  const logoutResponse = page.waitForResponse((response) =>
    response.url().includes("/api/v1/auth/logout") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Log out of console" }).click();
  expect((await logoutResponse).ok()).toBe(true);
  await page.waitForURL(/\/login/);
  const revoked = await page.request.get(`${process.env.PW_BASE_URL}/api/v1/auth/me`);
  expect(revoked.status()).toBe(401);
});

test("admin updates an order status, shipment and audit history", async ({ page }) => {
  test.setTimeout(60_000);
  await loginAdmin(page);
  await page.goto(`/admin/orders/${ids.orderAId}`);
  await expect(page.getByRole("heading", { name: "EB-ORDER-PW-FIXTURE-0001" })).toBeVisible();

  await page.getByRole("button", { name: "Update status" }).click();
  await page.getByLabel("New status").selectOption({ label: "Delivered" });
  await page.getByLabel("Note to customer").fill("Synthetic Playwright order status update");
  await page.getByRole("button", { name: "Update status" }).last().click();
  await expect(page.getByText("Order status updated.")).toBeVisible();

  await page.getByRole("button", { name: "Add shipment" }).click();
  await page.getByLabel("Carrier").fill("Synthetic Playwright Carrier");
  await page.getByLabel("Tracking number").fill("PW-NEW-TRACK-01");
  await page.getByRole("textbox", { name: "From" }).fill("Port Klang");
  await page.getByRole("textbox", { name: "To" }).fill("Synthetic Test Port");
  await page.getByRole("button", { name: "Add shipment" }).last().click();
  await expect(page.getByText("PW-NEW-TRACK-01")).toBeVisible();

  await page.getByRole("button", { name: "Add tracking update" }).last().click();
  await page.getByRole("textbox", { name: "Update *" }).fill("Synthetic shipment accepted at origin");
  await page.getByLabel("Location").fill("Port Klang");
  await page.getByRole("button", { name: "Add update" }).click();
  await expect(page.getByText("Synthetic shipment accepted at origin")).toBeVisible();

  await page.goto("/admin/audit");
  await expect(page.getByRole("heading", { name: "Admin Audit Ledger" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "ORDER_STATUS_UPDATED", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Log out of console" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("admin creates a customer and the customer accepts a single-use invitation", async ({ page }) => {
  test.setTimeout(60_000);
  await loginAdmin(page);
  await page.goto("/admin/customers");
  await page.getByRole("button", { name: "New customer" }).click();
  await page.getByLabel("Full name").fill("Synthetic Invited Customer");
  await page.getByLabel("Sign-in email").fill(process.env.PW_NEW_CUSTOMER_EMAIL!);
  await page.getByLabel("Company").fill("Synthetic Invitation Company");
  await page.getByLabel("Country").fill("Malaysia");
  await page.getByRole("button", { name: "Create account" }).click();

  const invitation = page.getByRole("textbox", { name: "invitation link" });
  await expect(invitation).toBeVisible();
  const inviteUrl = await invitation.inputValue();
  expect(inviteUrl).toContain("/reset-password#token=");
  await page.goto(inviteUrl);
  await page.getByLabel("New password", { exact: true }).fill(process.env.PW_TEST_PASSWORD!);
  await page.getByLabel("Confirm password", { exact: true }).fill(process.env.PW_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText(/password has been saved/i)).toBeVisible();
});

test("admin order management and audit screens are protected until sign-in", async ({ page }) => {
  await page.goto("/admin/orders");
  await expect(page).toHaveURL(/\/login/);
  await loginAdmin(page);
  await page.goto("/admin/orders");
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(page.getByText("EB-ORDER-PW-FIXTURE-0001")).toBeVisible();
});

test("guest contact form submission persists and appears in Admin Commercial Enquiries Repository", async ({ page }) => {
  test.setTimeout(60_000);
  const uniqueEmail = `guest-contact-${Date.now()}@example.com`;
  const company = `Contact Verification Corp ${Date.now()}`;
  const comments = "Guest contact persistence verification message for Admin Enquiries Repository.";

  await page.goto("/contact");
  await page.locator('input[name="firstName"]').fill("Liyana");
  await page.locator('input[name="lastName"]').fill("Haris");
  await page.locator('input[name="email"]').fill(uniqueEmail);
  await page.locator('input[name="company"]').fill(company);
  await page.locator('input[name="country"]').fill("Malaysia");
  await page.locator('textarea[name="comments"]').fill(comments);

  const submitted = page.waitForResponse((response) =>
    response.url().includes("/api/v1/public/contact") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /Send Message/ }).click();
  const response = await submitted;
  expect(response.status()).toBe(201);
  const ref = (await response.json()).data.reference_number as string;
  expect(ref).toMatch(/^EB-CON-\d{8}-[0-9A-F]{12}$/);

  const confirmation = page.getByRole("region", { name: "Contact submission confirmation" });
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText(ref);

  await loginAdmin(page);
  await page.goto("/admin/enquiries");
  await expect(page.getByRole("heading", { name: "Commercial Enquiries Repository" })).toBeVisible();

  await page.getByLabel("Search enquiries").fill(ref);
  const matchingRow = page.getByRole("row", { name: new RegExp(ref) });
  await expect(matchingRow).toBeVisible();
  await expect(matchingRow).toContainText(company);
  await expect(matchingRow).toContainText("General Contact");

  await Promise.all([
    page.waitForURL(/\/admin\/enquiries\/[^/]+$/),
    matchingRow.getByRole("link").click(),
  ]);
  await expect(page.getByText("Liyana Haris").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(uniqueEmail).first()).toBeVisible();
  await expect(page.getByText(comments).first()).toBeVisible();
});

test("admin archives and restores an investor with financial history, blocks unsafe permanent deletion, and deletes an empty investor", async ({ browser }) => {
  test.setTimeout(90_000);
  const adminContext = await browser.newContext();
  const page = await adminContext.newPage();
  await loginAdmin(page);

  // 1. Open seeded Investor A (has EB-INV-PW-0001 investment and private document)
  await page.goto(`/admin/investors/${ids.investorAId}`);
  await expect(page.getByRole("heading", { name: "Synthetic Investor A" })).toBeVisible();

  // 2. Attempt permanent deletion -> blocked with 409 Conflict to protect financial/document records
  await page.getByRole("button", { name: "Archive / Delete" }).click();
  const dialog = page.getByRole("dialog", { name: /Archive or delete Synthetic Investor A/i });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/Type "Synthetic Investor A" to confirm/).fill("Synthetic Investor A");
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(dialog.getByText(/Cannot permanently delete account with existing/i)).toBeVisible();

  // 3. Archive Investor A -> succeeds, preserves investments, hides from active list, blocks login
  await dialog.getByRole("button", { name: "Archive investor" }).click();
  await expect(page.getByText("Investor archived. Historical records preserved.")).toBeVisible();
  await expect(page.getByText("ARCHIVED", { exact: true })).toBeVisible();

  // Historical investment remains intact
  await expect(page.getByText("EB-INV-PW-0001")).toBeVisible();
  const invRes = await page.request.get(`${process.env.PW_BASE_URL}/api/v1/admin/investments?investor_id=${ids.investorAId}`);
  expect(invRes.status()).toBe(200);
  expect((await invRes.json()).data.length).toBeGreaterThan(0);

  // Archived investor cannot receive a password reset link
  await expect(page.getByRole("button", { name: /Send password reset link|Resend invitation/ })).toBeDisabled();

  // Hidden from default active investor list, visible with "Show archived"
  await page.goto("/admin/investors");
  await expect(page.getByRole("link", { name: "Synthetic Investor A" })).toHaveCount(0);
  await page.getByLabel("Show archived").check();
  await expect(page.getByRole("link", { name: "Synthetic Investor A" })).toBeVisible();

  // Archived investor cannot log in
  const investorContext = await browser.newContext();
  const investorPage = await investorContext.newPage();
  await investorPage.goto("/investors/login");
  const invForm = investorPage.getByRole("form", { name: "Investor sign in" });
  await invForm.getByLabel("Email").fill(investorEmail);
  await invForm.locator('input[autocomplete="current-password"]').fill(testPassword);
  await invForm.getByRole("button", { name: "Sign in" }).click();
  await expect(investorPage.getByRole("alert")).toBeVisible();
  await investorContext.close();

  // 4. Restore Investor A so seeded investor remains active for subsequent tests
  await page.goto(`/admin/investors/${ids.investorAId}`);
  await page.getByRole("button", { name: "Restore investor" }).click();
  const restoreDialog = page.getByRole("dialog", { name: /Restore Synthetic Investor A/i });
  await restoreDialog.getByRole("button", { name: "Restore investor" }).click();
  await expect(page.getByText("Investor account restored.")).toBeVisible();

  // 5. Create a brand-new investor with zero financial history and permanently delete them
  const tempEmail = `temp-investor-${Date.now()}@example.com`;
  await page.goto("/admin/investors");
  await page.getByRole("button", { name: "New investor" }).click();
  const createDialog = page.getByRole("dialog", { name: "New investor account" });
  await createDialog.getByLabel("Full name").fill("Temporary Empty Investor");
  await createDialog.getByLabel("Sign-in email").fill(tempEmail);
  await createDialog.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("dialog", { name: "Invitation link" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();

  await page.getByRole("link", { name: "Temporary Empty Investor" }).click();
  await expect(page.getByRole("heading", { name: "Temporary Empty Investor" })).toBeVisible();
  await page.getByRole("button", { name: "Archive / Delete" }).click();
  const deleteDialog = page.getByRole("dialog", { name: /Archive or delete Temporary Empty Investor/i });
  await deleteDialog.getByLabel(/Type "Temporary Empty Investor" to confirm/).fill("Temporary Empty Investor");
  await deleteDialog.getByRole("button", { name: "Delete permanently" }).click();
  await page.waitForURL(/\/admin\/investors$/);
  await expect(page.getByRole("link", { name: "Temporary Empty Investor" })).toHaveCount(0);

  // Confirm archive, restore, and delete operations were audit-logged
  const auditRes = await page.request.get(`${process.env.PW_BASE_URL}/api/v1/admin/audit-logs?entity_table=portal_users&limit=20`);
  expect(auditRes.status()).toBe(200);
  const actions = ((await auditRes.json()).data.items as Array<{ action: string }>).map((i) => i.action);
  expect(actions).toContain("INVESTOR_ACCOUNT_ARCHIVED");
  expect(actions).toContain("INVESTOR_ACCOUNT_RESTORED");
  expect(actions).toContain("INVESTOR_ACCOUNT_DELETED");

  await adminContext.close();
});
