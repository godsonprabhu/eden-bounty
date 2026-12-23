import { describe, it } from "node:test";
import assert from "node:assert/strict";

// ----------------------------------------------------------------------
// CSRF utility tests
// ----------------------------------------------------------------------

import {
  generateCsrfToken,
  getCsrfTokenFromCookie,
} from "@/lib/csrf.ts";
import {
  resolveResource,
  CMS_RESOURCES,
  CMS_RESOURCES_BY_SLUG,
  stripServerControlledFields,
  SERVER_CONTROLLED_FIELDS,
  type CmsResourceConfig,
} from "./resources.ts";

// ----------------------------------------------------------------------
// generateCsrfToken
// ----------------------------------------------------------------------

describe("generateCsrfToken", () => {
  it("returns a non-empty string", () => {
    const token = generateCsrfToken();
    assert.ok(typeof token === "string");
    assert.ok(token.length > 0);
  });

  it("returns unique tokens on each call", () => {
    const t1 = generateCsrfToken();
    const t2 = generateCsrfToken();
    assert.notStrictEqual(t1, t2);
  });
});

// ----------------------------------------------------------------------
// getCsrfTokenFromCookie
// ----------------------------------------------------------------------

describe("getCsrfTokenFromCookie", () => {
  it("extracts CSRF token from cookie header", () => {
    const cookie = "eb_csrf_token=abc-123; other=value";
    assert.strictEqual(getCsrfTokenFromCookie(cookie), "abc-123");
  });

  it("returns null when cookie header is null", () => {
    assert.strictEqual(getCsrfTokenFromCookie(null), null);
  });

  it("returns null when CSRF cookie is not present", () => {
    assert.strictEqual(getCsrfTokenFromCookie("other=value; session=xyz"), null);
  });

  it("returns null when cookie header is empty", () => {
    assert.strictEqual(getCsrfTokenFromCookie(""), null);
  });
});

// ----------------------------------------------------------------------
// stripServerControlledFields
// ----------------------------------------------------------------------

describe("stripServerControlledFields", () => {
  it("removes id from body", () => {
    const result = stripServerControlledFields({ id: "abc-123", title: "Hello" });
    assert.strictEqual(result.id, undefined);
    assert.strictEqual(result.title, "Hello");
  });

  it("removes investor_id from body", () => {
    const result = stripServerControlledFields({
      investor_id: "attacker-id",
      subject: "Hello",
    });
    assert.strictEqual(result.investor_id, undefined);
    assert.strictEqual(result.subject, "Hello");
  });

  it("removes role from body", () => {
    const result = stripServerControlledFields({ role: "SUPER_ADMIN", name: "Test" });
    assert.strictEqual(result.role, undefined);
    assert.strictEqual(result.name, "Test");
  });

  it("removes is_active from body", () => {
    const result = stripServerControlledFields({ is_active: false, name: "Test" });
    assert.strictEqual(result.is_active, undefined);
    assert.strictEqual(result.name, "Test");
  });

  it("removes created_at and updated_at from body", () => {
    const result = stripServerControlledFields({
      created_at: "2026-01-01",
      updated_at: "2026-01-02",
      title: "Test",
    });
    assert.strictEqual(result.created_at, undefined);
    assert.strictEqual(result.updated_at, undefined);
    assert.strictEqual(result.title, "Test");
  });

  it("removes email from body", () => {
    const result = stripServerControlledFields({ email: "attacker@evil.com", title: "Test" });
    assert.strictEqual(result.email, undefined);
    assert.strictEqual(result.title, "Test");
  });

  it("returns empty object for non-object input", () => {
    assert.deepStrictEqual(stripServerControlledFields(null), {});
    assert.deepStrictEqual(stripServerControlledFields("string"), {});
    assert.deepStrictEqual(stripServerControlledFields([1, 2, 3]), {});
  });

  it("SERVER_CONTROLLED_FIELDS includes critical fields", () => {
    assert.ok(SERVER_CONTROLLED_FIELDS.has("id"));
    assert.ok(SERVER_CONTROLLED_FIELDS.has("investor_id"));
    assert.ok(SERVER_CONTROLLED_FIELDS.has("role"));
    assert.ok(SERVER_CONTROLLED_FIELDS.has("is_active"));
    assert.ok(SERVER_CONTROLLED_FIELDS.has("email"));
    assert.ok(SERVER_CONTROLLED_FIELDS.has("created_at"));
    assert.ok(SERVER_CONTROLLED_FIELDS.has("updated_at"));
  });
});

// ----------------------------------------------------------------------
// resolveResource — invalid combinations
// ----------------------------------------------------------------------

describe("resolveResource — invalid combinations", () => {
  it("returns null for unknown slug", () => {
    assert.strictEqual(resolveResource(["unknown-table"]), null);
    assert.strictEqual(resolveResource([]), null);
  });

  it("returns null for portal_users (removed from map)", () => {
    assert.strictEqual(resolveResource(["portal_users"]), null);
    assert.strictEqual(resolveResource(["portal_users", "abc-123"]), null);
  });

  it("returns null for investors without sub-resource", () => {
    assert.strictEqual(resolveResource(["investors"]), null);
    assert.strictEqual(resolveResource(["investors", "inv-1"]), null);
  });

  it("returns null for company without sub-resource", () => {
    assert.strictEqual(resolveResource(["company"]), null);
    assert.strictEqual(resolveResource(["company", "unknown"]), null);
  });
});

// ----------------------------------------------------------------------
// Resource configuration — protected fields
// ----------------------------------------------------------------------

describe("resource — protected field enforcement", () => {
  it("investor_content update schema rejects id field", () => {
    const schema = CMS_RESOURCES.investor_content.updateSchema;
    const result = schema.safeParse({ id: "attacker-id", title: "Update" });
    assert.strictEqual(result.success, false);
  });

  it("investor_dividends update schema rejects investor_id field", () => {
    const schema = CMS_RESOURCES.investor_dividends.updateSchema;
    const result = schema.safeParse({ investor_id: "attacker-id", status: "Paid" });
    assert.strictEqual(result.success, false);
  });

  it("directors update schema rejects role field", () => {
    const schema = CMS_RESOURCES.directors.updateSchema;
    const result = schema.safeParse({ full_name: "Test", role: "SUPER_ADMIN" });
    assert.strictEqual(result.success, false);
  });

  it("company_settings update schema rejects is_active field", () => {
    const schema = CMS_RESOURCES.company_settings.updateSchema;
    const result = schema.safeParse({ legal_name: "Test", is_active: false });
    assert.strictEqual(result.success, false);
  });

  it("investor_comments insert schema rejects investor_id field", () => {
    const schema = CMS_RESOURCES.investor_comments.insertSchema;
    const result = schema.safeParse({ subject: "Hi", comment: "Hello", investor_id: "attacker" });
    assert.strictEqual(result.success, false);
  });

  it("investor_kit_documents insert schema rejects investor_id field", () => {
    const schema = CMS_RESOURCES.investor_kit_documents.insertSchema;
    const result = schema.safeParse({
      title: "Doc",
      category: "Financial",
      investor_id: "attacker",
    });
    assert.strictEqual(result.success, false);
  });
});

// ----------------------------------------------------------------------
// Resource — deletability
// ----------------------------------------------------------------------

describe("resource — deletability", () => {
  it("company_settings is NOT deletable", () => {
    assert.strictEqual(CMS_RESOURCES.company_settings.deletable, false);
  });

  it("investor_content is deletable", () => {
    assert.strictEqual(CMS_RESOURCES.investor_content.deletable, true);
  });

  it("services is deletable", () => {
    assert.strictEqual(CMS_RESOURCES.services.deletable, true);
  });

  it("directors is deletable", () => {
    assert.strictEqual(CMS_RESOURCES.directors.deletable, true);
  });

  it("investor_comments is deletable", () => {
    assert.strictEqual(CMS_RESOURCES.investor_comments.deletable, true);
  });

  it("investor_kit_documents is deletable", () => {
    assert.strictEqual(CMS_RESOURCES.investor_kit_documents.deletable, true);
  });

  it("investor_dividends is deletable", () => {
    assert.strictEqual(CMS_RESOURCES.investor_dividends.deletable, true);
  });
});

// ----------------------------------------------------------------------
// Resource — SUPER_ADMIN requirements
// ----------------------------------------------------------------------

describe("resource — SUPER_ADMIN requirements", () => {
  it("company_settings requires SUPER_ADMIN", () => {
    assert.strictEqual(CMS_RESOURCES.company_settings.requireSuperAdmin, true);
  });

  it("directors requires SUPER_ADMIN", () => {
    assert.strictEqual(CMS_RESOURCES.directors.requireSuperAdmin, true);
  });

  it("investor_dividends requires SUPER_ADMIN", () => {
    assert.strictEqual(CMS_RESOURCES.investor_dividends.requireSuperAdmin, true);
  });

  it("investor_content does NOT require SUPER_ADMIN", () => {
    assert.strictEqual(CMS_RESOURCES.investor_content.requireSuperAdmin, false);
  });

  it("services does NOT require SUPER_ADMIN", () => {
    assert.strictEqual(CMS_RESOURCES.services.requireSuperAdmin, false);
  });

  it("investor_comments does NOT require SUPER_ADMIN", () => {
    assert.strictEqual(CMS_RESOURCES.investor_comments.requireSuperAdmin, false);
  });

  it("investor_kit_documents does NOT require SUPER_ADMIN", () => {
    assert.strictEqual(CMS_RESOURCES.investor_kit_documents.requireSuperAdmin, false);
  });
});

// ----------------------------------------------------------------------
// Resource — investor-scoped
// ----------------------------------------------------------------------

describe("resource — investor-scoped", () => {
  it("investor_comments is investor-scoped", () => {
    assert.strictEqual(CMS_RESOURCES.investor_comments.investorScoped, true);
  });

  it("investor_kit_documents is investor-scoped", () => {
    assert.strictEqual(CMS_RESOURCES.investor_kit_documents.investorScoped, true);
  });

  it("investor_dividends is investor-scoped", () => {
    assert.strictEqual(CMS_RESOURCES.investor_dividends.investorScoped, true);
  });

  it("investor_content is NOT investor-scoped", () => {
    assert.strictEqual(CMS_RESOURCES.investor_content.investorScoped, false);
  });

  it("company_settings is NOT investor-scoped", () => {
    assert.strictEqual(CMS_RESOURCES.company_settings.investorScoped, false);
  });
});

// ----------------------------------------------------------------------
// CMS_RESOURCES_BY_SLUG — portal_users not mappable
// ----------------------------------------------------------------------

describe("CMS_RESOURCES_BY_SLUG", () => {
  it("does not map any slug to portal_users", () => {
    const values = Object.values(CMS_RESOURCES_BY_SLUG);
    assert.ok(!values.includes("portal_users"));
  });
});

// ----------------------------------------------------------------------
// Zod schema — unknown fields rejected
// ----------------------------------------------------------------------

describe("Zod schema — unknown fields rejected", () => {
  it("investor_content insert rejects unknown fields", () => {
    const schema = CMS_RESOURCES.investor_content.insertSchema;
    const result = schema.safeParse({
      section: "News",
      title: "Update",
      unknown_field: "should be rejected",
    });
    assert.strictEqual(result.success, false);
  });

  it("investor_content update rejects unknown fields", () => {
    const schema = CMS_RESOURCES.investor_content.updateSchema;
    const result = schema.safeParse({ title: "Update", malicious_field: "x" });
    assert.strictEqual(result.success, false);
  });

  it("company_settings insert rejects unknown fields", () => {
    const schema = CMS_RESOURCES.company_settings.insertSchema;
    const result = schema.safeParse({
      legal_name: "Test",
      registration_number: "123",
      backdoor_field: "x",
    });
    assert.strictEqual(result.success, false);
  });

  it("investor_dividends insert rejects missing required fields", () => {
    const schema = CMS_RESOURCES.investor_dividends.insertSchema;
    const result = schema.safeParse({ currency: "MYR" });
    assert.strictEqual(result.success, false);
  });

  it("investor_comments insert validates status enum", () => {
    const schema = CMS_RESOURCES.investor_comments.insertSchema;
    const valid = schema.safeParse({ subject: "Hi", comment: "Hello" });
    assert.strictEqual(valid.success, true);

    const invalid = schema.safeParse({
      subject: "Hi",
      comment: "Hello",
      status: "INVALID_STATUS",
    });
    assert.strictEqual(invalid.success, false);
  });
});

// ----------------------------------------------------------------------
// GET column selection — no select("*")
// ----------------------------------------------------------------------

describe("GET column selection — no select(*)", () => {
  it("investor_content uses explicit columns", () => {
    const r = CMS_RESOURCES.investor_content as CmsResourceConfig;
    assert.ok(Array.isArray(r.getColumns));
    assert.ok(r.getColumns.length > 0);
    assert.ok(!r.getColumns.includes("*"));
  });

  it("company_settings uses explicit columns", () => {
    const r = CMS_RESOURCES.company_settings as CmsResourceConfig;
    assert.ok(!r.getColumns.includes("*"));
  });

  it("investor_dividends uses explicit columns", () => {
    const r = CMS_RESOURCES.investor_dividends as CmsResourceConfig;
    assert.ok(!r.getColumns.includes("*"));
  });
});
