// ഈ file: Login limit ശരിക്കും നിൽക്കുന്നുണ്ടോ എന്ന് നോക്കുന്നു (src/app/admin/login/actions.ts).
// - ഒരേ നിമിഷം കുറേ password ഊഹിച്ച് അയച്ചാലും 10 എണ്ണം മാത്രമേ പരിശോധിക്കാവൂ
// - ശരിയായ password ഇട്ട് കയറുന്നത് എണ്ണത്തിൽ വരരുത്
// ശരിക്കുള്ള database തൊടുന്നില്ല.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ counts: new Map<string, number>(), checked: 0 }));
const wait = () => new Promise((r) => setTimeout(r, 1));

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => {} }) }));
vi.mock("@/lib/rate-limit", () => ({
  clientIp: async () => "1.2.3.4",
  hit: async (key: string, limit: number) => {
    await wait();
    const n = (s.counts.get(key) ?? 0) + 1;
    s.counts.set(key, n);
    return n > limit;
  },
  giveBackHit: async (key: string) => void s.counts.set(key, (s.counts.get(key) ?? 0) - 1),
}));
vi.mock("@/lib/mongodb", () => ({
  getDb: async () => ({ collection: () => ({ findOne: async () => (await wait(), { email: "kitchen", password_hash: "x", role: "kitchen" }), updateOne: async () => ({}) }) }),
}));
vi.mock("@/lib/session", () => ({
  createSession: async () => "sid",
  deleteSession: async () => {},
  hashPassword: async () => "x",
  verifyPassword: async (p: string) => (s.checked++, await wait(), p === "right"),
  ROLE_HOME: { kitchen: "/kitchen" },
  SESSION_COOKIES: { kitchen: "k" },
  SESSION_DAYS: 1,
}));
import { login } from "./actions";

beforeEach(() => {
  s.counts.clear();
  s.checked = 0;
});

describe("login limit", () => {
  it("100 guess ഒരുമിച്ച് അയച്ചാലും 10 password മാത്രം പരിശോധിക്കുന്നു", async () => {
    await Promise.all(Array.from({ length: 50 }, (_, i) => login("kitchen", `guess${i}`)));
    await Promise.all(Array.from({ length: 50 }, (_, i) => login("kitchen", `more${i}`)));
    expect(s.checked).toBe(10);
    expect(await login("kitchen", "right")).toMatchObject({ ok: false, error: expect.stringContaining("Too many attempts") });
  });

  it("ശരിയായ password എത്ര തവണ ഇട്ടാലും പൂട്ടില്ല", async () => {
    for (let i = 0; i < 70; i++) expect((await login("kitchen", "right")).ok).toBe(true);
    expect([...s.counts.values()].every((n) => n === 0)).toBe(true);
  }, 30_000); // 70 password checks: computer തിരക്കിലാണെങ്കിൽ സാധാരണ 5 seconds പോരാ

  it("9 തെറ്റിനു ശേഷം ശരിയായത് ഇട്ടാൽ കയറാം", async () => {
    for (let i = 0; i < 9; i++) expect((await login("kitchen", "wrong")).ok).toBe(false);
    expect((await login("kitchen", "right")).ok).toBe(true);
  });
});
