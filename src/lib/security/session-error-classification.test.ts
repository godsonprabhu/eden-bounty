import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classifySessionFailure } from "./session-error-classification.ts";

describe("classifySessionFailure", () => {
  it("classifies an explicit expired JWT", () => {
    assert.deepEqual(classifySessionFailure({ message: "JWT expired" }), {
      eventType: "SESSION_EXPIRED",
      reason: "provider_reported_expiry",
    });
  });

  it("classifies a provider refresh-token rejection", () => {
    assert.deepEqual(classifySessionFailure({ code: "invalid_refresh_token" }), {
      eventType: "SESSION_REFRESH_FAILED",
      reason: "provider_reported_refresh_failure",
    });
  });

  it("classifies refresh token already used", () => {
    assert.equal(
      classifySessionFailure({ message: "Refresh token already used" })?.eventType,
      "SESSION_REFRESH_FAILED",
    );
  });

  it("does not classify generic unauthorized errors", () => {
    assert.equal(classifySessionFailure({ code: "unauthorized", message: "Invalid credentials" }), null);
  });

  it("does not classify revoked or missing user errors as refresh failures without provider evidence", () => {
    assert.equal(classifySessionFailure({ code: "user_not_found", message: "User not found" }), null);
  });

  it("does not classify null errors", () => {
    assert.equal(classifySessionFailure(null), null);
  });
});
