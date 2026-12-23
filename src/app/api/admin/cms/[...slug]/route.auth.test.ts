import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkAuthorization } from "./route.ts";
import { verifyCsrfToken } from "@/lib/csrf.ts";
import type { CmsResourceConfig } from "./resources.ts";

function makeErrorResponse(status: number, detail: string) {
  return new Response(detail, { status });
}

// ----------------------------------------------------------------------
// checkAuthorization tests
// ----------------------------------------------------------------------

describe("checkAuthorization", () => {
  const normalResource = { requireSuperAdmin: false } as unknown as CmsResourceConfig;

  const superAdminResource = { requireSuperAdmin: true } as unknown as CmsResourceConfig;

  it("returns null for ADMIN accessing normal resource", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const auth: any = {
      error: null,
      user: { id: "user-1", app_metadata: { role: "ADMIN" } },
      adminRecord: { id: "user-1", email: "a@b.com", first_name: "A", last_name: "B", is_active: true },
    };
    const result = checkAuthorization(auth, normalResource);
    assert.strictEqual(result, null);
  });

  it("returns null for SUPER_ADMIN accessing normal resource", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const auth: any = {
      error: null,
      user: { id: "user-1", app_metadata: { role: "SUPER_ADMIN" } },
      adminRecord: { id: "user-1", email: "a@b.com", first_name: "A", last_name: "B", is_active: true },
    };
    const result = checkAuthorization(auth, normalResource);
    assert.strictEqual(result, null);
  });

  it("returns null for SUPER_ADMIN accessing SUPER_ADMIN resource", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const auth: any = {
      error: null,
      user: { id: "user-1", app_metadata: { role: "SUPER_ADMIN" } },
      adminRecord: { id: "user-1", email: "a@b.com", first_name: "A", last_name: "B", is_active: true },
    };
    const result = checkAuthorization(auth, superAdminResource);
    assert.strictEqual(result, null);
  });

  it("returns 403 for ADMIN accessing SUPER_ADMIN resource", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const auth: any = {
      error: null,
      user: { id: "user-1", app_metadata: { role: "ADMIN" } },
      adminRecord: { id: "user-1", email: "a@b.com", first_name: "A", last_name: "B", is_active: true },
    };
    const result = checkAuthorization(auth, superAdminResource);
    assert.ok(result);
    assert.strictEqual(result.status, 403);
    const body = result.body;
    assert.ok(body);
  });

  it("returns 401 for unauthenticated (error present)", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const auth: any = {
      error: makeErrorResponse(401, "Authentication required."),
      user: null,
      adminRecord: null,
    };
    const result = checkAuthorization(auth, normalResource);
    assert.strictEqual(result, auth.error);
  });

  it("returns null for CUSTOMER accessing normal resource (role check done in requireAdminUser)", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const auth: any = {
      error: null,
      user: { id: "user-1", app_metadata: { role: "CUSTOMER" } },
      adminRecord: { id: "user-1", email: "a@b.com", first_name: "A", last_name: "B", is_active: true },
    };
    const result = checkAuthorization(auth, normalResource);
    assert.strictEqual(result, null);
  });

  it("returns null for ADMIN with null adminRecord accessing normal resource (adminRecord check done in requireAdminUser)", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const auth: any = {
      error: null,
      user: { id: "user-1", app_metadata: { role: "ADMIN" } },
      adminRecord: null,
    };
    const result = checkAuthorization(auth, normalResource);
    assert.strictEqual(result, null);
  });
});

// ----------------------------------------------------------------------
// verifyCsrfToken tests
// ----------------------------------------------------------------------

function makeRequest(headers: Record<string, string>): Request {
  return new Request("http://localhost/api/admin/cms/investor-content", {
    method: "POST",
    headers,
  });
}

describe("verifyCsrfToken", () => {
  it("returns null when cookie and header tokens match", () => {
    const req = makeRequest({
      "x-csrf-token": "test-token",
      cookie: "eb_csrf_token=test-token",
    });
    const result = verifyCsrfToken(req);
    assert.strictEqual(result, null);
  });

  it("returns 403 when cookie token is missing", () => {
    const req = makeRequest({
      "x-csrf-token": "test-token",
    });
    const result = verifyCsrfToken(req);
    assert.ok(result);
    assert.strictEqual(result.status, 403);
  });

  it("returns 403 when header token is missing", () => {
    const req = makeRequest({
      cookie: "eb_csrf_token=test-token",
    });
    const result = verifyCsrfToken(req);
    assert.ok(result);
    assert.strictEqual(result.status, 403);
  });

  it("returns 403 when tokens don't match", () => {
    const req = makeRequest({
      "x-csrf-token": "header-token",
      cookie: "eb_csrf_token=cookie-token",
    });
    const result = verifyCsrfToken(req);
    assert.ok(result);
    assert.strictEqual(result.status, 403);
  });

  it("returns 403 when both tokens are missing", () => {
    const req = makeRequest({});
    const result = verifyCsrfToken(req);
    assert.ok(result);
    assert.strictEqual(result.status, 403);
  });

  it("returns 403 when origin doesn't match expected", () => {
    const req = new Request("http://localhost/api/admin/cms/investor-content", {
      method: "POST",
      headers: {
        "x-csrf-token": "test-token",
        cookie: "eb_csrf_token=test-token",
        origin: "https://evil.example.com",
      },
    });
    const result = verifyCsrfToken(req);
    assert.ok(result);
    assert.strictEqual(result.status, 403);
  });

  it("returns null when origin matches expected", () => {
    const req = new Request("http://localhost/api/admin/cms/investor-content", {
      method: "POST",
      headers: {
        "x-csrf-token": "test-token",
        cookie: "eb_csrf_token=test-token",
        origin: "http://localhost",
      },
    });
    const result = verifyCsrfToken(req);
    assert.strictEqual(result, null);
  });

  it("returns null when no origin header (non-browser client)", () => {
    const req = makeRequest({
      "x-csrf-token": "test-token",
      cookie: "eb_csrf_token=test-token",
    });
    const result = verifyCsrfToken(req);
    assert.strictEqual(result, null);
  });
});
