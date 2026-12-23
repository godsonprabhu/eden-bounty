import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getCustomerEnquiries } from "./queries.ts";

function createMockSupabase(result: { data: unknown[] | null; error: unknown | null }, callLog: string[]) {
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
                order: (column: string) => {
                  callLog.push(`order:${column}`);
                  return Promise.resolve(result);
                },
              };
            },
          };
        },
      };
    },
  };
}

describe("getCustomerEnquiries", () => {
  it("filters enquiries by customer_id", async () => {
    const callLog: string[] = [];
    const enquiries = [
      { id: "enq-1", reference_number: "EB-RFQ-001", customer_id: "customer-1", status: "NEW" },
      { id: "enq-2", reference_number: "EB-RFQ-002", customer_id: "customer-1", status: "IN_REVIEW" },
    ];
    const supabase = createMockSupabase({ data: enquiries, error: null }, callLog);

    const result = await getCustomerEnquiries(supabase, "customer-1");

    assert.deepStrictEqual(result.data, enquiries);
    assert.strictEqual(result.error, null);
    assert.ok(callLog.includes("from:enquiries"), `expected from:enquiries in ${JSON.stringify(callLog)}`);
    assert.ok(callLog.includes("eq:customer_id=customer-1"), `expected eq:customer_id=customer-1 in ${JSON.stringify(callLog)}`);
    assert.ok(callLog.includes("order:created_at"), `expected order:created_at in ${JSON.stringify(callLog)}`);
  });

  it("returns null data and error when query fails", async () => {
    const supabase = createMockSupabase({ data: null, error: new Error("DB error") }, []);
    const result = await getCustomerEnquiries(supabase, "customer-1");

    assert.strictEqual(result.data, null);
    assert.ok(result.error instanceof Error);
  });

  it("returns empty array when no enquiries found", async () => {
    const supabase = createMockSupabase({ data: [], error: null }, []);
    const result = await getCustomerEnquiries(supabase, "customer-1");

    assert.deepStrictEqual(result.data, []);
    assert.strictEqual(result.error, null);
  });
});
