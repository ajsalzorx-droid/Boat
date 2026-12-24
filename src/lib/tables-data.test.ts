// ഈ file: 4 മണിയുടെ booking 4:30-ന് Completed ആക്കിയാൽ അതേ table പുതിയ ആൾക്ക് കിട്ടുമോ എന്ന് നോക്കുന്നു
// (tablesTaken, src/lib/tables-data.ts). ശരിക്കുള്ള database തൊടുന്നില്ല.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ getDb: async () => ({}) }));
import { ANY_TABLE, clockOn, currentSlot, daySlots, timeSlots, visitAt } from "./bookings";
import { tableHolders, tablesTaken } from "./tables-data";

const DAY = "2026-12-25";
const dbWith = (rows: { _id: string; table: string; time: string; status: string; name?: string; guests?: number }[]) =>
  ({ collection: () => ({ find: (q: { status: { $in: string[] } }) => ({ toArray: async () => rows.filter((r) => q.status.$in.includes(r.status)) }) }) }) as unknown as Db;
const at = (time: string) => visitAt(DAY, time).getTime(); // ആ ദിവസം Dubai-യിലെ ഈ സമയം
const four = (status: string) => dbWith([{ _id: "a", table: "in-3", time: "16:00", status }]);

describe("4 PM booking", () => {
  it("Completed ആക്കിയാൽ ആ table എല്ലാ സമയത്തും free", async () => {
    for (const time of ["16:00", "16:30", "17:00"]) expect(await tablesTaken(four("completed"), DAY, time)).toEqual([]);
  });

  const free = async (status: string, time: string, now: number) => (await tablesTaken(four(status), DAY, time, undefined, now)).length === 0;

  it("Guest വരുന്നതിന് മുമ്പ്: 4:00, 4:30 അടഞ്ഞിരിക്കും; 5:00 free", async () => {
    expect(await free("confirmed", "16:00", at("14:00"))).toBe(false);
    expect(await free("confirmed", "16:30", at("14:00"))).toBe(false);
    expect(await free("confirmed", "17:00", at("14:00"))).toBe(true);
  });

  it("5:20 ആയിട്ടും clear ചെയ്തിട്ടില്ല: 5:00, 5:30, 6:00 കിട്ടില്ല; 6:30, 8:00 കിട്ടും", async () => {
    for (const time of ["17:00", "17:30", "18:00"]) expect(await free("confirmed", time, at("17:20"))).toBe(false);
    for (const time of ["15:00", "18:30", "20:00"]) expect(await free("confirmed", time, at("17:20"))).toBe(true);
  });

  it("5:20-ന് clear ചെയ്താൽ (Completed) ഉടനെ free", async () => {
    for (const time of ["17:00", "17:30", "18:00"]) expect(await free("completed", time, at("17:20"))).toBe(true);
  });

  it("Confirm ചെയ്യാത്ത booking 1 മണിക്കൂർ മാത്രം; clear ചെയ്യാൻ മറന്നാൽ 4 മണിക്കൂർ കഴിഞ്ഞ് തനിയെ free", async () => {
    expect(await free("new", "17:30", at("17:20"))).toBe(true);
    expect(await free("confirmed", "20:00", at("19:59"))).toBe(false);
    expect(await free("confirmed", "20:00", at("20:00"))).toBe(true);
  });

  it("4:30-ന് website-ൽ നോക്കുന്ന പുതിയ ആൾക്ക് ആദ്യം കിട്ടുന്ന സമയം 5:00 (30 മിനിറ്റ് മുൻകൂട്ടി)", () => {
    expect(timeSlots("11:00", "01:00", DAY, visitAt(DAY, "16:30").getTime())[0]).toBe("17:00");
    expect(timeSlots("11:00", "01:00", DAY, visitAt(DAY, "16:31").getTime())[0]).toBe("17:30");
  });
});

// Table Booking -> View tables (admin, reception)
describe("View tables", () => {
  it("ആരാണ് book ചെയ്തത് എന്ന് കാണിക്കുന്നു; website-ലെ അതേ tables (tablesTaken)", async () => {
    const rows = [
      { _id: "a", name: "Sam", guests: 2, table: "in-3,in-4", time: "16:00", status: "confirmed" },
      { _id: "b", name: "Ann", guests: 4, table: "in-5", time: "19:00", status: "new" },
      { _id: "c", name: "Old", guests: 4, table: "in-6", time: "16:00", status: "completed" },
      { _id: "d", name: "Any", guests: 4, table: ANY_TABLE, time: "16:30", status: "new" },
    ];
    const { byTable, noTable } = await tableHolders(dbWith(rows), DAY, "16:30", at("14:00"));
    const sam = [{ id: "a", name: "Sam", time: "16:00", guests: 2, tables: "in-3,in-4", here: false }];
    expect(byTable).toEqual({ "in-3": sam, "in-4": sam });
    expect(noTable).toBe(1); // table തിരഞ്ഞെടുക്കാത്ത booking
    expect(Object.keys(byTable)).toEqual(await tablesTaken(dbWith(rows.slice(0, 3)), DAY, "16:30", undefined, at("14:00")));
  });

  it("5:20: 4 മണിയുടെ guest ഇപ്പോഴും ഉണ്ട് (Clear table കാണിക്കും); 5:30-ന്റെ guest-ഉം അതേ table-ൽ കാണാം", async () => {
    const rows = [
      { _id: "a", name: "Sam", guests: 2, table: "in-3", time: "16:00", status: "confirmed" },
      { _id: "b", name: "Ann", guests: 4, table: "in-3", time: "17:30", status: "confirmed" },
    ];
    const { byTable } = await tableHolders(dbWith(rows), DAY, "17:00", at("17:20"));
    expect(byTable["in-3"].map((b) => [b.name, b.here])).toEqual([["Sam", true], ["Ann", false]]);
  });

  it("തുറക്കുമ്പോൾ ഇപ്പോഴത്തെ സമയം; അർദ്ധരാത്രി കഴിഞ്ഞാൽ തലേന്നത്തെ തീയതി", () => {
    const slotAt = (date: string, time: string) => currentSlot("11:00", "01:00", visitAt(date, time).getTime());
    expect(slotAt(DAY, "16:40")).toEqual({ date: DAY, time: "16:30" });
    expect(slotAt(DAY, "09:00")).toEqual({ date: DAY, time: "11:00" }); // തുറക്കുന്നതിന് മുമ്പ്
    expect(slotAt(DAY, "24:40")).toEqual({ date: DAY, time: "24:30" }); // രാത്രി 12:40
    expect(slotAt(DAY, "25:30")).toEqual({ date: "2026-12-26", time: "11:00" }); // അടച്ചതിന് ശേഷം
    expect(currentSlot("11:00", "23:00", visitAt(DAY, "23:40").getTime())).toEqual({ date: DAY, time: "23:00" });
  });

  it("1 മണിക്ക് നോക്കുമ്പോൾ 2-നും 4-നും ഉള്ള booking 'later'-ൽ കാണാം; 1:01 മുതൽ 2 മണിയുടേത് Booked", async () => {
    const rows = [
      { _id: "a", name: "Four", guests: 2, table: "in-3", time: "16:00", status: "confirmed" },
      { _id: "b", name: "Two", guests: 2, table: "in-3", time: "14:00", status: "confirmed" },
      { _id: "c", name: "Any", guests: 2, table: ANY_TABLE, time: "20:00", status: "new" },
      { _id: "d", name: "Gone", guests: 2, table: "in-4", time: "11:30", status: "new" },
    ];
    const see = async (time: string) => {
      const r = await tableHolders(dbWith(rows), DAY, time, at(time));
      return { held: (r.byTable["in-3"] ?? []).map((b) => b.name), later: (r.later["in-3"] ?? []).map((b) => b.name), count: r.laterCount, gone: r.later["in-4"] };
    };
    expect(await see("13:00")).toEqual({ held: [], later: ["Two", "Four"], count: 3, gone: undefined });
    expect(await see("13:01")).toEqual({ held: ["Two"], later: ["Four"], count: 2, gone: undefined });
  });

  it("ഇപ്പോഴത്തെ കൃത്യമായ മിനിറ്റ്; അർദ്ധരാത്രി കഴിഞ്ഞും, തുറക്കുന്നതിന് മുമ്പും", () => {
    const clock = (time: string) => {
      const now = visitAt(DAY, time).getTime();
      return clockOn(currentSlot("11:00", "01:00", now), now);
    };
    expect([clock("13:29"), clock("24:40"), clock("09:00")]).toEqual(["13:29", "24:40", "11:00"]);
  });

  it("കഴിഞ്ഞ സമയങ്ങളും നോക്കാം", () => {
    const slots = daySlots("11:00", "01:00", DAY);
    expect([slots[0], slots.at(-1)]).toEqual(["11:00", "25:00"]);
  });
});
