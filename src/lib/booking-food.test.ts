// ഈ file: food ഇല്ലാതെ table മാത്രം book ചെയ്ത customer പിന്നീട് My Orders-ൽ നിന്ന് food order
// ചെയ്യുമ്പോൾ അത് ആ booking-ന്റെ കീഴിൽ തന്നെ പോകുന്നുണ്ടോ എന്ന് നോക്കുന്നു.
// ശരിക്കുള്ള database തൊടുന്നില്ല.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { beforeEach, describe, expect, it, vi } from "vitest";

type Doc = Record<string, unknown> & { _id: string };
const state = vi.hoisted(() => ({ phone: "971501234567" as string | null, bookings: [] as Doc[], orders: [] as Doc[], failOrders: false }));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/rate-limit", () => ({ clientIp: async () => "x", hit: async () => false, looksLikeBot: () => false }));
vi.mock("@/lib/phone-verify", () => ({ verifiedPhone: async () => state.phone, VERIFY_FIRST: "verify" }));
vi.mock("@/lib/whatsapp-api", () => ({}));
vi.mock("@/lib/seo-data", () => ({}));
vi.mock("@/lib/fresh-catch-data", () => ({}));
vi.mock("@/lib/order-pricing", () => ({ priceLines: async () => ({ ok: true, items: [{ name: "King Crab", quantity: 1, price: 310 }], total: 310 }) }));
vi.mock("@/lib/mongodb", () => ({
  newId: () => "new-order",
  getDb: async () => ({
    collection: (name: "bookings" | "orders") => ({
      findOne: async (q: { _id: string }) => state[name].find((d) => d._id === q._id) ?? null,
      insertOne: async (d: Doc) => void state[name].push(d),
      updateOne: async (q: { _id: string; status?: string; $or?: unknown }, u: { $set: object; $setOnInsert?: object }) => {
        if (name === "orders") {
          if (state.failOrders) throw new Error("down");
          state.orders.push({ _id: q._id, ...u.$set, ...u.$setOnInsert });
          return { modifiedCount: 1 };
        }
        const d = state.bookings.find((x) => x._id === q._id && (!q.status || x.status === q.status) && (!q.$or || !(x.items as unknown[] | null)?.length));
        if (d) Object.assign(d, u.$set);
        return { modifiedCount: d ? 1 : 0 };
      },
    }),
  }),
}));

import { placeBookingOrder } from "@/app/menu/actions";
import { bookingFood } from "./bookings";
import { scannedTable } from "./table-qr";

const LINES = [{ id: "crab", quantity: 1 }];
const visit = { date: "2026-12-28", time: "13:00" }; // Dubai 1 PM = 09:00 UTC
const dubai = (hhmm: string) => Date.parse(`2026-12-28T${hhmm}:00+04:00`);
const booking = { type: "table", status: "confirmed", table: "in-3", ...visit, items: null };
const send = (table = "in-3") => placeBookingOrder("b1", table, LINES);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(dubai("09:00"));
  Object.assign(state, { phone: "971501234567", orders: [], failOrders: false, bookings: [{ _id: "b1", name: "Sam", phone: "+971 50 123 4567", ...booking }] });
});

describe("bookingFood", () => {
  it("visit-ന് മുമ്പ് pre-order, visit സമയത്ത് table order", () => {
    expect(bookingFood(booking, dubai("09:00"))).toBe("before");
    expect(bookingFood({ ...booking, status: "new" }, dubai("09:00"))).toBe("before");
    expect(bookingFood(booking, dubai("12:30"))).toBe("now");
    expect(bookingFood(booking, dubai("14:00"))).toBe("now");
  });
  it("pre-order ഉണ്ടെങ്കിൽ, cancel ആയാൽ, visit കഴിഞ്ഞാൽ, table ഇല്ലെങ്കിൽ: ഇല്ല", () => {
    expect(bookingFood({ ...booking, items: [{}] }, dubai("09:00"))).toBeNull();
    expect(bookingFood({ ...booking, status: "cancelled" }, dubai("09:00"))).toBeNull();
    expect(bookingFood(booking, dubai("18:00"))).toBeNull();
    expect(bookingFood({ ...booking, table: "any" }, dubai("09:00"))).toBeNull();
  });
});

describe("placeBookingOrder", () => {
  it("visit-ന് മുമ്പ്: booking-ൽ food ചേരുന്നു, order-ൽ visit സമയം ഉണ്ട്", async () => {
    expect(await send()).toEqual({ ok: true });
    expect(state.bookings[0]).toMatchObject({ items_total: 310, items: [{ name: "King Crab" }] });
    expect(state.orders).toHaveLength(1);
    expect(state.orders[0]).toMatchObject({ _id: "booking-b1", booking_id: "b1", table: "Inside 3", source: "booking", booking_time: "1:00 PM", added_later: true });
  });
  it("Confirm ചെയ്യാത്ത booking: food booking-ൽ മാത്രം, order ഇപ്പോൾ ഇല്ല", async () => {
    state.bookings[0].status = "new";
    expect(await send()).toEqual({ ok: true });
    expect(state.bookings[0].items_total).toBe(310);
    expect(state.orders).toEqual([]);
  });
  it("visit സമയത്ത്: ആ table-ന്റെ order, ഈ booking-ന്റെ കീഴിൽ", async () => {
    vi.setSystemTime(dubai("13:10"));
    expect(await send()).toEqual({ ok: true });
    expect(state.orders[0]).toMatchObject({ booking_id: "b1", table: "in-3", name: "Sam", total: 310 });
    expect(state.bookings[0].items).toBeNull();
  });
  it("രണ്ട് തവണ tap ചെയ്താലും food ഒരിക്കൽ മാത്രം", async () => {
    const both = await Promise.all([send(), send()]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(state.orders).toHaveLength(1);
  });
  it("വേറൊരാളുടെ booking-ലോ, number verify ചെയ്യാതെയോ പറ്റില്ല", async () => {
    for (const phone of ["971509999999", null]) {
      state.phone = phone;
      expect((await send()).ok).toBe(false);
    }
    expect(state.orders).toEqual([]);
    expect(state.bookings[0].items).toBeNull();
  });
  it("ഈ booking-ന്റെ അല്ലാത്ത table കൊടുത്താലും booking-ന്റെ table തന്നെ", async () => {
    vi.setSystemTime(dubai("13:10"));
    await send("out-9");
    expect(state.orders[0].table).toBe("in-3");
  });
  it("order save ആയില്ലെങ്കിൽ booking പഴയപടി, വീണ്ടും ശ്രമിക്കാം", async () => {
    state.failOrders = true;
    expect((await send()).ok).toBe(false);
    expect(state.bookings[0].items).toBeNull();
    state.failOrders = false;
    expect(await send()).toEqual({ ok: true });
  });
});

describe("scannedTable", () => {
  it("booking-ന്റെ table: id, പേര്, പഴയ number code", () => {
    for (const t of ["in-3", "Inside%203", "3"]) expect(scannedTable(`https://boatseafood.com/menu?table=${t}`, "in-3")).toEqual({ table: "in-3" });
    expect(scannedTable("https://boatseafood.com/menu?table=in-4", "in-3,in-4")).toEqual({ table: "in-4" });
  });
  it("വേറെ table-ന്റെ code തിരിച്ചറിയുന്നു; മറ്റ് QR code-കൾ എടുക്കില്ല", () => {
    expect(scannedTable("https://boatseafood.com/menu?table=out-5", "in-3")).toEqual({ other: "Outside 5" });
    for (const t of ["hello", "https://example.com/pay?table=in-3", "https://boatseafood.com/menu", "javascript:alert(1)"]) expect(scannedTable(t, "in-3")).toBeNull();
  });
});
