/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getInvestorComments, createInvestorComment } from "./queries.ts";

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

describe("getInvestorComments", () => {
  it("returns only the authenticated investor's comments", async () => {
    const investorId = "investor-1";
    const comments = [{ id: "c-1", investor_id: investorId, subject: "Hello", comment: "Hi" }];
    const supabase = createMockSupabase({ data: comments, error: null });

    const { data, error } = await getInvestorComments(supabase as any, investorId);

    assert.strictEqual(error, null);
    assert.deepStrictEqual(data, comments);
    assert.ok(supabase._callLog().includes("from:investor_comments"), `expected from:investor_comments in ${JSON.stringify(supabase._callLog())}`);
    assert.ok(supabase._callLog().includes(`eq:investor_id=${investorId}`), `expected eq:investor_id=${investorId} in ${JSON.stringify(supabase._callLog())}`);
  });

  it("does not return another investor's comments (cross-investor isolation)", async () => {
    const sessionInvestorId = "investor-1";
    const otherInvestorId = "investor-attacker";
    const supabase = createMockSupabase({ data: [], error: null });

    await getInvestorComments(supabase as any, sessionInvestorId);

    assert.ok(supabase._callLog().includes(`eq:investor_id=${sessionInvestorId}`), `expected eq:investor_id=${sessionInvestorId}`);
    assert.ok(
      !supabase._callLog().includes(`eq:investor_id=${otherInvestorId}`),
      `must NOT filter by another investor's id ${otherInvestorId}`,
    );
  });

  it("returns empty array and null error when no comments exist", async () => {
    const supabase = createMockSupabase({ data: [], error: null });
    const { data, error } = await getInvestorComments(supabase as any, "investor-1");
    assert.deepStrictEqual(data, []);
    assert.strictEqual(error, null);
  });

  it("returns error when query fails", async () => {
    const supabase = createMockSupabase({ data: null, error: new Error("DB error") });
    const { data, error } = await getInvestorComments(supabase as any, "investor-1");
    assert.strictEqual(data, null);
    assert.ok(error instanceof Error);
  });
});

describe("createInvestorComment", () => {
  it("inserts comment with the session investor_id, not a client-supplied investor_id", async () => {
    const sessionInvestorId = "investor-1";
    const clientSuppliedInvestorId = "investor-attacker";
    const supabase = createMockSupabase({ data: { id: "c-1" }, error: null });

    const { data, error } = await createInvestorComment(supabase as any, sessionInvestorId, {
      subject: "Hello",
      comment: "Hi",
      investor_id: clientSuppliedInvestorId,
    });

    assert.strictEqual(error, null);
    assert.ok(data);
    assert.strictEqual(supabase._insertCalls().length, 1, "expected exactly one insert call");
    const payload = supabase._insertCalls()[0] as { investor_id: string; subject: string; comment: string };
    assert.strictEqual(payload.investor_id, sessionInvestorId, `expected investor_id=${sessionInvestorId}, got ${JSON.stringify(payload)}`);
    assert.notStrictEqual(payload.investor_id, clientSuppliedInvestorId, "client-supplied investor_id must not override session identity");
    assert.strictEqual(payload.subject, "Hello");
    assert.strictEqual(payload.comment, "Hi");
  });

  it("returns error when insert fails", async () => {
    const supabase = createMockSupabase({ data: null, error: new Error("DB error") });
    const { data, error } = await createInvestorComment(supabase as any, "investor-1", { subject: "Hello", comment: "Hi" });
    assert.strictEqual(data, null);
    assert.ok(error instanceof Error);
  });
});
