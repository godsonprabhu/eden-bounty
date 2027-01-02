import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  resolveResource,
  getResource,
  CMS_RESOURCES,
  CMS_RESOURCES_BY_SLUG,
  stripServerControlledFields,
  SERVER_CONTROLLED_FIELDS,
  type CmsResourceConfig,
} from "./resources.ts";

// ----------------------------------------------------------------------
// resolveResource — URL parsing
// ----------------------------------------------------------------------

describe("resolveResource", () => {
  it("maps investor-content slug to investor_content table", () => {
    const r = resolveResource(["investor-content"]);
    assert.ok(r);
    assert.strictEqual(r!.table, "investor_content");
    assert.strictEqual(r!.id, undefined);
  });

  it("maps investor-content with id", () => {
    const r = resolveResource(["investor-content", "abc-123"]);
    assert.ok(r);
    assert.strictEqual(r!.table, "investor_content");
    assert.strictEqual(r!.id, "abc-123");
  });

  it("maps investor-content with publish action", () => {
    const r = resolveResource(["investor-content", "abc-123", "publish"]);
    assert.ok(r);
    assert.strictEqual(r!.table, "investor_content");
    assert.strictEqual(r!.id, "abc-123");
    assert.strictEqual(r!.action, "publish");
  });

  it("maps services slug", () => {
    const r = resolveResource(["services"]);
    assert.ok(r);
    assert.strictEqual(r!.table, "services");
  });

  it("maps company/profile slug", () => {
    const r = resolveResource(["company", "profile"]);
    assert.ok(r);
    assert.strictEqual(r!.table, "company_settings");
  });

  it("maps company/directors with id", () => {
    const r = resolveResource(["company", "directors", "abc-123"]);
    assert.ok(r);
    assert.strictEqual(r!.table, "directors");
    assert.strictEqual(r!.id, "abc-123");
  });

  it("maps investor-scoped kit-documents", () => {
    const r = resolveResource(["investors", "inv-1", "kit-documents"]);
    assert.ok(r);
    assert.strictEqual(r!.table, "investor_kit_documents");
    assert.strictEqual(r!.investorId, "inv-1");
  });

  it("maps investor-scoped dividends with id", () => {
    const r = resolveResource(["investors", "inv-1", "dividends", "div-1"]);
    assert.ok(r);
    assert.strictEqual(r!.table, "investor_dividends");
    assert.strictEqual(r!.investorId, "inv-1");
    assert.strictEqual(r!.id, "div-1");
  });

  it("maps kit-documents without investor scope", () => {
    const r = resolveResource(["kit-documents", "doc-1"]);
    assert.ok(r);
    assert.strictEqual(r!.table, "investor_kit_documents");
    assert.strictEqual(r!.id, "doc-1");
    assert.strictEqual(r!.investorId, undefined);
  });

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
});

// ----------------------------------------------------------------------
// getResource — resource config lookup
// ----------------------------------------------------------------------

describe("getResource", () => {
  it("returns config for investor_content", () => {
    const r = getResource("investor_content");
    assert.ok(r);
    assert.strictEqual(r.table, "investor_content");
  });

  it("returns config for company_settings", () => {
    const r = getResource("company_settings");
    assert.ok(r);
    assert.strictEqual(r.table, "company_settings");
    assert.strictEqual(r.requireSuperAdmin, true);
  });

  it("returns config for directors", () => {
    const r = getResource("directors");
    assert.ok(r);
    assert.strictEqual(r.table, "directors");
    assert.strictEqual(r.requireSuperAdmin, true);
  });

  it("returns config for investor_dividends", () => {
    const r = getResource("investor_dividends");
    assert.ok(r);
    assert.strictEqual(r.table, "investor_dividends");
    assert.strictEqual(r.requireSuperAdmin, true);
  });

  it("returns null for portal_users (removed)", () => {
    assert.strictEqual(getResource("portal_users"), null);
  });

  it("returns null for unknown table", () => {
    assert.strictEqual(getResource("unknown_table"), null);
  });
});

// ----------------------------------------------------------------------
// CMS_RESOURCES — portal_users not present
// ----------------------------------------------------------------------

describe("CMS_RESOURCES", () => {
  it("does not include portal_users", () => {
    assert.ok(!("portal_users" in CMS_RESOURCES));
  });

  it("includes investor_content", () => {
    assert.ok("investor_content" in CMS_RESOURCES);
  });

  it("includes services", () => {
    assert.ok("services" in CMS_RESOURCES);
  });

  it("includes company_settings", () => {
    assert.ok("company_settings" in CMS_RESOURCES);
  });

  it("includes directors", () => {
    assert.ok("directors" in CMS_RESOURCES);
  });

  it("includes investor_comments", () => {
    assert.ok("investor_comments" in CMS_RESOURCES);
  });

  it("includes investor_kit_documents", () => {
    assert.ok("investor_kit_documents" in CMS_RESOURCES);
  });

  it("includes investor_dividends", () => {
    assert.ok("investor_dividends" in CMS_RESOURCES);
  });
});

// ----------------------------------------------------------------------
// Resource authorization rules
// ----------------------------------------------------------------------

describe("resource authorization", () => {
  it("investor_content does not require SUPER_ADMIN", () => {
    const r = CMS_RESOURCES.investor_content as CmsResourceConfig;
    assert.strictEqual(r.requireSuperAdmin, false);
  });

  it("services does not require SUPER_ADMIN", () => {
    const r = CMS_RESOURCES.services as CmsResourceConfig;
    assert.strictEqual(r.requireSuperAdmin, false);
  });

  it("company_settings requires SUPER_ADMIN", () => {
    const r = CMS_RESOURCES.company_settings as CmsResourceConfig;
    assert.strictEqual(r.requireSuperAdmin, true);
  });

  it("directors requires SUPER_ADMIN", () => {
    const r = CMS_RESOURCES.directors as CmsResourceConfig;
    assert.strictEqual(r.requireSuperAdmin, true);
  });

  it("investor_dividends requires SUPER_ADMIN", () => {
    const r = CMS_RESOURCES.investor_dividends as CmsResourceConfig;
    assert.strictEqual(r.requireSuperAdmin, true);
  });

  it("investor_comments does not require SUPER_ADMIN", () => {
    const r = CMS_RESOURCES.investor_comments as CmsResourceConfig;
    assert.strictEqual(r.requireSuperAdmin, false);
  });

  it("investor_kit_documents does not require SUPER_ADMIN", () => {
    const r = CMS_RESOURCES.investor_kit_documents as CmsResourceConfig;
    assert.strictEqual(r.requireSuperAdmin, false);
  });
});

// ----------------------------------------------------------------------
// Deletable resources
// ----------------------------------------------------------------------

describe("resource deletability", () => {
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

  it("company_settings is NOT deletable", () => {
    assert.strictEqual(CMS_RESOURCES.company_settings.deletable, false);
  });
});

// ----------------------------------------------------------------------
// Investor-scoped resources
// ----------------------------------------------------------------------

describe("investor-scoped resources", () => {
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
// GET column selection (no select("*"))
// ----------------------------------------------------------------------

describe("GET column selection", () => {
  it("investor_content uses explicit columns, not *", () => {
    const r = CMS_RESOURCES.investor_content as CmsResourceConfig;
    assert.ok(Array.isArray(r.getColumns));
    assert.ok(r.getColumns.length > 0);
    assert.ok(!r.getColumns.includes("*"));
    assert.ok(r.getColumns.includes("id"));
    assert.ok(r.getColumns.includes("title"));
    assert.ok(r.getColumns.includes("is_published"));
  });

  it("company_settings uses explicit columns", () => {
    const r = CMS_RESOURCES.company_settings as CmsResourceConfig;
    assert.ok(!r.getColumns.includes("*"));
    assert.ok(r.getColumns.includes("legal_name"));
    assert.ok(r.getColumns.includes("corporate_email"));
  });

  it("investor_dividends uses explicit columns", () => {
    const r = CMS_RESOURCES.investor_dividends as CmsResourceConfig;
    assert.ok(!r.getColumns.includes("*"));
    assert.ok(r.getColumns.includes("net_amount"));
    assert.ok(r.getColumns.includes("status"));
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
// Zod schema validation — unknown fields rejected
// ----------------------------------------------------------------------

describe("Zod schema validation", () => {
  it("investor_content insert rejects unknown fields", () => {
    const schema = CMS_RESOURCES.investor_content.insertSchema;
    const result = schema.safeParse({
      section: "News",
      title: "Update",
      unknown_field: "should be rejected",
    });
    assert.strictEqual(result.success, false);
  });

  it("investor_content insert accepts valid fields", () => {
    const schema = CMS_RESOURCES.investor_content.insertSchema;
    const result = schema.safeParse({
      section: "News",
      title: "Update",
      is_published: true,
    });
    assert.strictEqual(result.success, true);
  });

  it("investor_content update rejects unknown fields", () => {
    const schema = CMS_RESOURCES.investor_content.updateSchema;
    const result = schema.safeParse({
      title: "Update",
      malicious_field: "x",
    });
    assert.strictEqual(result.success, false);
  });

  it("company_settings insert requires SUPER_ADMIN-sensitive fields", () => {
    const schema = CMS_RESOURCES.company_settings.insertSchema;
    const result = schema.safeParse({
      legal_name: "Eden Bounty",
      registration_number: "123456",
    });
    assert.strictEqual(result.success, true);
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

  it("investor_dividends insert requires financial_year and period", () => {
    const schema = CMS_RESOURCES.investor_dividends.insertSchema;
    const result = schema.safeParse({
      financial_year: 2026,
      period: "Q1",
      currency: "MYR",
    });
    assert.strictEqual(result.success, true);
  });

  it("investor_dividends insert rejects missing required fields", () => {
    const schema = CMS_RESOURCES.investor_dividends.insertSchema;
    const result = schema.safeParse({
      currency: "MYR",
    });
    assert.strictEqual(result.success, false);
  });

  it("directors insert requires SUPER_ADMIN-sensitive fields", () => {
    const schema = CMS_RESOURCES.directors.insertSchema;
    const result = schema.safeParse({
      full_name: "John Doe",
      designation: "CEO",
      category: "Executive",
    });
    assert.strictEqual(result.success, true);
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

  it("investor_kit_documents insert requires title and category", () => {
    const schema = CMS_RESOURCES.investor_kit_documents.insertSchema;
    const result = schema.safeParse({
      title: "Kit Document",
      category: "Financial",
    });
    assert.strictEqual(result.success, true);
  });

  it("investor_kit_documents insert rejects missing required fields", () => {
    const schema = CMS_RESOURCES.investor_kit_documents.insertSchema;
    const result = schema.safeParse({
      category: "Financial",
    });
    assert.strictEqual(result.success, false);
  });
});

// ----------------------------------------------------------------------
// Server-controlled fields cannot be overwritten via update schemas
// ----------------------------------------------------------------------

describe("update schemas reject server-controlled fields", () => {
  it("investor_content update rejects id field", () => {
    const schema = CMS_RESOURCES.investor_content.updateSchema;
    const result = schema.safeParse({ id: "attacker-id", title: "Update" });
    assert.strictEqual(result.success, false);
  });

  it("investor_dividends update rejects investor_id field", () => {
    const schema = CMS_RESOURCES.investor_dividends.updateSchema;
    const result = schema.safeParse({ investor_id: "attacker-id", status: "Paid" });
    assert.strictEqual(result.success, false);
  });

  it("directors update rejects role field", () => {
    const schema = CMS_RESOURCES.directors.updateSchema;
    const result = schema.safeParse({ full_name: "Test", role: "SUPER_ADMIN" });
    assert.strictEqual(result.success, false);
  });

  it("company_settings update rejects is_active field", () => {
    const schema = CMS_RESOURCES.company_settings.updateSchema;
    const result = schema.safeParse({ legal_name: "Test", is_active: false });
    assert.strictEqual(result.success, false);
  });
});

// ----------------------------------------------------------------------
// CMS_RESOURCES_BY_SLUG — portal_users not mappable via slug
// ----------------------------------------------------------------------

describe("CMS_RESOURCES_BY_SLUG", () => {
  it("does not map any slug to portal_users", () => {
    const values = Object.values(CMS_RESOURCES_BY_SLUG);
    assert.ok(!values.includes("portal_users"));
  });

  it("maps investor-content to investor_content", () => {
    assert.strictEqual(CMS_RESOURCES_BY_SLUG["investor-content"], "investor_content");
  });

  it("maps company/profile to company_settings", () => {
    assert.strictEqual(CMS_RESOURCES_BY_SLUG["company/profile"], "company_settings");
  });

  it("maps kit-documents to investor_kit_documents", () => {
    assert.strictEqual(CMS_RESOURCES_BY_SLUG["kit-documents"], "investor_kit_documents");
  });

  it("maps dividends to investor_dividends", () => {
    assert.strictEqual(CMS_RESOURCES_BY_SLUG["dividends"], "investor_dividends");
  });
});

describe("Supabase investor document storage metadata", () => {
  it("allows storage_key for Investor Kit create and update", () => {
    const resource = CMS_RESOURCES.investor_kit_documents;
    assert.ok(resource.getColumns.includes("storage_key"));
    assert.strictEqual(resource.insertSchema.safeParse({
      title: "Investor Kit",
      category: "Financial",
      storage_key: "investor-kit/00000000-0000-4000-8000-000000000001/file.pdf",
    }).success, true);
    assert.strictEqual(resource.updateSchema.safeParse({
      storage_key: "investor-kit/00000000-0000-4000-8000-000000000001/file.pdf",
    }).success, true);
  });

  it("allows storage_key for investor dividend create and update", () => {
    const resource = CMS_RESOURCES.investor_dividends;
    assert.ok(resource.getColumns.includes("storage_key"));
    assert.strictEqual(resource.insertSchema.safeParse({
      financial_year: 2026,
      period: "Annual",
      currency: "MYR",
      storage_key: "investor-dividends/00000000-0000-4000-8000-000000000001/file.pdf",
    }).success, true);
    assert.strictEqual(resource.updateSchema.safeParse({ storage_key: null }).success, true);
  });

  it("allows storage_key for investor content attachments", () => {
    const resource = CMS_RESOURCES.investor_content;
    assert.ok(resource.getColumns.includes("storage_key"));
    assert.strictEqual(resource.updateSchema.safeParse({
      storage_key: "investor-content/00000000-0000-4000-8000-000000000001/file.pdf",
    }).success, true);
  });
});
