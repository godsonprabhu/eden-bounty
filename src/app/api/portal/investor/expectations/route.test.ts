/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getInvestorExpectations, createInvestorExpectation } from "./queries.ts";

function chainResult(result: { data: unknown; error: unknown | null }) {
  return Promise.resolve(result);
}

function createMockSupabase(result: { data: unknown; error: unknown | null }) {
  const callLog: string[] = [];
  const insertCalls: unknown[] = [];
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
                order: () => chainResult(result),
              };
            },
          };
        },
        insert: (payload: unknown) => {
          insertCalls.push(payload);
          return {
            select: () => ({
              single: () => chainResult(result),
            }),
          };
        },
      };
    },
    _callLog: () => callLog,
    _insertCalls: () => insertCalls,
  };
}

describe("getInvestorExpectations", () => {
  it("returns only the authenticated investor's expectations", async () => {
    const investorId = "investor-1";
    const expectations = [{ id: "e-1", investor_id: investorId, review_status: "SUBMITTED" }];
    const supabase = createMockSupabase({ data: expectations, error: null });

    const { data, error } = await getInvestorExpectations(supabase as any, investorId);

    assert.strictEqual(error, null);
    assert.deepStrictEqual(data, expectations);
    assert.ok(supabase._callLog().includes("from:investor_expectations"), `expected from:investor_expectations in ${JSON.stringify(supabase._callLog())}`);
    assert.ok(supabase._callLog().includes(`eq:investor_id=${investorId}`), `expected eq:investor_id=${investorId} in ${JSON.stringify(supabase._callLog())}`);
  });

  it("does not return another investor's expectations (cross-investor isolation)", async () => {
    const sessionInvestorId = "investor-1";
    const otherInvestorId = "investor-attacker";
    const supabase = createMockSupabase({ data: [], error: null });

    await getInvestorExpectations(supabase as any, sessionInvestorId);

    assert.ok(supabase._callLog().includes(`eq:investor_id=${sessionInvestorId}`), `expected eq:investor_id=${sessionInvestorId}`);
    assert.ok(
      !supabase._callLog().includes(`eq:investor_id=${otherInvestorId}`),
      `must NOT filter by another investor's id ${otherInvestorId}`,
    );
  });

  it("returns empty array and null error when no expectations exist", async () => {
    const supabase = createMockSupabase({ data: [], error: null });
    const { data, error } = await getInvestorExpectations(supabase as any, "investor-1");
    assert.deepStrictEqual(data, []);
    assert.strictEqual(error, null);
  });

  it("returns error when query fails", async () => {
    const supabase = createMockSupabase({ data: null, error: new Error("DB error") });
    const { data, error } = await getInvestorExpectations(supabase as any, "investor-1");
    assert.strictEqual(data, null);
    assert.ok(error instanceof Error);
  });
});

describe("createInvestorExpectation", () => {
  it("inserts expectation with the session investor_id, not a client-supplied investor_id", async () => {
    const sessionInvestorId = "investor-1";
    const clientSuppliedInvestorId = "investor-attacker";
    const supabase = createMockSupabase({ data: { id: "e-1" }, error: null });

    const { data, error } = await createInvestorExpectation(supabase as any, sessionInvestorId, {
      expected_annual_roi: 8.5,
      investor_id: clientSuppliedInvestorId,
    });

    assert.strictEqual(error, null);
    assert.ok(data);
    assert.strictEqual(supabase._insertCalls().length, 1, "expected exactly one insert call");
    const payload = supabase._insertCalls()[0] as { investor_id: string; expected_annual_roi: number; review_status: string };
    assert.strictEqual(payload.investor_id, sessionInvestorId, `expected investor_id=${sessionInvestorId}, got ${JSON.stringify(payload)}`);
    assert.notStrictEqual(payload.investor_id, clientSuppliedInvestorId, "client-supplied investor_id must not override session identity");
    assert.strictEqual(payload.expected_annual_roi, 8.5);
    assert.strictEqual(payload.review_status, "SUBMITTED");
  });

  it("returns error when insert fails", async () => {
    const supabase = createMockSupabase({ data: null, error: new Error("DB error") });
    const { data, error } = await createInvestorExpectation(supabase as any, "investor-1", { expected_annual_roi: 8.5 });
    assert.strictEqual(data, null);
    assert.ok(error instanceof Error);
  });
});
