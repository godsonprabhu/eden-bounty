import test from "node:test";
import assert from "node:assert/strict";
import { detectSecurityIncidents } from "./detect-incidents.ts";

const emptyProvider = {
  status: "available" as const,
  windowHours: 24,
  sourceCounts: {},
  failedAuthRequests: 0,
  databaseErrors: 0,
  apiGateway5xx: 0,
  storageEvents: 0,
  generatedAt: new Date().toISOString(),
};

test("does not create incidents below thresholds", () => {
  const incidents = detectSecurityIncidents({ provider: emptyProvider, securityEvents: [] });
  assert.equal(incidents.length, 0);
});

test("creates provider incidents at defined thresholds", () => {
  const incidents = detectSecurityIncidents({
    provider: { ...emptyProvider, failedAuthRequests: 10, databaseErrors: 5, apiGateway5xx: 10 },
    securityEvents: [],
  });
  assert.deepEqual(incidents.map((item) => item.fingerprint), [
    "provider:auth-failure-burst:v1",
    "provider:database-error-burst:v1",
    "provider:gateway-5xx-burst:v1",
  ]);
});

test("does not infer provider incidents when telemetry is unavailable", () => {
  const incidents = detectSecurityIncidents({
    provider: { ...emptyProvider, status: "unavailable", failedAuthRequests: 99, databaseErrors: 99, apiGateway5xx: 99 },
    securityEvents: [],
  });
  assert.equal(incidents.length, 0);
});

test("detects repeated investor data failures", () => {
  const securityEvents = Array.from({ length: 5 }, () => ({ event_type: "INVESTOR_FINANCIAL_DATA_FAILED" }));
  const incidents = detectSecurityIncidents({ provider: emptyProvider, securityEvents });
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].severity, "MEDIUM");
});

test("escalates high-volume authentication failure bursts", () => {
  const securityEvents = Array.from({ length: 40 }, () => ({ event_type: "SIGN_IN_FAILED" }));
  const incidents = detectSecurityIncidents({ provider: emptyProvider, securityEvents });
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].severity, "HIGH");
});
