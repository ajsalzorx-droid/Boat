// ഈ file: Booking form-ൽ table select ചെയ്യുന്ന ഭാഗം (src/app/book/TablePicker.tsx,
// BookingForm.tsx) ഉപയോഗിക്കുന്ന helper functions (src/lib/bookings.ts) test ചെയ്യുന്നു.
//
// ഒരു booking-ൽ ഒന്നിലധികം tables എടുക്കാം. അവ comma ഇട്ട് ഒറ്റ text ആയി save ചെയ്യുന്നു:
// ഉദാ: "in-3,in-4" = Inside 3, Inside 4. ഈ text ശരിയായി പിരിക്കുന്നതും ചേർക്കുന്നതും
// ആളുകൾക്ക് വായിക്കാവുന്ന പേരാക്കുന്നതും seats കൂട്ടുന്നതും ആണ് ഇവിടെ നോക്കുന്നത്.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it } from "vitest";
import { ANY_TABLE, MAX_TABLES_PER_BOOKING, extraTable, joinTables, minGuests, seatsOf, tableChoiceProblem, tableIds, tableLabel, tablesFor, tooBigFor, type Table } from "./bookings";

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
