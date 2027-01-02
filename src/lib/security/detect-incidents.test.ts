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

const healthyVercel = {
  status: "available" as const,
  projectIdConfigured: true,
  productionDeployments24h: 2,
  failedDeployments24h: 0,
  activeDeployments: 0,
  latestProductionState: "READY",
  latestProductionCreatedAt: new Date().toISOString(),
  generatedAt: new Date().toISOString(),
};

test("does not create incidents below thresholds", () => {
  const incidents = detectSecurityIncidents({ provider: emptyProvider, vercel: healthyVercel, securityEvents: [] });
  assert.equal(incidents.length, 0);
});

test("creates provider incidents at defined thresholds", () => {
  const incidents = detectSecurityIncidents({
    provider: { ...emptyProvider, failedAuthRequests: 10, databaseErrors: 5, apiGateway5xx: 10 },
    vercel: healthyVercel,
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
    vercel: { ...healthyVercel, status: "unavailable", failedDeployments24h: 99, latestProductionState: "ERROR" },
    securityEvents: [],
  });
  assert.equal(incidents.length, 0);
});

test("detects failed Vercel production deployments", () => {
  const incidents = detectSecurityIncidents({
    provider: emptyProvider,
    vercel: { ...healthyVercel, failedDeployments24h: 2, latestProductionState: "ERROR" },
    securityEvents: [],
  });
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].fingerprint, "vercel:production-deployment-failures:v1");
  assert.equal(incidents[0].source, "VERCEL_DEPLOYMENTS");
});

test("does not create a Vercel incident when deployment telemetry is not configured", () => {
  const incidents = detectSecurityIncidents({
    provider: emptyProvider,
    vercel: { ...healthyVercel, status: "not_configured", failedDeployments24h: 20, latestProductionState: "ERROR" },
    securityEvents: [],
  });
  assert.equal(incidents.length, 0);
});

test("detects repeated investor data failures", () => {
  const securityEvents = Array.from({ length: 5 }, () => ({ event_type: "INVESTOR_FINANCIAL_DATA_FAILED" }));
  const incidents = detectSecurityIncidents({ provider: emptyProvider, vercel: healthyVercel, securityEvents });
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].severity, "MEDIUM");
});

test("detects unusually high investor data-read volume by one account", () => {
  const securityEvents = Array.from({ length: 60 }, () => ({
    event_type: "INVESTOR_DOCUMENT_LIST_ACCESSED",
    actor_id: "investor-a",
  }));
  const incidents = detectSecurityIncidents({ provider: emptyProvider, vercel: healthyVercel, securityEvents });
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].fingerprint, "application:investor-sensitive-read-volume:v1");
  assert.equal(incidents[0].severity, "MEDIUM");
  assert.equal(incidents[0].metadata.highest_actor_read_count, 60);
});

test("does not combine normal read volume across different investor accounts", () => {
  const securityEvents = Array.from({ length: 60 }, (_, index) => ({
    event_type: "INVESTOR_FINANCIAL_DATA_ACCESSED",
    actor_id: `investor-${index}`,
  }));
  const incidents = detectSecurityIncidents({ provider: emptyProvider, vercel: healthyVercel, securityEvents });
  assert.equal(incidents.length, 0);
});

test("escalates high-volume authentication failure bursts", () => {
  const securityEvents = Array.from({ length: 40 }, () => ({ event_type: "SIGN_IN_FAILED" }));
  const incidents = detectSecurityIncidents({ provider: emptyProvider, vercel: healthyVercel, securityEvents });
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].severity, "HIGH");
});

test("detects unusually high private investor document download requests", () => {
  const securityEvents = Array.from({ length: 30 }, () => ({
    event_type: "STORAGE_OBJECT_SIGNED_URL_ISSUED",
    actor_id: "investor-a",
    role: "INVESTOR",
    metadata: { resource: "investor_document" },
  }));
  const incidents = detectSecurityIncidents({ provider: emptyProvider, vercel: healthyVercel, securityEvents });
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].fingerprint, "application:investor-document-download-request-volume:v1");
  assert.equal(incidents[0].severity, "MEDIUM");
  assert.equal(incidents[0].metadata.highest_actor_download_request_count, 30);
});

test("does not count admin links or unrelated signed URLs as investor downloads", () => {
  const securityEvents = Array.from({ length: 40 }, (_, index) => ({
    event_type: "STORAGE_OBJECT_SIGNED_URL_ISSUED",
    actor_id: "actor-a",
    role: index % 2 ? "ADMIN" : "INVESTOR",
    metadata: { resource: index % 2 ? "investor_document" : "company_media" },
  }));
  const incidents = detectSecurityIncidents({ provider: emptyProvider, vercel: healthyVercel, securityEvents });
  assert.equal(incidents.length, 0);
});

test("detects legacy authenticated investor file-stream requests", () => {
  const securityEvents = Array.from({ length: 30 }, () => ({
    event_type: "INVESTOR_KIT_DOCUMENT_DOWNLOAD_REQUESTED",
    actor_id: "investor@example.test",
    role: "INVESTOR",
    metadata: { delivery_confirmation: "not_available_server_request_only" },
  }));
  const incidents = detectSecurityIncidents({ provider: emptyProvider, vercel: healthyVercel, securityEvents });
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].fingerprint, "application:investor-document-download-request-volume:v1");
  assert.equal(incidents[0].metadata.highest_actor_download_request_count, 30);
});

test("counts all Supabase investor document categories in download request monitoring", () => {
  const resources = [
    "investor_document",
    "investor_kit_document",
    "investor_dividend_document",
    "investor_content_document",
  ];
  const securityEvents = Array.from({ length: 32 }, (_, index) => ({
    event_type: "STORAGE_OBJECT_SIGNED_URL_ISSUED",
    actor_id: "investor-b",
    role: "INVESTOR",
    metadata: { resource: resources[index % resources.length] },
  }));
  const incidents = detectSecurityIncidents({ provider: emptyProvider, vercel: healthyVercel, securityEvents });
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].metadata.highest_actor_download_request_count, 32);
});
