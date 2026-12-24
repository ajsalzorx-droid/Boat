// ഈ file: രണ്ടുപേർ ഒരേ നിമിഷം ഒരേ table book ചെയ്താൽ ഒരാൾക്ക് മാത്രം കിട്ടുന്നുണ്ടോ എന്ന് നോക്കുന്നു
// (src/lib/table-locks.ts). ശരിക്കുള്ള database തൊടുന്നില്ല: MongoDB പോലെ പെരുമാറുന്ന ഒരു ചെറിയ പകരക്കാരൻ.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";

vi.mock("server-only", () => ({}));
import { withTablesLocked } from "./table-locks";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fakeDb() {
  const locks = new Map<string, { owner: string; expires_at: Date }>();
  const col = {
    async updateOne(filter: { _id: string; expires_at: { $lt: Date } }, update: { $set: { owner: string; expires_at: Date } }) {
      await wait(1);
      const held = locks.get(filter._id);
      if (held && held.expires_at >= filter.expires_at.$lt) throw Object.assign(new Error("duplicate key"), { code: 11000 });
      locks.set(filter._id, update.$set);
    },
    async deleteMany(filter: { _id: { $in: string[] }; owner: string }) {
      for (const id of filter._id.$in) if (locks.get(id)?.owner === filter.owner) locks.delete(id);
    },
  };
  return { db: { collection: () => col } as unknown as Db, locks };
}

describe("withTablesLocked", () => {
  // Booking പോലെ: free ആണോ എന്ന് നോക്കുന്നു, കുറച്ച് കഴിഞ്ഞ് save ചെയ്യുന്നു
  const booker = (saved: string[], table: string) => async () => {
    if (saved.includes(table)) return false;
    await wait(20);
    saved.push(table);
    return true;
  };

  it("5 പേർ ഒരുമിച്ച് ശ്രമിച്ചാലും ഒരാൾക്ക് മാത്രം table കിട്ടുന്നു", async () => {
    const { db, locks } = fakeDb();
    const saved: string[] = [];
    const got = await Promise.all(Array.from({ length: 5 }, () => withTablesLocked(db, "2026-12-25", ["in-3"], booker(saved, "in-3"))));
    expect(got.filter(Boolean)).toHaveLength(1);
    expect(saved).toEqual(["in-3"]);
    expect(locks.size).toBe(0); // എല്ലാ lock-ഉം വിട്ടുകൊടുത്തു
  });

  it("രണ്ട് table വീതം, തിരിച്ചുള്ള ക്രമത്തിൽ ചോദിച്ചാലും കുരുങ്ങുന്നില്ല", async () => {
    const { db } = fakeDb();
    const both = await Promise.all([withTablesLocked(db, "2026-12-25", ["in-3", "in-4"], async () => 1), withTablesLocked(db, "2026-12-25", ["in-4", "in-3"], async () => 2)]);
    expect(both).toEqual([1, 2]);
  });

  it("Save ചെയ്യുമ്പോൾ error വന്നാലും lock വിടുന്നു", async () => {
    const { db, locks } = fakeDb();
    await expect(withTablesLocked(db, "2026-12-25", ["in-3"], async () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(locks.size).toBe(0);
  });

  it("പാതിവഴിയിൽ നിന്നുപോയ server-ന്റെ പഴയ lock തടസ്സമാകുന്നില്ല", async () => {
    const { db, locks } = fakeDb();
    locks.set("2026-12-25:in-3", { owner: "old", expires_at: new Date(Date.now() - 1000) });
    expect(await withTablesLocked(db, "2026-12-25", ["in-3"], async () => "ok")).toBe("ok");
  });
});
