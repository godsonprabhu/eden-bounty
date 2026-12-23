/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getInvestorOverview } from "./queries.ts";

function createMockSupabase(tableData: any, callLog: string[]) {
  return {
    from: (table: string) => {
      callLog.push(`from:${table}`);
      const data = tableData[table] ?? [];
      return {
        select: (columns: string) => {
          callLog.push(`select:${columns}`);
          return {
            eq: (column: string, value: string) => {
              callLog.push(`eq:${column}=${value}`);
              const resultPromise = Promise.resolve({ data, error: null });
              return {
                order: (orderColumn: string) => {
                  callLog.push(`order:${orderColumn}`);
                  return resultPromise;
                },
                then: resultPromise.then.bind(resultPromise),
              };
            },
          };
        },
      };
    },
  };
}

describe("getInvestorOverview", () => {
  it("filters all four datasets by investor_id", async () => {
    const callLog: string[] = [];
    const tableData = {
      investments: [{ id: "inv-1", investor_id: "investor-1", amount: "100000.00", status: "ACTIVE" }],
      investor_dividends: [{ id: "div-1", investor_id: "investor-1", net_amount: "12000.00", status: "Paid" }],
      investor_documents: [{ id: "doc-1", investor_id: "investor-1", title: "FY2026 Report" }],
      investor_updates: [{ id: "upd-1", investor_id: "investor-1", title: "Update" }],
    };
    const supabase = createMockSupabase(tableData, callLog);

    const result = await getInvestorOverview(supabase, "investor-1");

    assert.deepStrictEqual(result.investments.data, tableData.investments);
    assert.deepStrictEqual(result.dividends.data, tableData.investor_dividends);
    assert.deepStrictEqual(result.documents.data, tableData.investor_documents);
    assert.deepStrictEqual(result.updates.data, tableData.investor_updates);

    for (const key of ["investments", "investor_dividends", "investor_documents", "investor_updates"]) {
      assert.ok(callLog.includes(`from:${key}`), `expected from:${key} in ${JSON.stringify(callLog)}`);
      assert.ok(callLog.includes(`eq:investor_id=investor-1`), `expected eq:investor_id=investor-1 in ${JSON.stringify(callLog)}`);
    }

    const investorIdEqCalls = callLog.filter((c) => c === "eq:investor_id=investor-1");
    assert.strictEqual(investorIdEqCalls.length, 4, `expected 4 eq:investor_id calls, got ${investorIdEqCalls.length}`);
  });

  it("returns errors from failed queries", async () => {
    const callLog: string[] = [];
    const supabase: any = {
      from: (table: string) => {
        callLog.push(`from:${table}`);
        return {
          select: () => ({
            eq: () => {
              const resultPromise = Promise.resolve({ data: null, error: new Error("DB error") });
              return {
                order: () => resultPromise,
                then: resultPromise.then.bind(resultPromise),
              };
            },
          }),
        };
      },
    };

    const result = await getInvestorOverview(supabase, "investor-1");

    assert.ok(result.investments.error instanceof Error);
    assert.ok(result.dividends.error instanceof Error);
    assert.ok(result.documents.error instanceof Error);
    assert.ok(result.updates.error instanceof Error);
  });

  it("returns empty arrays when investor has no records", async () => {
    const callLog: string[] = [];
    const tableData = {
      investments: [],
      investor_dividends: [],
      investor_documents: [],
      investor_updates: [],
    };
    const supabase = createMockSupabase(tableData, callLog);

    const result = await getInvestorOverview(supabase, "investor-1");

    assert.deepStrictEqual(result.investments.data, []);
    assert.deepStrictEqual(result.dividends.data, []);
    assert.deepStrictEqual(result.documents.data, []);
    assert.deepStrictEqual(result.updates.data, []);
  });
});
