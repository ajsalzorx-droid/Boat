// ഈ file: Table Order വഴി desk എടുക്കുന്ന order ശരിയായ booking-ന്റെ കീഴിൽ പോകുന്നുണ്ടോ, Table Booking
// card-ൽ കാണുന്നുണ്ടോ, WhatsApp message ആ booking-ന്റെ number-ലേക്ക് പോകുന്നുണ്ടോ എന്ന് നോക്കുന്നു.
// ശരിക്കുള്ള database-ഉം WhatsApp-ഉം തൊടുന്നില്ല.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { beforeEach, describe, expect, it, vi } from "vitest";

type Doc = Record<string, unknown> & { _id: string };
const store = vi.hoisted(() => ({ data: {} as Record<string, Doc[]>, sent: [] as { phone: string; text: string }[], n: 0 }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, updateTag: () => {}, unstable_cache: (f: unknown) => f }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Map() }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/auth", () => ({
  AuthError: class extends Error {},
  verifyAdmin: async () => {},
  verifyStaff: async () => ({ db: await (await import("@/lib/mongodb")).getDb(), user: { role: "admin", email: "a@b.c" } }),
}));
vi.mock("@/lib/order-pricing", () => ({ priceLines: async () => ({ ok: true, items: [{ name: "King Crab", quantity: 1, price: 310 }], total: 310 }) }));
vi.mock("@/lib/whatsapp-api", () => ({
  whatsappChatReady: () => true,
  whatsappApiReady: () => true,
  sendText: async (phone: string, text: string) => (store.sent.push({ phone, text }), { ok: true }),
}));
vi.mock("@/lib/mongodb", () => {
  // MongoDB-യുടെ ഇവിടെ വേണ്ട ഭാഗം മാത്രം
  const test = (v: unknown, c: unknown): boolean => {
    if (c && typeof c === "object" && !(c instanceof Date))
      return Object.entries(c).every(([op, x]) =>
        op === "$in" ? (x as unknown[]).includes(v ?? null) : op === "$nin" ? !(x as unknown[]).includes(v ?? null) : op === "$ne" ? v !== x : op === "$size" ? Array.isArray(v) && v.length === x : false,
      );
    return (v ?? null) === c;
  };
  const match = (d: Doc, q: Record<string, unknown>): boolean => Object.entries(q).every(([k, c]) => (k === "$or" ? (c as Record<string, unknown>[]).some((x) => match(d, x)) : test(d[k], c)));
  const collection = (name: string) => {
    const rows = (store.data[name] ??= []);
    const cursor = (list: Doc[]) => {
      const c = { sort: () => c, skip: () => c, limit: () => c, toArray: async () => list };
      return c;
    };
    return {
      find: (q = {}) => cursor(rows.filter((d) => match(d, q))),
      findOne: async (q: Record<string, unknown>) => rows.find((d) => match(d, q)) ?? null,
      countDocuments: async (q: Record<string, unknown>) => rows.filter((d) => match(d, q)).length,
      aggregate: () => cursor([]),
      insertOne: async (d: Doc) => void rows.push(d),
      replaceOne: async (q: { _id: string }, d: object) => void rows.push({ ...d, _id: q._id }),
      updateOne: async (q: Record<string, unknown>, u: { $set?: object; $setOnInsert?: object }, o?: { upsert?: boolean }) => {
        let d = rows.find((x) => match(x, q));
        if (!d && o?.upsert) rows.push((d = { _id: String(q._id), ...u.$setOnInsert }));
        if (d) Object.assign(d, u.$set);
        return { modifiedCount: d ? 1 : 0 };
      },
    };
  };
  return { getDb: async () => ({ collection }), newId: () => `new-${++store.n}`, toPlain: (d: Doc) => ({ ...d, id: d._id }) };
});

import { listBookings, notifyCookingStarted, notifySentToKitchen, placeTableOrder, tableOrderSetup } from "@/app/admin/actions";
import { getDb } from "@/lib/mongodb";
import { bookingsByTable } from "./tables-data";

const dubai = (hhmm: string) => vi.setSystemTime(Date.parse(`2026-12-28T${hhmm}:00+04:00`));
const LINES = [{ id: "crab", quantity: 1 }];
const card = async () => {
  const res = await listBookings(0, 9, "all", "confirmed");
  if (!res.ok || !res.data) throw new Error(JSON.stringify(res));
  return res.data.bookings[0];
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  dubai("09:00");
  store.sent = [];
  store.data = {
    restaurant_tables: [{ _id: "in-7", area: "inside", number: 7, status: "available" }],
    bookings: [{ _id: "b1", type: "table", status: "confirmed", name: "Sam", phone: "+971 50 123 4567", guests: 2, table: "in-7", date: "2026-12-28", time: "13:30", items: null }],
  };
});

describe("Table Order -> Table Booking", () => {
  it("ഇന്ന് പിന്നീടുള്ള booking-ഉം Table Order-ൽ കാണിക്കുന്നു; തനിയെ തിരഞ്ഞെടുക്കില്ല", async () => {
    expect((await bookingsByTable(await getDb()))["in-7"]).toEqual([{ id: "b1", name: "Sam", time: "13:30", seated: false }]);
    dubai("13:40");
    expect((await bookingsByTable(await getDb()))["in-7"][0].seated).toBe(true);
    dubai("18:00");
    expect(await bookingsByTable(await getDb())).toEqual({});
    expect(typeof tableOrderSetup).toBe("function");
  });

  it("visit-ന് മുമ്പ് എടുത്ത order booking-ന്റെ pre-order ആകുന്നു, kitchen-ലും എത്തുന്നു", async () => {
    expect((await placeTableOrder("in-7", LINES, "b1")).ok).toBe(true);
    const b = await card();
    expect(b).toMatchObject({ items_total: 310, kitchen: { status: "waiting" }, table_orders: [] });
    expect(store.data.kitchen[0]).toMatchObject({ booking_time: "1:30 PM", table: "Inside 7" });
    expect((await notifySentToKitchen("booking-b1")).ok).toBe(true);
    expect(store.sent[0].phone).toBe("971501234567");
  });

  it("visit സമയത്തെ order card-ൽ വരുന്നു; രണ്ട് message-ഉം booking-ന്റെ number-ലേക്ക്", async () => {
    dubai("13:40");
    expect((await placeTableOrder("in-7", LINES, "b1")).ok).toBe(true);
    const o = (await card()).table_orders![0];
    expect(o).toMatchObject({ total: 310, kitchen: { status: "waiting", in_kitchen_notified_at: null } });
    expect((await notifySentToKitchen(o.id)).ok).toBe(true);
    store.data.kitchen[0].status = "cooking";
    expect((await notifyCookingStarted(o.id, 30)).ok).toBe(true);
    expect(store.sent.map((s) => s.phone)).toEqual(["971501234567", "971501234567"]);
    const after = (await card()).table_orders![0].kitchen!;
    expect(after.in_kitchen_notified_at && after.customer_notified_at).toBeTruthy();
  });

  it("booking ഇല്ലാത്ത guest-ന്റെ order booking-ൽ ചേരില്ല", async () => {
    dubai("13:40");
    expect((await placeTableOrder("in-7", LINES, null)).ok).toBe(true);
    expect((await card()).table_orders).toEqual([]);
  });

  it("cancel ആയ booking-ലേക്കോ വേറെ booking-ലേക്കോ order പോകില്ല", async () => {
    store.data.bookings[0].status = "cancelled";
    expect((await placeTableOrder("in-7", LINES, "b1")).ok).toBe(false);
    expect((await placeTableOrder("in-7", LINES, "nope")).ok).toBe(false);
    expect(store.data.orders ?? []).toEqual([]);
  });
});
