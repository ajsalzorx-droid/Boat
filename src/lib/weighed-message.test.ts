// ഈ file: Weight taker മീൻ തൂക്കി "Confirm & send to kitchen" അമർത്തുമ്പോൾ customer-ന് പോകുന്ന
// WhatsApp confirmation-ൽ മീൻ തൂക്കിയ സമയം (Dubai time) കാണിക്കുന്നുണ്ടോ എന്ന് നോക്കുന്നു.
// ഉദാ: "Weight taken: 11:07 AM, 14 Dec 2026". തൂക്കാത്ത order-ൽ ഈ വരി വരരുത്.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it } from "vitest";
import { deliveryMessageParams, weighedLine } from "./deliveries";
import { confirmationMessage } from "./bookings";

// 07:07 UTC = 11:07 AM Dubai (UTC+4)
const WEIGHED = "2026-12-14T07:07:00.000Z";

describe("weighedLine", () => {
  it("gives the weighing time and date in Dubai time", () => {
    expect(weighedLine(WEIGHED)).toBe("\nWeight taken: 11:07 AM, 14 Dec 2026");
    expect(weighedLine(new Date(WEIGHED))).toBe("\nWeight taken: 11:07 AM, 14 Dec 2026");
  });

  it("uses the Dubai date, not the UTC one, late at night", () => {
    // 21:30 UTC on 14 Dec = 1:30 AM on 15 Dec in Dubai
    expect(weighedLine("2026-12-14T21:30:00.000Z")).toBe("\nWeight taken: 1:30 AM, 15 Dec 2026");
  });

  it("is empty when the fish was not weighed", () => {
    expect(weighedLine(null)).toBe("");
    expect(weighedLine(undefined)).toBe("");
    expect(weighedLine("not a date")).toBe("");
  });
});

describe("take away message", () => {
  const order = {
    name: "Samuel",
    location: "Marina",
    items: [{ name: "Hammour (1 kg)", quantity: 1, price: 145 }, { name: "Rice", quantity: 2, price: 12 }],
    items_total: 169,
    fresh_catch: { name: "Hammour", style: "Indian", price: 145, fish: [{ name: "Hammour", kg: 1, cleaning: "cleaned" as const, style: "Indian", price: 95 }] },
  };

  it("does not give the fish's price, or a total, before the fish is weighed", () => {
    const { dishes, total } = deliveryMessageParams(order);
    expect(dishes).toBe("1 x Hammour (1 kg), 2 x Rice (AED 24)");
    expect(total).not.toContain("AED");
  });

  it("gives them once it is weighed, and for an order without fresh catch", () => {
    for (const fresh_catch of [{ ...order.fresh_catch, weighed_at: WEIGHED }, null, undefined]) {
      const { dishes, total } = deliveryMessageParams({ ...order, fresh_catch });
      expect(dishes).toBe("1 x Hammour (1 kg) (AED 145), 2 x Rice (AED 24)");
      expect(total).toBe("AED 169");
    }
  });
});

describe("booking confirmation message", () => {
  const booking = {
    type: "table" as const,
    name: "Samuel",
    guests: 2,
    table: null,
    fish_type: null,
    date: "2026-12-14",
    time: "17:30",
    items: [{ name: "Fish 1 (3 kg)", quantity: 1, price: 100 }],
    items_total: 160,
  };

  it("says when the fish was weighed, under the pre-order total", () => {
    const { text } = confirmationMessage({ ...booking, fresh_catch: { weighed_at: WEIGHED } });
    expect(text).toContain("Total: AED 160\nWeight taken: 11:07 AM, 14 Dec 2026");
  });

  it("has the weight taker's table charge as its own line, before the total", () => {
    const b = { ...booking, items_total: 180, fresh_catch: { weighed_at: WEIGHED, table_charge: 20 } };
    const { text, preorderParts } = confirmationMessage(b);
    expect(text).toContain("AED 100\nTable charge: AED 20\nTotal: AED 180");
    expect(preorderParts!.at(-2)).toContain("Table charge (AED 20)"); // the WhatsApp template too
    expect(confirmationMessage({ ...booking, fresh_catch: { weighed_at: WEIGHED, table_charge: null } }).text).not.toContain("Table charge");
  });

  it("has no weighing line for an order that was not weighed", () => {
    expect(confirmationMessage(booking).text).not.toContain("Weight taken");
    expect(confirmationMessage({ ...booking, fresh_catch: { weighed_at: null } }).text).not.toContain("Weight taken");
  });
});
