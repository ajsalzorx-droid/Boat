// ഈ file: Booking form-ൽ table select ചെയ്യുന്ന ഭാഗം (src/app/book/TablePicker.tsx,
// BookingForm.tsx) ഉപയോഗിക്കുന്ന helper functions (src/lib/bookings.ts) test ചെയ്യുന്നു.
//
// ഒരു booking-ൽ ഒന്നിലധികം tables എടുക്കാം. അവ comma ഇട്ട് ഒറ്റ text ആയി save ചെയ്യുന്നു:
// ഉദാ: "in-3,in-4" = Inside 3, Inside 4. ഈ text ശരിയായി പിരിക്കുന്നതും ചേർക്കുന്നതും
// ആളുകൾക്ക് വായിക്കാവുന്ന പേരാക്കുന്നതും seats കൂട്ടുന്നതും ആണ് ഇവിടെ നോക്കുന്നത്.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it } from "vitest";
import { ANY_TABLE, bookingSeated, canOrderAtTable, checkBooking, tablesOn, timeSlots, visitAt, clashes, shownTableStatus, SLOT_MINUTES, TABLE_HOLD_MIN, MAX_TABLES_PER_BOOKING, TABLE_HOLDING_STATUSES, extraTable, joinTables, minGuests, seatsOf, tableChoiceProblem, tableIds, tableLabel, tablesFor, tooBigFor, type Table } from "./bookings";

// Test-നുള്ള ഒരു table ഉണ്ടാക്കുന്ന helper (default: available, 4 seats)
const table = (id: string, extra: Partial<Table> = {}): Table => ({
  id,
  area: id.startsWith("out") ? "outside" : "inside",
  number: Number(id.split("-")[1]),
  seats: 4,
  status: "available",
  ...extra,
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 1: tableIds(): save ചെയ്ത text-ൽ നിന്ന് table ids എടുക്കുന്നു
// "in-3,in-4" → ["in-3", "in-4"]. Space, ഒഴിഞ്ഞ ഭാഗം, ഒരേ table രണ്ട് തവണ എന്നിവ
// ശരിയായി ഒഴിവാക്കണം. അല്ലെങ്കിൽ ഒരു table രണ്ട് തവണ book ആകും.
// ─────────────────────────────────────────────────────────────────────────────
describe("tableIds", () => {
  it("splits the saved text into table ids", () => {
    expect(tableIds("in-3,in-4")).toEqual(["in-3", "in-4"]);
  });

  it("drops spaces, empty parts and repeats", () => {
    expect(tableIds(" in-3 , ,in-4,in-3 ")).toEqual(["in-3", "in-4"]);
  });

  it("gives an empty list for nothing chosen", () => {
    // Table ഒന്നും select ചെയ്തിട്ടില്ല: crash ആകാതെ ഒഴിഞ്ഞ list തരണം
    expect(tableIds("")).toEqual([]);
    expect(tableIds(null)).toEqual([]);
    expect(tableIds(undefined)).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 2: joinTables(): ids വീണ്ടും save ചെയ്യാനുള്ള text ആക്കുന്നു
// tableIds()-ന്റെ നേർ വിപരീതം. Table tap ചെയ്യുമ്പോൾ (toggleTable) ഇത് രണ്ടും ചേർന്നാണ്
// പ്രവർത്തിക്കുന്നത്: പിരിക്കുക → ഒരെണ്ണം കൂട്ടുക/മാറ്റുക → വീണ്ടും ചേർക്കുക.
// ─────────────────────────────────────────────────────────────────────────────
describe("joinTables", () => {
  it("joins ids with commas, and tableIds reads them back", () => {
    const ids = ["in-3", "out-7"];
    expect(joinTables(ids)).toBe("in-3,out-7");
    expect(tableIds(joinTables(ids))).toEqual(ids);
  });

  it("works like a table tap: add one, then take it off again", () => {
    // ആദ്യ tap: Inside 3 ചേർക്കുന്നു
    let chosen = joinTables([...tableIds(""), "in-3"]);
    expect(chosen).toBe("in-3");
    // രണ്ടാമത്തെ tap: Inside 4 കൂടി ചേർക്കുന്നു
    chosen = joinTables([...tableIds(chosen), "in-4"]);
    expect(chosen).toBe("in-3,in-4");
    // Inside 3 വീണ്ടും tap ചെയ്യുന്നു: അത് മാറ്റുന്നു
    chosen = joinTables(tableIds(chosen).filter((id) => id !== "in-3"));
    expect(chosen).toBe("in-4");
  });

  it("allows several tables for a big group, up to the limit", () => {
    // ഒരു booking-ൽ എത്ര tables വരെ എടുക്കാം എന്നതിന്റെ limit (ഇപ്പോൾ 6)
    expect(MAX_TABLES_PER_BOOKING).toBeGreaterThan(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 3: tableLabel(): customer-ന് കാണിക്കുന്ന പേര്
// "in-3" → "Inside 3". Booking form-ലെ "Chosen: Inside 5 + Inside 6" ഇതിൽ നിന്നാണ് വരുന്നത്.
// ─────────────────────────────────────────────────────────────────────────────
describe("tableLabel", () => {
  it("names inside and outside tables", () => {
    expect(tableLabel("in-3")).toBe("Inside 3");
    expect(tableLabel("out-12")).toBe("Outside 12");
  });

  it('joins several tables with " + "', () => {
    expect(tableLabel("in-5,in-6,in-7")).toBe("Inside 5 + Inside 6 + Inside 7");
  });

  it('says "Any table" when no table is chosen', () => {
    expect(tableLabel("")).toBe("Any table");
    expect(tableLabel(ANY_TABLE)).toBe("Any table");
  });

  it("keeps older saved names readable", () => {
    // പഴയ bookings "T5" എന്ന് save ചെയ്തിരുന്നു: അവയും വായിക്കാവുന്ന രീതിയിൽ കാണിക്കണം
    expect(tableLabel("T5")).toBe("Table T5");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 4: seatsOf(): select ചെയ്ത tables-ന്റെ ആകെ seats
// "Chosen: ... · 8 seats for 10 guests: please add a table" എന്ന message ഇതിൽ നിന്നാണ്.
// ഒരു table-ന് seats എണ്ണം ഇല്ലെങ്കിൽ ("Any size") null തരണം: അപ്പോൾ seats-നെ കുറിച്ച്
// warning കാണിക്കില്ല.
// ─────────────────────────────────────────────────────────────────────────────
describe("seatsOf", () => {
  it("adds up the seats of the chosen tables", () => {
    expect(seatsOf([table("in-3", { seats: 4 }), table("in-4", { seats: 6 })])).toBe(10);
  });

  it("gives null when one table takes any group size", () => {
    expect(seatsOf([table("in-3", { seats: 4 }), table("in-4", { seats: null })])).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 5: tablesFor(): group-ന് book ചെയ്യാവുന്ന tables
// Available ആയതും group-ന് മതിയായ seats ഉള്ളതും ആ സമയത്ത് വേറെ ആരും book
// ചെയ്യാത്തതുമായ tables മാത്രം.
// ─────────────────────────────────────────────────────────────────────────────
describe("tablesFor", () => {
  const all = [
    table("in-1", { seats: 2 }), // 4 പേർക്ക് ചെറുത്
    table("in-2", { seats: 4 }), // ശരി
    table("in-3", { seats: 6, status: "reserved" }), // admin reserved ആക്കി
    table("in-4", { seats: 4 }), // ഈ സമയത്ത് മറ്റൊരാൾ book ചെയ്തു
    table("out-1", { seats: null }), // ഏത് size-ഉം ശരി
  ];

  it("keeps free tables that fit the group and are not taken at that time", () => {
    const ids = tablesFor(all, 4, ["in-4"]).map((t) => t.id);
    expect(ids).toEqual(["in-2", "out-1"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Part 6: a big table is for a big group. A table takes a group that fills at least half of it:
// 10 seats = 5 to 10 guests, so 2 guests can't book a 10-seat table. With several tables, each
// one must be needed (2 guests can't take two 4-seat tables).
// ─────────────────────────────────────────────────────────────────────────────
describe("minGuests and tooBigFor", () => {
  it("needs at least half the seats", () => {
    expect(minGuests(10)).toBe(5);
    expect(minGuests(6)).toBe(3);
    expect(minGuests(5)).toBe(3);
    expect(minGuests(4)).toBe(2);
    expect(minGuests(2)).toBe(1);
    expect(minGuests(null)).toBe(1); // no seats set: any group
  });

  it("2 guests can't take a 10-seat table, 5 can", () => {
    expect(tooBigFor(table("in-5", { seats: 10 }), 2)).toBe(true);
    expect(tooBigFor(table("in-5", { seats: 10 }), 4)).toBe(true);
    expect(tooBigFor(table("in-5", { seats: 10 }), 5)).toBe(false);
    expect(tooBigFor(table("in-5", { seats: null }), 1)).toBe(false);
  });

  it("tablesFor leaves out tables too big for the group", () => {
    const all = [table("in-1", { seats: 2 }), table("in-2", { seats: 4 }), table("in-3", { seats: 10 }), table("out-1", { seats: null })];
    expect(tablesFor(all, 2).map((t) => t.id)).toEqual(["in-1", "in-2", "out-1"]);
    expect(tablesFor(all, 6).map((t) => t.id)).toEqual(["in-3", "out-1"]);
  });
});

describe("extraTable", () => {
  it("finds a table the group does not need", () => {
    expect(extraTable([table("in-1", { seats: 4 }), table("in-2", { seats: 4 })], 2)?.id).toBe("in-1");
    // 5 guests at 10 + 4: the 10 alone seats them, so the 4 is extra
    expect(extraTable([table("in-1", { seats: 10 }), table("in-2", { seats: 4 })], 5)?.id).toBe("in-2");
  });

  it("says the biggest extra table first", () => {
    expect(extraTable([table("in-1", { seats: 4 }), table("in-2", { seats: 10 })], 2)?.id).toBe("in-2");
  });

  it("is null when every table is needed", () => {
    expect(extraTable([table("in-1", { seats: 4 }), table("in-2", { seats: 4 })], 6)).toBeNull();
    expect(extraTable([table("in-1", { seats: 10 }), table("in-2", { seats: 10 })], 12)).toBeNull();
    expect(extraTable([table("in-1", { seats: 4 })], 1)).toBeNull();
  });
});

describe("tableChoiceProblem", () => {
  it("refuses a 10-seat table for 2 guests", () => {
    expect(tableChoiceProblem([table("in-5", { seats: 10 })], 2)).toBe("Inside 5 is for 5 to 10 guests. For 2 guests, please choose a smaller table.");
  });

  it("refuses a table more than needed", () => {
    expect(tableChoiceProblem([table("in-1", { seats: 4 }), table("in-2", { seats: 4 })], 3)).toBe("For 3 guests, Inside 1 is not needed. Please take it off.");
  });

  it("still asks for more seats when there are too few", () => {
    expect(tableChoiceProblem([table("in-1", { seats: 4 })], 6)).toBe("Inside 1 seats up to 4. For 6 guests, please add a table or choose a bigger one.");
  });

  it("is fine for a group that fits", () => {
    expect(tableChoiceProblem([table("in-5", { seats: 10 })], 5)).toBeNull();
    expect(tableChoiceProblem([table("in-1", { seats: 4 })], 2)).toBeNull();
    expect(tableChoiceProblem([table("in-1", { seats: 4 }), table("in-2", { seats: 6 })], 8)).toBeNull();
    expect(tableChoiceProblem([table("out-1", { seats: null })], 1)).toBeNull();
  });
});

// Visit കഴിഞ്ഞാൽ table അടുത്ത booking-ന് കിട്ടണം.
// ഒരു booking table പിടിച്ചുവെക്കുന്നത് അത് 'new' അല്ലെങ്കിൽ 'confirmed' ആയിരിക്കുമ്പോൾ മാത്രം.
// 'completed' (visit കഴിഞ്ഞു) ഉം 'cancelled' ഉം table വിട്ടുകൊടുക്കണം.
// tablesTaken (src/app/book/actions.ts) ഈ list ആണ് query-യിൽ ഉപയോഗിക്കുന്നത്.
describe("ഏത് booking status table പിടിച്ചുവെക്കും", () => {
  it("new ഉം confirmed ഉം മാത്രം table പിടിക്കുന്നു", () => {
    expect(TABLE_HOLDING_STATUSES).toEqual(["new", "confirmed"]);
  });

  it("completed table വിട്ടുകൊടുക്കുന്നു (ഇതാണ് അടുത്ത booking സാധ്യമാക്കുന്നത്)", () => {
    expect(TABLE_HOLDING_STATUSES).not.toContain("completed");
  });

  it("cancelled ഉം table വിട്ടുകൊടുക്കുന്നു", () => {
    expect(TABLE_HOLDING_STATUSES).not.toContain("cancelled");
  });
});

// Table-ൽ ഇരിക്കുന്ന guest-ന് സ്വന്തം phone-ൽ നിന്ന് ആ table-ന് against ആയി food order
// ചെയ്യാമോ എന്ന് canOrderAtTable തീരുമാനിക്കുന്നു (My Orders-ലെ "Order food at ..." button).
// Button കാണിക്കുന്ന അതേ window-ൽ ആണ് server ആ order-നെ ഈ booking-ന്റെ കീഴിൽ ചേർക്കുന്നത്
// (bookingAtTable, src/lib/tables-data.ts). അതുകൊണ്ട് ഈ രണ്ടും ഒരേ നിയമം ആയിരിക്കണം.
describe("canOrderAtTable", () => {
  // 2026-12-23 18:00 Dubai = 14:00 UTC
  const at = (hhmm: string) => Date.parse(`2026-12-23T${hhmm}:00.000Z`);
  const booking = { type: "table", status: "confirmed", table: "in-3", date: "2026-12-23", time: "18:00" };

  it("visit സമയത്ത് table id തിരികെ തരുന്നു", () => {
    expect(canOrderAtTable(booking, at("14:00"))).toBe("in-3");
  });

  it("confirm ചെയ്യാത്ത booking-ന് order ചെയ്യാൻ പറ്റില്ല", () => {
    expect(canOrderAtTable({ ...booking, status: "new" }, at("14:00"))).toBeNull();
    expect(canOrderAtTable({ ...booking, status: "completed" }, at("14:00"))).toBeNull();
  });

  it("വേറൊരു ദിവസത്തെ booking-ന് order ചെയ്യാൻ പറ്റില്ല", () => {
    expect(canOrderAtTable({ ...booking, date: "2026-12-24" }, at("14:00"))).toBeNull();
  });

  it("സമയം ഒരുപാട് അകലെ ആണെങ്കിൽ പറ്റില്ല (hold window-ന് പുറത്ത്)", () => {
    // 18:00-ലെ booking, ഇപ്പോൾ Dubai സമയം 10:00: 2 മണിക്കൂറിൽ കൂടുതൽ അകലെ
    expect(canOrderAtTable(booking, at("06:00"))).toBeNull();
  });

  it("fish preparation booking-ന് table order ഇല്ല", () => {
    expect(canOrderAtTable({ ...booking, type: "fish" }, at("14:00"))).toBeNull();
  });

  it("table ഉറപ്പിച്ചിട്ടില്ലെങ്കിൽ പറ്റില്ല", () => {
    expect(canOrderAtTable({ ...booking, table: null }, at("14:00"))).toBeNull();
    expect(canOrderAtTable({ ...booking, table: ANY_TABLE }, at("14:00"))).toBeNull();
  });

  it("ഒന്നിലധികം table ഉള്ള booking-ന് ആദ്യത്തേത് എടുക്കുന്നു", () => {
    expect(canOrderAtTable({ ...booking, table: "in-3,in-4" }, at("14:00"))).toBe("in-3");
  });
});

// ഒരു table ഒരു date-ലെ ഒരു TIME-ന് മാത്രമേ പൂട്ടുന്നുള്ളൂ, ദിവസം മുഴുവൻ അല്ല. clashes ആണ്
// "ഈ രണ്ട് സമയം ഒരേ table-ന് വളരെ അടുത്താണോ" എന്ന് തീരുമാനിക്കുന്നത് (tablesTaken,
// src/app/book/actions.ts). 4 PM-ന് book ചെയ്ത table 5 PM-ന് വീണ്ടും book ചെയ്യാൻ പറ്റണം.
describe("clashes (ഒരേ table, ഒരേ ദിവസം, രണ്ട് സമയം)", () => {
  it("4 PM ഉം 5 PM ഉം രണ്ട് booking ആണ്: table രണ്ടിനും കൊടുക്കാം", () => {
    expect(clashes("16:00", "17:00")).toBe(false);
    expect(clashes("17:00", "16:00")).toBe(false);
  });

  it("4 PM ഉം 4:30 PM ഉം വളരെ അടുത്താണ്: ഒരേ table പറ്റില്ല", () => {
    expect(clashes("16:00", "16:30")).toBe(true);
  });

  it("ഒരേ സമയം തന്നെ ആണെങ്കിൽ തീർച്ചയായും പറ്റില്ല", () => {
    expect(clashes("16:00", "16:00")).toBe(true);
  });

  it("ദിവസത്തിന്റെ രണ്ടറ്റത്തെ സമയങ്ങൾ തമ്മിൽ ബന്ധമില്ല", () => {
    expect(clashes("11:00", "23:00")).toBe(false);
  });

  it("hold ഒരു മണിക്കൂർ ആണ് (slot 30 മിനിറ്റ്: തൊട്ടടുത്തത് പൂട്ടും, രണ്ടാമത്തേത് ഇല്ല)", () => {
    expect(TABLE_HOLD_MIN).toBe(60);
    expect(SLOT_MINUTES).toBe(30);
  });
});

// Our Tables-ൽ ഒരു table ആ നിമിഷം എന്താണ് കാണിക്കേണ്ടത് എന്ന് shownTableStatus തീരുമാനിക്കുന്നു.
// Admin കൈകൊണ്ട് വെച്ച status (occupied, unavailable...) എല്ലാ സമയത്തും നിൽക്കും. അല്ലെങ്കിൽ
// ആ date+time-ന് booking ഉണ്ടോ എന്ന് മാത്രം നോക്കുന്നു — ദിവസം മുഴുവൻ പൂട്ടുന്നില്ല.
describe("shownTableStatus", () => {
  it("ആ സമയത്ത് booking ഉണ്ടെങ്കിൽ booked", () => {
    expect(shownTableStatus("available", "in-3", ["in-3"])).toBe("booked");
  });

  it("ആ സമയത്ത് booking ഇല്ലെങ്കിൽ free — വേറെ സമയത്ത് booking ഉണ്ടെങ്കിലും", () => {
    expect(shownTableStatus("available", "in-3", ["in-4", "out-7"])).toBe("available");
    expect(shownTableStatus("available", "in-3", [])).toBe("available");
  });

  it("Admin കൈകൊണ്ട് വെച്ചത് എല്ലാ സമയത്തും നിൽക്കും", () => {
    expect(shownTableStatus("unavailable", "in-3", [])).toBe("unavailable");
    expect(shownTableStatus("occupied", "in-3", [])).toBe("occupied");
    // booking ഉണ്ടെങ്കിലും admin-ന്റെ status ആണ് കാണിക്കുക
    expect(shownTableStatus("unavailable", "in-3", ["in-3"])).toBe("unavailable");
  });
});

// രാത്രി 12 കഴിഞ്ഞുള്ള booking വൈകുന്നേരത്തെ date-ൽ "24:30", "25:00" എന്നാണ് save ചെയ്യുന്നത്.
// പണ്ട് ഇത് "Invalid time value" error ഉണ്ടാക്കി weight taker-ന്റെ list മുഴുവൻ നിർത്തുമായിരുന്നു.
describe("visitAt (അർദ്ധരാത്രി കഴിഞ്ഞുള്ള സമയവും)", () => {
  it("സാധാരണ സമയം: 6 PM Dubai = 14:00 UTC", () => {
    expect(visitAt("2026-12-23", "18:00").toISOString()).toBe("2026-12-23T14:00:00.000Z");
  });

  it("24:00, 24:30, 25:00 = അടുത്ത ദിവസം 12:00, 12:30, 1:00 AM Dubai", () => {
    expect(visitAt("2026-12-23", "24:00").toISOString()).toBe("2026-12-23T20:00:00.000Z");
    expect(visitAt("2026-12-23", "24:30").toISOString()).toBe("2026-12-23T20:30:00.000Z");
    expect(visitAt("2026-12-23", "25:00").toISOString()).toBe("2026-12-23T21:00:00.000Z");
  });

  it("Form-ൽ കാണിക്കുന്ന എല്ലാ സമയത്തിനും error ഇല്ലാതെ കിട്ടുന്നു", () => {
    for (const t of timeSlots("11:00", "01:00", "2099-01-01")) expect(() => visitAt("2099-01-01", t).toISOString()).not.toThrow();
  });
});

// Table-ൽ ഇരിക്കുന്ന guest-ന്റെ order ഏത് booking-ന്റെ കീഴിൽ പോകണം എന്ന് bookingSeated തീരുമാനിക്കുന്നു.
describe("canOrderAtTable, bookingSeated (visit നീണ്ടാലും)", () => {
  const dubai = (date: string, hhmm: string) => visitAt(date, hhmm).getTime();
  const D = "2026-12-23";
  const b = (time: string, phone = "") => ({ type: "table", status: "confirmed", table: "in-3", date: D, time, phone });

  it("5 PM booking: 6:05-നും 8:30-നും order ചെയ്യാം, 9 PM മുതൽ പറ്റില്ല", () => {
    expect(canOrderAtTable(b("17:00"), dubai(D, "18:05"))).toBe("in-3");
    expect(canOrderAtTable(b("17:00"), dubai(D, "20:30"))).toBe("in-3");
    expect(canOrderAtTable(b("17:00"), dubai(D, "21:00"))).toBeNull();
  });

  it("അർദ്ധരാത്രി കഴിഞ്ഞാലും order ചെയ്യാം", () => {
    expect(canOrderAtTable(b("23:30"), dubai(D, "24:05"))).toBe("in-3");
    expect(canOrderAtTable(b("24:30"), dubai(D, "24:35"))).toBe("in-3");
  });

  it("5-നും 6-നും booking ഉണ്ടെങ്കിൽ 5:30-ന്റെ order 5 മണിക്കാരന്, 6:10-ന്റേത് 6 മണിക്കാരന്", () => {
    const five = b("17:00", "0501111111"), six = b("18:00", "0502222222");
    expect(bookingSeated([six, five], "in-3", dubai(D, "17:30"))).toBe(five);
    expect(bookingSeated([five, six], "in-3", dubai(D, "18:10"))).toBe(six);
  });

  it("Guest-ന്റെ phone അറിയാമെങ്കിൽ order സ്വന്തം booking-ലേക്ക് തന്നെ", () => {
    const five = b("17:00", "0501111111"), six = b("18:00", "0502222222");
    expect(bookingSeated([five, six], "in-3", dubai(D, "18:10"), "971501111111")).toBe(five);
    expect(bookingSeated([five, six], "in-3", dubai(D, "17:30"), "971502222222")).toBe(six);
  });

  it("വേറെ table-നോ ഒരു booking-ഉം ഇല്ലാത്ത സമയത്തോ ഒന്നും തരുന്നില്ല", () => {
    expect(bookingSeated([b("17:00")], "in-4", dubai(D, "17:30"))).toBeNull();
    expect(bookingSeated([b("17:00")], "in-3", dubai(D, "12:00"))).toBeNull();
  });
});

// Admin കൈകൊണ്ട് Reserved / Occupied ആക്കിയാൽ അത് ഇന്നത്തേക്ക് മാത്രം. "Not available" എല്ലാ ദിവസത്തേക്കും.
describe("tablesOn", () => {
  const now = visitAt("2026-12-23", "12:00").getTime();
  const list = (["reserved", "occupied", "unavailable", "available"] as const).map((status, i) => ({ id: `in-${i + 1}`, area: "inside" as const, number: i + 1, status }));
  const statuses = (date: string) => tablesOn(list, date, now).map((t) => t.status);

  it("ഇന്ന്: വെച്ചത് അതേപടി", () => {
    expect(statuses("2026-12-23")).toEqual(["reserved", "occupied", "unavailable", "available"]);
  });

  it("നാളെ: reserved, occupied free ആകുന്നു; unavailable അടഞ്ഞുതന്നെ", () => {
    expect(statuses("2026-12-24")).toEqual(["available", "available", "unavailable", "available"]);
  });

  it("Booking check-ഉം ഇതേ നിയമം ഉപയോഗിക്കുന്നു", () => {
    const booking = (date: string, table: string) => ({ type: "table" as const, name: "Sam", phone: "+971501234567", email: "", date, time: "19:00", guests: 2, table, fish_type: "", fish_weight: "", style: "", notes: "", items: [] });
    const hours = { opens: "11:00", closes: "01:00" };
    expect(checkBooking(booking("2026-12-23", "in-2"), hours, list, now)).toMatch(/occupied/);
    expect(checkBooking(booking("2026-12-24", "in-2"), hours, list, now)).toBeNull();
    expect(checkBooking(booking("2026-12-24", "in-3"), hours, list, now)).toMatch(/not available/);
  });
});
