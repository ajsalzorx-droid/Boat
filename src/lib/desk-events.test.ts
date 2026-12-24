import { describe, expect, it } from "vitest";
import { deskHref, weighedEvent } from "./desk-events";

// ഈ file: weight taker മീൻ തൂക്കി confirm ചെയ്യുമ്പോൾ reception-ൽ (admin-ലും) വരുന്ന അറിയിപ്പ്
// ശരിയാണോ എന്ന് നോക്കുന്നു (src/lib/desk-events.ts).
//
// എങ്ങനെ run ചെയ്യാം: npm test

const WEIGHED = new Date("2026-12-24T08:00:00.000Z");
const booking = { _id: "b1", name: "Sam", status: "confirmed", date: "2026-12-25", time: "19:00", fresh_catch: { weighed_at: WEIGHED } };

describe("weighedEvent", () => {
  it("തൂക്കിയ booking-ന് അറിയിപ്പ് വരുന്നു, Confirmed tab തുറക്കുന്ന link-ഓടെ", () => {
    const e = weighedEvent(booking, "booking")!;
    expect(e).toMatchObject({ key: "booking:b1:weighed", kind: "weighed", name: "Sam", at: WEIGHED.toISOString(), href: "/admin/bookings?show=confirmed" });
    expect(e.detail).toContain("7:00 PM");
  });

  it("take away-ക്ക് Take Away പേജ്", () => {
    const e = weighedEvent({ _id: "d1", name: "Sam", status: "confirmed", fresh_catch: { weighed_at: WEIGHED } }, "delivery")!;
    expect(e.href).toBe("/admin/take-away?show=confirmed");
  });

  it("പുതിയ booking-ന്റെ അറിയിപ്പിൽ നിന്ന് വേറെ key (അല്ലെങ്കിൽ ശബ്ദം വരില്ല)", () => {
    expect(weighedEvent(booking, "booking")!.key).not.toBe("booking:b1");
  });

  it("തൂക്കാത്തതിനും cancel ആയതിനും അറിയിപ്പില്ല", () => {
    expect(weighedEvent({ ...booking, fresh_catch: { weighed_at: null } }, "booking")).toBeNull();
    expect(weighedEvent({ ...booking, fresh_catch: null }, "booking")).toBeNull();
    expect(weighedEvent({ ...booking, status: "cancelled" }, "booking")).toBeNull();
  });
});

describe("deskHref", () => {
  it("reception-ന്റെ സ്വന്തം പേജിലേക്ക്, അതേ tab-ഓടെ", () => {
    expect(deskHref("/admin/bookings?show=confirmed")).toBe("/reception/bookings?show=confirmed");
    expect(deskHref("/admin/take-away?show=confirmed")).toBe("/reception/take-away?show=confirmed");
  });
  it("പഴയ link-കൾ മാറിയിട്ടില്ല; reception-ന് ഇല്ലാത്ത പേജ് dashboard-ലേക്ക്", () => {
    expect(deskHref("/admin/bookings")).toBe("/reception/bookings");
    expect(deskHref("/admin/deliveries")).toBe("/reception/deliveries");
    expect(deskHref("/admin")).toBe("/reception");
    expect(deskHref("/admin/game-claims?code=ABC")).toBe("/reception");
  });
});
