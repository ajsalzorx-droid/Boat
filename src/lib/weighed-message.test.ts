// ഈ file: Weight taker മീൻ തൂക്കി "Confirm & send to kitchen" അമർത്തുമ്പോൾ customer-ന് പോകുന്ന
// WhatsApp confirmation-ൽ മീൻ തൂക്കിയ സമയം (Dubai time) കാണിക്കുന്നുണ്ടോ എന്ന് നോക്കുന്നു.
// ഉദാ: "Fish weighed: 11:07 AM, 14 Dec 2026". തൂക്കാത്ത order-ൽ ഈ വരി വരരുത്.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it } from "vitest";
import { weighedLine } from "./deliveries";
import { confirmationMessage } from "./bookings";

// 07:07 UTC = 11:07 AM Dubai (UTC+4)
const WEIGHED = "2026-12-14T07:07:00.000Z";

describe("weighedLine", () => {
  it("gives the weighing time and date in Dubai time", () => {
    expect(weighedLine(WEIGHED)).toBe("\nFish weighed: 11:07 AM, 14 Dec 2026");
    expect(weighedLine(new Date(WEIGHED))).toBe("\nFish weighed: 11:07 AM, 14 Dec 2026");
  });

  it("uses the Dubai date, not the UTC one, late at night", () => {
    // 21:30 UTC on 14 Dec = 1:30 AM on 15 Dec in Dubai
    expect(weighedLine("2026-12-14T21:30:00.000Z")).toBe("\nFish weighed: 1:30 AM, 15 Dec 2026");
  });

  it("is empty when the fish was not weighed", () => {
    expect(weighedLine(null)).toBe("");
    expect(weighedLine(undefined)).toBe("");
    expect(weighedLine("not a date")).toBe("");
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
    expect(text).toContain("Total: AED 160\nFish weighed: 11:07 AM, 14 Dec 2026");
  });

  it("has no weighing line for an order that was not weighed", () => {
    expect(confirmationMessage(booking).text).not.toContain("Fish weighed");
    expect(confirmationMessage({ ...booking, fresh_catch: { weighed_at: null } }).text).not.toContain("Fish weighed");
  });
});
