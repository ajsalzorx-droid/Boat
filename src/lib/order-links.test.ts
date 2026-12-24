// ഈ file: ഓർഡറും അതിന്റെ ഡെലിവറി / ബുക്കിംഗും ഒരുമിച്ച് മാറുന്നുണ്ടോ എന്ന് നോക്കുന്നു (src/lib/order-links.ts).
// - ഡെലിവറി / ബുക്കിംഗ് കഴിഞ്ഞാൽ കിച്ചൺ തീർത്ത ഭക്ഷണം Completed ആകണം (റവന്യൂ)
// - ഡാഷ്ബോർഡിൽ ഓർഡർ cancel ചെയ്താൽ ഡെലിവറി / ബുക്കിംഗും cancel ആകണം
// ശരിക്കുള്ള database തൊടുന്നില്ല.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ getDb: async () => ({}) }));
import { cancelOrderAndParent, completeServedOrders } from "./order-links";

type Row = Record<string, unknown> & { _id: string };
const matches = (row: Row, q: Record<string, unknown>) =>
  Object.entries(q).every(([k, v]) => {
    const has = row[k] ?? null;
    if (v === null || typeof v !== "object") return has === v;
    const c = v as { $in?: unknown[]; $ne?: unknown };
    if (!("$in" in c) && !("$ne" in c)) throw new Error(`unknown filter on ${k}`);
    return (!("$in" in c) || c.$in!.includes(has)) && (!("$ne" in c) || has !== c.$ne);
  });
// ഓർമ്മയിൽ മാത്രമുള്ള ചെറിയ database
function dbWith(data: Record<string, Row[]>) {
  const collection = (name: string) => {
    const rows = (data[name] ??= []);
    const set = (r: Row, u: { $set?: object; $unset?: object }) => {
      Object.assign(r, u.$set);
      for (const k of Object.keys(u.$unset ?? {})) delete r[k];
    };
    return {
      find: (q: Record<string, unknown>) => ({ toArray: async () => rows.filter((r) => matches(r, q)).map((r) => ({ ...r })) }),
      findOne: async (q: Record<string, unknown>) => { const r = rows.find((x) => matches(x, q)); return r ? { ...r } : null; },
      findOneAndUpdate: async (q: Record<string, unknown>, u: object) => { const r = rows.find((x) => matches(x, q)); if (!r) return null; const old = { ...r }; set(r, u); return old; },
      updateOne: async (q: Record<string, unknown>, u: object) => { const r = rows.find((x) => matches(x, q)); if (r) set(r, u); },
      updateMany: async (q: Record<string, unknown>, u: object) => rows.filter((r) => matches(r, q)).forEach((r) => set(r, u)),
    };
  };
  return { collection } as unknown as Db;
}

const delivery = (extra: object = {}) => ({
  orders: [{ _id: "delivery-d1", source: "delivery", delivery_id: "d1", status: "pending", total: 120 }] as Row[],
  deliveries: [{ _id: "d1", status: "confirmed", ...extra }] as Row[],
  kitchen: [{ _id: "delivery-d1", status: "done" }] as Row[],
});
const booking = (kitchen = "waiting") => ({
  orders: [{ _id: "booking-b1", source: "booking", booking_id: "b1", status: "pending" }] as Row[],
  bookings: [{ _id: "b1", status: "confirmed", table: "in-3" }] as Row[],
  kitchen: [{ _id: "booking-b1", status: kitchen }] as Row[],
  restaurant_tables: [{ _id: "in-3", status: "reserved", reserved_by: "b1" }] as Row[],
});

describe("കഴിഞ്ഞ ഓർഡർ റവന്യൂവിൽ", () => {
  it("Delivered ആയ ഡെലിവറിയുടെ ഓർഡർ Completed ആകുന്നു", async () => {
    const data = delivery();
    await completeServedOrders(dbWith(data), { delivery_id: "d1" });
    expect(data.orders[0].status).toBe("completed");
    expect(data.orders[0].completed_at).toBeInstanceOf(Date);
  });

  it("ബുക്കിംഗ് കഴിഞ്ഞാൽ കിച്ചൺ തീർത്തത് മാത്രം; മറ്റൊരാളുടെയും cancel ചെയ്തതും മാറില്ല", async () => {
    const data = booking("done");
    data.orders.push(
      { _id: "t1", booking_id: "b1", status: "pending" },
      { _id: "t2", booking_id: "b1", status: "cancelled" },
      { _id: "t3", booking_id: "b2", status: "pending" }
    );
    data.kitchen.push({ _id: "t1", status: "cooking" }, { _id: "t2", status: "done" }, { _id: "t3", status: "done" });
    await completeServedOrders(dbWith(data), { booking_id: "b1" });
    expect(data.orders.map((o) => o.status)).toEqual(["completed", "pending", "cancelled", "pending"]);
  });

  it("കിച്ചൺ സ്ക്രീനിലേക്ക് മാറ്റാത്ത ടേബിൾ ഓർഡറും ബുക്കിംഗ് കഴിഞ്ഞാൽ Completed ആകുന്നു", async () => {
    const data = booking("done");
    data.orders.push({ _id: "t1", booking_id: "b1", status: "pending" });
    await completeServedOrders(dbWith(data), { booking_id: "b1" });
    expect(data.orders[1].status).toBe("completed");
  });
});

describe("ഡാഷ്ബോർഡിൽ cancel", () => {
  it("ഡെലിവറിയും കാരണത്തോടെ cancel ആകുന്നു", async () => {
    const data = delivery();
    const res = await cancelOrderAndParent(dbWith(data), "delivery-d1", "Closed");
    expect(res.ok && res.parent?.collection).toBe("deliveries");
    expect(data.orders[0].status).toBe("cancelled");
    expect(data.deliveries[0]).toMatchObject({ status: "cancelled", cancel_reason: "Closed" });
  });

  it("Delivered ആയത് cancel ചെയ്യാൻ പറ്റില്ല, ഒന്നും മാറില്ല", async () => {
    const data = delivery({ complete_notified_at: new Date() });
    expect((await cancelOrderAndParent(dbWith(data), "delivery-d1", null)).ok).toBe(false);
    expect(data.orders[0].status).toBe("pending");
    expect(data.deliveries[0].status).toBe("confirmed");
  });

  it("ബുക്കിംഗും cancel ആകുന്നു, കിച്ചണിൽ നിന്ന് പോകുന്നു, ടേബിൾ ഒഴിയുന്നു", async () => {
    const data = booking();
    const res = await cancelOrderAndParent(dbWith(data), "booking-b1", null);
    expect(res.ok && res.parent?.collection).toBe("bookings");
    expect([data.bookings[0].status, data.kitchen[0].status, data.restaurant_tables[0].status]).toEqual(["cancelled", "cancelled", "available"]);
  });

  it("ഗസ്റ്റ് ടേബിളിൽ വേറെ ഓർഡർ ചെയ്തിട്ടുണ്ടെങ്കിൽ ബുക്കിംഗ് മാറില്ല", async () => {
    const data = booking();
    data.orders.push({ _id: "t1", booking_id: "b1", status: "pending" });
    const res = await cancelOrderAndParent(dbWith(data), "booking-b1", null);
    expect(res.ok && res.parent).toBe(null);
    expect(data.bookings[0].status).toBe("confirmed");
  });

  it("ടേബിളിൽ നിന്നുള്ള ഓർഡർ cancel ചെയ്താൽ ബുക്കിംഗ് മാറില്ല", async () => {
    const data = booking();
    data.orders.push({ _id: "t1", booking_id: "b1", status: "pending" });
    await cancelOrderAndParent(dbWith(data), "t1", null);
    expect(data.orders.map((o) => o.status)).toEqual(["pending", "cancelled"]);
    expect(data.bookings[0].status).toBe("confirmed");
  });

  it("Pending അല്ലാത്തത് cancel ആകില്ല", async () => {
    const data = delivery();
    data.orders[0].status = "completed";
    expect((await cancelOrderAndParent(dbWith(data), "delivery-d1", null)).ok).toBe(false);
    expect(data.deliveries[0].status).toBe("confirmed");
  });
});
