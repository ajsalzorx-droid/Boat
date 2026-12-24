import { describe, expect, it } from "vitest";
import { orderTotals, REVENUE_STATUS } from "./revenue";

// ഈ file: Admin dashboard-ലെ "Revenue (completed orders)" എന്ന സംഖ്യ എങ്ങനെ വരുന്നു എന്ന്
// test ചെയ്യുന്നു (src/lib/revenue.ts).
//
// നിയമം ഒന്ന് മാത്രം: COMPLETE ആയ order-ന്റെ പൈസ മാത്രമേ revenue-ൽ വരാവൂ.
// Pending = ഇനിയും serve ചെയ്തിട്ടില്ല, cancel ആകാം. Cancelled = ഒരിക്കലും കിട്ടിയിട്ടില്ല.
// ഇവ രണ്ടും revenue അല്ല.
//
// എങ്ങനെ run ചെയ്യാം: npm test

describe("orderTotals — revenue", () => {
  it("completed order-ന്റെ പൈസ മാത്രം എടുക്കുന്നു", () => {
    const { revenue } = orderTotals([
      { _id: "pending", count: 3, revenue: 500 },
      { _id: "completed", count: 2, revenue: 300 },
      { _id: "cancelled", count: 1, revenue: 900 },
    ]);
    expect(revenue).toBe(300);
  });

  it("pending ഒരിക്കലും revenue അല്ല", () => {
    expect(orderTotals([{ _id: "pending", count: 10, revenue: 2500 }]).revenue).toBe(0);
  });

  it("cancelled ഒരിക്കലും revenue അല്ല", () => {
    expect(orderTotals([{ _id: "cancelled", count: 10, revenue: 2500 }]).revenue).toBe(0);
  });

  it("order ഒന്നുമില്ലെങ്കിൽ revenue പൂജ്യം", () => {
    expect(orderTotals([]).revenue).toBe(0);
  });

  it("ആരും കരുതാത്ത ഒരു പുതിയ status വന്നാലും അത് revenue-ൽ കയറില്ല", () => {
    // നാളെ ആരെങ്കിലും 'paid' എന്നൊരു status ഉണ്ടാക്കിയാൽ, ഇവിടെ മനഃപൂർവ്വം ചേർക്കാതെ
    // അത് പൈസയായി എണ്ണില്ല
    expect(orderTotals([{ _id: "paid", count: 5, revenue: 1000 }]).revenue).toBe(0);
    expect(orderTotals([{ _id: "served", count: 5, revenue: 1000 }]).revenue).toBe(0);
  });

  it("fils വരെ മാത്രം round ചെയ്യുന്നു", () => {
    expect(orderTotals([{ _id: "completed", count: 3, revenue: 10.005 + 20.004 }]).revenue).toBe(30.01);
  });

  it("revenue-ന് അർഹതയുള്ള status ഇത് മാത്രം", () => {
    expect(REVENUE_STATUS).toBe("completed");
  });
});

// Tab-കളിലെ എണ്ണം: ഇത് revenue അല്ല, അതുകൊണ്ട് എല്ലാ order-ഉം എണ്ണുന്നു
describe("orderTotals — tab എണ്ണങ്ങൾ", () => {
  it("ഓരോ tab-ലും അതിന്റെ status-ന്റെ എണ്ണം വരുന്നു", () => {
    const { counts } = orderTotals([
      { _id: "pending", count: 3, revenue: 500 },
      { _id: "completed", count: 2, revenue: 300 },
      { _id: "cancelled", count: 1, revenue: 900 },
    ]);
    expect(counts.pending).toBe(3);
    expect(counts.completed).toBe(2);
    expect(counts.cancelled).toBe(1);
  });

  it("All = എല്ലാ order-ഉം, ഒപ്പം booking request-കളും", () => {
    const { counts } = orderTotals(
      [
        { _id: "pending", count: 3, revenue: 500 },
        { _id: "completed", count: 2, revenue: 300 },
      ],
      4, // confirm ചെയ്യാൻ കാത്തിരിക്കുന്ന booking request-കൾ
    );
    expect(counts.all).toBe(9);
  });

  it("അറിയാത്ത status All-ൽ എണ്ണും, പക്ഷേ പൈസയിൽ വരില്ല", () => {
    const { counts, revenue } = orderTotals([{ _id: "paid", count: 5, revenue: 1000 }]);
    expect(counts.all).toBe(5);
    expect(revenue).toBe(0);
  });
});
