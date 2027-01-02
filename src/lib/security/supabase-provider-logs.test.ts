import test from "node:test";
import assert from "node:assert/strict";
import { buildProviderLogSql } from "./supabase-provider-logs.ts";

test("classifies provider failures from explicit status and severity fields", () => {
  const sql = buildProviderLogSql("2027-01-01 00:00:00", "2027-01-02 00:00:00");
  assert.match(sql, /status'\]\) IN \(400,401,403,429\)/);
  assert.match(sql, /parsed\.error_severity/);
  assert.match(sql, /response\.status_code/);
  assert.doesNotMatch(sql, /match\(lower\(event_message\)/);
});

test("counts storage API requests without exposing object names or raw log messages", () => {
  const sql = buildProviderLogSql("2027-01-01 00:00:00", "2027-01-02 00:00:00");
  assert.match(sql, /startsWith\(log_attributes\['request\.path'\], '\/storage\/v1\/object'\)/);
  assert.doesNotMatch(sql, /SELECT[^]*event_message/i);
  assert.doesNotMatch(sql, /request\.headers\.cf_connecting_ip/);
  assert.doesNotMatch(sql, /user_email|user_id|actor_id/i);
});

test("keeps provider telemetry bounded to the requested time range and grouped totals", () => {
  const sql = buildProviderLogSql("2027-01-01 10:00:00", "2027-01-02 10:00:00");
  assert.match(sql, /timestamp >= toDateTime64\('2027-01-01 10:00:00', 3\)/);
  assert.match(sql, /timestamp <= toDateTime64\('2027-01-02 10:00:00', 3\)/);
  assert.match(sql, /GROUP BY source ORDER BY source LIMIT 50/);
});
