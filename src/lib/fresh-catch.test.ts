// ഈ file: Admin -> Cooking Styles-ലെ charges (Processing Charge, പിന്നെ Indian-നും Arabic-നും ഉള്ള
// separate charge) fresh catch order-ന്റെ വിലയിൽ ശരിയായി കൂടുന്നുണ്ടോ എന്ന് നോക്കുന്നു: order
// ചെയ്യുമ്പോഴും, weight taker മീൻ തൂക്കി വില മാറുമ്പോഴും. Processing Charge ഒരു kg-ക്കാണ് (തൂക്കം
// മാറിയാൽ മാറും); separate charge ഒരു order-ൽ ഒരു തവണ മാത്രം.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ toPlain: (d: unknown) => d }));

const { freshCatchLines } = await import("./fresh-catch-data");
const { catchFishPrice, fishProcessing, isTableCharge, orderCharges, processingFor, processingPerKg, styleChargesFor, styleChargesText, weighCatch } = await import("./fresh-catch");
type Choice = Parameters<typeof freshCatchLines>[1];
type Fish = Choice["fish"][number];

// The fish's old price (price) must never be charged. Grilled: processing 25/kg, Indian 10, Arabic 15.5
// Crab and Lobster have their own processing charge per kg, Prawns none at all (0)
const FISH = [
  { _id: "hammour", name: "Hammour", price: 80 },
  { _id: "kingfish", name: "Kingfish", price: 50, processing_charge: null },
  { _id: "crab", name: "Crab", price: 60, processing_charge: 12 },
  { _id: "lobster", name: "Lobster", price: 200, processing_charge: 40.5, cleaning_charge: 5 },
  { _id: "prawns", name: "Prawns", price: 70, processing_charge: 0 },
];
const GRILLED = { name: "Grilled", charge: 25 as number | null, style_charges: { Indian: 10, Arabic: 15.5 } as Record<string, number | null> | undefined };
const dbWith = (style: typeof GRILLED | null) =>
  ({
    collection: (name: string) => ({
      find: () => ({ toArray: async () => (name === "fish_list" ? FISH : []) }),
      findOne: async () => style,
    }),
  }) as unknown as Parameters<typeof freshCatchLines>[0];
const fish = (id: string, style: string, kg = 1): Fish => ({ id, kg, cleaning: "cleaned", style, spice: "", without: [] });
const order = async (style: typeof GRILLED | null, ...chosen: Fish[]) => {
  const res = await freshCatchLines(dbWith(style), { fish: chosen, note: "", cooking: style?.name ?? "" });
  if (!res.ok) throw new Error(res.error);
  return { ...res, sum: res.lines.reduce((s, l) => s + l.price * l.quantity, 0) };
};

describe("a cooking style's separate charges", () => {
  it("adds only the charge of the style the customer picked, on top of the processing charge", async () => {
    const indian = await order(GRILLED, fish("hammour", "Indian"));
    expect(indian.info.price).toBe(25 + 10);
    expect(indian.info.style_charges).toEqual([{ style: "Indian", charge: 10 }]);
    const arabic = await order(GRILLED, fish("hammour", "Arabic"));
    expect(arabic.info.price).toBe(25 + 15.5);
  });

  it("the order's dish lines add up to the same total", async () => {
    const { sum, info } = await order(GRILLED, fish("hammour", "Arabic"), fish("kingfish", "Indian", 2));
    expect(sum).toBe(info.price);
  });

  it("is added once per order for each style used, not once per fish", async () => {
    const twoIndian = await order(GRILLED, fish("hammour", "Indian"), fish("kingfish", "Indian"));
    expect(twoIndian.info.price).toBe(2 * 25 + 10); // processing is per kg: 2 kg in all
    const both = await order(GRILLED, fish("hammour", "Indian"), fish("kingfish", "Arabic"));
    expect(both.info.price).toBe(2 * 25 + 10 + 15.5);
  });

  it("works without a processing charge", async () => {
    const { info } = await order({ ...GRILLED, charge: null }, fish("hammour", "Arabic"));
    expect(info.price).toBe(15.5);
    expect(info.fish![0].processing_per_kg).toBeNull();
  });

  it("styles saved before separate charges, or with them empty, cost the same as before", async () => {
    for (const style_charges of [undefined, { Indian: null, Arabic: null }, { Indian: 0, Arabic: 0 }]) {
      const { info } = await order({ ...GRILLED, style_charges }, fish("hammour", "Indian"));
      expect(info.price).toBe(25);
      expect(info).not.toHaveProperty("style_charges");
    }
    expect((await order(null, fish("hammour", "Indian"))).info.price).toBe(0); // no cooking style: the fish itself is not charged
  });

  it("stays on the order, once, when the weight taker weighs the fish", async () => {
    const { info, lines } = await order(GRILLED, fish("hammour", "Indian"), fish("kingfish", "Arabic"));
    const rice = { name: "Rice", quantity: 2, price: 12 };
    const weighed = weighCatch(info, [...lines, rice], info.price + 24, [1.5, 1])!;
    expect(weighed.total).toBe(2.5 * 25 + 10 + 15.5);
    expect(weighed.itemsTotal).toBe(weighed.total + 24); // the other dishes stay as they are
    expect(weighed.items.reduce((s, l) => s + l.price * l.quantity, 0)).toBe(weighed.itemsTotal);
  });
});

describe("the processing charge is per kg", () => {
  it("changes with the weight the customer types", async () => {
    for (const [kg, processing] of [[0.5, 12.5], [1, 25], [1.5, 37.5], [3, 75]]) {
      const { info, sum } = await order(GRILLED, fish("hammour", "Indian", kg));
      expect(info.price).toBe(processing + 10); // the Indian charge stays 10
      expect(sum).toBe(info.price);
      expect(info).not.toHaveProperty("charge"); // nothing once per order any more
    }
  });

  it("changes again when the weight taker weighs the fish", async () => {
    const { info, lines } = await order(GRILLED, fish("hammour", "Indian", 1), fish("kingfish", "Indian", 2));
    const weighed = weighCatch(info, lines, info.price, [1.2, 1.75])!;
    expect(weighed.total).toBe(30 + 43.75 + 10);
    expect(weighed.items.reduce((s, l) => s + l.price * l.quantity, 0)).toBe(weighed.total);
  });

  it("an order placed when the fish was charged, and processing was once per order: only the charges are left", () => {
    const fc = { name: "Hammour", style: "Indian", price: 115, cooking: "Grilled", charge: 25, style_charges: [{ style: "Indian" as const, charge: 10 }], fish: [{ name: "Hammour", kg: 1, cleaning: "cleaned" as const, style: "Indian", price: 80 }] };
    const weighed = weighCatch(fc, [{ name: "Hammour", quantity: 1, price: 115 }], 115, [2])!;
    expect(weighed.total).toBe(25 + 10);
  });

  it("is rounded to the fils", () => {
    expect(processingFor(19.99, 1.333)).toBe(26.65);
    expect(processingFor(null, 2)).toBe(0);
  });
});

describe("a fish's own processing charge per kg", () => {
  it("is used instead of the cooking style's", async () => {
    const { info, sum } = await order(GRILLED, fish("crab", "Indian", 2));
    expect(info.price).toBe(2 * 12 + 10); // Grilled's 25 is not added
    expect(sum).toBe(info.price);
  });

  it("each fish has its own, or else the cooking style's", async () => {
    const { info, sum } = await order(GRILLED, fish("crab", "Indian"), fish("lobster", "Indian", 2), fish("hammour", "Indian"));
    expect(info.price).toBe(12 + 81 + 25 + 10);
    expect(sum).toBe(info.price);
  });

  it("0 = no processing charge for that fish", async () => {
    expect((await order(GRILLED, fish("prawns", "Indian", 2))).info.price).toBe(10);
  });

  it("is added without a cooking style too", async () => {
    expect((await order(null, fish("crab", "Indian"))).info.price).toBe(12);
  });

  it("empty or not a number = not set", () => {
    for (const none of [null, undefined, "", -5, "x"]) expect(fishProcessing(none)).toBeNull();
    expect(fishProcessing(0)).toBe(0);
    expect(fishProcessing("12.345")).toBe(12.35);
  });
});

describe("the weight taker's table charge", () => {
  it("goes on the total, in no dish's price", async () => {
    const { info, lines } = await order(GRILLED, fish("hammour", "Indian"));
    const without = weighCatch(info, lines, info.price, [1.2])!;
    const withTable = weighCatch(info, lines, info.price, [1.2], 15.5)!;
    expect(without.total).toBe(1.2 * 25 + 10);
    expect(withTable.total).toBe(without.total + 15.5);
    expect(withTable.itemsTotal).toBe(without.itemsTotal + 15.5);
    expect(withTable.items).toEqual(without.items);
  });

  it("takes 0 to 10,000", () => {
    for (const ok of [0, 15, 15.5, 10_000]) expect(isTableCharge(ok)).toBe(true);
    for (const bad of [-1, 10_001, Number.NaN, Infinity, "15", null]) expect(isTableCharge(bad)).toBe(false);
  });
});

describe("showing the charges", () => {
  it("lists the styles that have one", () => {
    expect(styleChargesText({ Indian: 10, Arabic: 15.5 })).toBe("Arabic +AED 15.50 · Indian +AED 10");
    expect(styleChargesText({ Indian: 10, Arabic: null })).toBe("Indian +AED 10");
    expect(styleChargesText(undefined)).toBe("");
  });

  it("no style picked yet: no charge", () => {
    expect(styleChargesFor({ Indian: 10, Arabic: 15 }, [""])).toEqual([]);
    expect(orderCharges(null, [])).toBe(0);
  });
});


// Weight taker screen (src/app/weight-taker/page.tsx): kg box-ൽ തൂക്കം മാറ്റുമ്പോൾ ആ വരിയുടെ വില
// ഉടനെ മാറണം. സ്ക്രീൻ ഇതേ catchFishPrice തന്നെയാണ് വിളിക്കുന്നത്, server confirm ചെയ്യുമ്പോൾ
// വീണ്ടും ഇത് തന്നെ കണക്കാക്കുന്നു — അതുകൊണ്ട് സ്ക്രീനിലെ വിലയും അവസാന ബില്ലും ഒരിക്കലും വേറെ ആകില്ല.
describe("weight taker: kg മാറ്റുമ്പോൾ വില", () => {
  it("10/kg ആയ ഒരു മീൻ 3 kg ആക്കിയാൽ 30", () => {
    expect(catchFishPrice(3, "cleaned", null, 10)).toBe(30);
  });

  it("ഓരോ തൂക്കത്തിനും വില ഉടനെ മാറുന്നു", () => {
    for (const [kg, price] of [[1, 10], [2, 20], [2.5, 25], [0.25, 2.5]])
      expect(catchFishPrice(kg, "cleaned", null, 10)).toBe(price);
  });

  it("Unclean ആണെങ്കിൽ cleaning charge ഒരു തവണ മാത്രം, തൂക്കം കൂടിയാലും", () => {
    expect(catchFishPrice(3, "unclean", 15, 10)).toBe(45); // 3 × 10 + 15
    expect(catchFishPrice(6, "unclean", 15, 10)).toBe(75); // 6 × 10 + 15, cleaning ഇരട്ടിക്കുന്നില്ല
  });

  it("per kg വില set ചെയ്തിട്ടില്ലെങ്കിൽ ഏത് തൂക്കത്തിനും AED 0", () => {
    // ഇതാണ് Admin -> Fish / Cooking Styles-ൽ charge ഇടാൻ മറന്നാൽ സംഭവിക്കുന്നത്:
    // kg എത്ര ടൈപ്പ് ചെയ്താലും വില മാറില്ല. അതുകൊണ്ടാണ് സ്ക്രീനിൽ ഇപ്പോൾ ഒരു
    // മുന്നറിയിപ്പ് കാണിക്കുന്നത്, വെറുതെ AED 0 കാണിക്കുന്നതിന് പകരം.
    expect(catchFishPrice(3, "cleaned", null, null)).toBe(0);
    expect(catchFishPrice(50, "cleaned", null, null)).toBe(0);
    expect(processingPerKg(null, null)).toBe(null);
  });

  it("മീനിന്റെ സ്വന്തം charge ഉണ്ടെങ്കിൽ cooking style-ന്റേത് എടുക്കില്ല", () => {
    expect(processingPerKg(12, 25)).toBe(12);
    expect(processingPerKg(null, 25)).toBe(25);
  });
});
