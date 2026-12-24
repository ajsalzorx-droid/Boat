// ഈ file: കിച്ചണിലും വെയ്റ്റ് ടേക്കറിലും പുതിയ order-ന്റെ അറിയിപ്പ് ശരിയായി വരുന്നുണ്ടോ എന്ന് നോക്കുന്നു
// (src/lib/new-orders.ts).
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it } from "vitest";
import { newOrders } from "./new-orders";

const id = (o: string) => o;

describe("പുതിയ order അറിയിപ്പ്", () => {
  it("screen തുറക്കുമ്പോൾ ഉള്ള order-കൾക്ക് അറിയിപ്പ് ഇല്ല", () => {
    expect(newOrders(null, ["a", "b"], id).fresh).toEqual([]);
  });

  it("പുതിയത് വന്നാൽ അത് മാത്രം അറിയിക്കുന്നു", () => {
    const { seen } = newOrders(null, ["a"], id);
    expect(newOrders(seen, ["a", "b"], id).fresh).toEqual(["b"]);
  });

  it("ഒന്ന് പോയ അതേ സമയം മറ്റൊന്ന് വന്നാലും അറിയിക്കുന്നു (എണ്ണം മാറുന്നില്ല)", () => {
    const { seen } = newOrders(null, ["a"], id);
    expect(newOrders(seen, ["b"], id).fresh).toEqual(["b"]);
  });

  it("ഒരേ order രണ്ടുതവണ അറിയിക്കില്ല", () => {
    const first = newOrders(new Set<string>(), ["a"], id);
    const gone = newOrders(first.seen, [], id);
    expect(first.fresh).toEqual(["a"]);
    expect(newOrders(gone.seen, ["a"], id).fresh).toEqual([]);
  });
});
