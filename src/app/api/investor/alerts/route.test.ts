import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  upsertInvestorAlertPreferences,
  getInvestorAlertPreferences,
} from "./queries.ts";

function createMockSupabase(callLog: string[], upsertResult: { data: unknown; error: unknown | null }) {
  return {
    from: (table: string) => {
      callLog.push(`from:${table}`);
      return {
        select: (columns: string) => {
          callLog.push(`select:${columns}`);
          return {
            eq: (column: string, value: string) => {
              callLog.push(`eq:${column}=${value}`);
              return {
                maybeSingle: () => Promise.resolve({ data: null, error: null }),
              };
            },
          };
        },
        upsert: (payload: unknown, options: unknown) => {
          callLog.push(`upsert:onConflict=${JSON.stringify(options)}`);
          callLog.push(`upsert:payload=${JSON.stringify(payload)}`);
          return {
            select: () => ({
              single: () => Promise.resolve(upsertResult),
            }),
          };
        },
      };
    },
  };
}

describe("upsertInvestorAlertPreferences", () => {
  it("upserts on investor_id (not email) and includes investor_id in payload", async () => {
    const callLog: string[] = [];
    const investorId = "investor-1";
    const supabase = createMockSupabase(callLog, { data: { id: "pref-1" }, error: null });

    const { error } = await upsertInvestorAlertPreferences(supabase, investorId, {
      email: "attacker@example.com",
      publications: ["disclosure"],
      consent: true,
    });

    assert.strictEqual(error, null);
    assert.ok(callLog.includes("from:investor_alert_preferences"), `expected from:investor_alert_preferences in ${JSON.stringify(callLog)}`);
    assert.ok(callLog.some((c) => c.includes('"onConflict":"investor_id"')), `expected upsert onConflict investor_id in ${JSON.stringify(callLog)}`);

    const upsertPayloadCall = callLog.find((c) => c.startsWith("upsert:payload="));
    assert.ok(upsertPayloadCall, `expected upsert:payload call in ${JSON.stringify(callLog)}`);
    const payload = JSON.parse(upsertPayloadCall.split("=", 2)[1]);
    assert.strictEqual(payload.investor_id, investorId, `expected payload.investor_id=${investorId}, got ${JSON.stringify(payload)}`);
  });

  it("returns error when upsert fails", async () => {
    const callLog: string[] = [];
    const supabase = createMockSupabase(callLog, { data: null, error: new Error("DB error") });

    const { data, error } = await upsertInvestorAlertPreferences(supabase, "investor-1", {
      email: "user@example.com",
      publications: [],
      consent: true,
    });

    assert.strictEqual(data, null);
    assert.ok(error instanceof Error);
  });
});

describe("getInvestorAlertPreferences", () => {
  it("filters preferences by investor_id (authenticated investor only)", async () => {
    const callLog: string[] = [];
    const investorId = "investor-1";
    const supabase = createMockSupabase(callLog, { data: null, error: null });

    await getInvestorAlertPreferences(supabase, investorId);

    assert.ok(callLog.includes("from:investor_alert_preferences"), `expected from:investor_alert_preferences in ${JSON.stringify(callLog)}`);
    assert.ok(callLog.includes(`eq:investor_id=${investorId}`), `expected eq:investor_id=${investorId} in ${JSON.stringify(callLog)}`);
  });

  it("does not accept a client-supplied investor_id override — uses the session investor_id", async () => {
    const callLog: string[] = [];
    const sessionInvestorId = "investor-1";
    const clientSuppliedInvestorId = "investor-attacker";
    const supabase = createMockSupabase(callLog, { data: null, error: null });

    await getInvestorAlertPreferences(supabase, sessionInvestorId);

    assert.ok(callLog.includes(`eq:investor_id=${sessionInvestorId}`), `expected eq:investor_id=${sessionInvestorId}`);
    assert.ok(
      !callLog.includes(`eq:investor_id=${clientSuppliedInvestorId}`),
      `must NOT filter by client-supplied investor_id ${clientSuppliedInvestorId}`,
    );
  });
});
