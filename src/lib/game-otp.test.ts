// The WhatsApp code request (src/lib/game-otp.ts, src/lib/game-claims.ts): a code is sent only for
// the website's request, "GET OTP" with the page's one-time key ("GET OTP K7P2QX"). "GET OTP" typed
// by hand has no key, so it gets no code.
//
// How to run: npm test

import { beforeEach, describe, expect, it, vi } from "vitest";

// game-otp.ts is server code: these stand in for the database, WhatsApp and the chatbot, which the
// parsing tested here never uses
vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ getDb: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  hit: vi.fn(),
  hits: vi.fn(),
  windowEnd: (windowMs: number, now = Date.now()) => (Math.floor(now / windowMs) + 1) * windowMs, // as rate-limit.ts
}));
vi.mock("@/lib/whatsapp-api", () => ({ sendText: vi.fn(), whatsappChatReady: () => true }));
vi.mock("@/lib/chatbot", () => ({ rememberOwnMessage: vi.fn() }));

const { handleOtpRequest, NO_OTP, noOtpText, noteCodeRequest, parseCodeRequest, waitText } = await import("./game-otp");
const { hit, hits } = await import("@/lib/rate-limit");
const { isOtpKey, newOtpKey, OTP_KEY_CHARS, otpRequestText } = await import("./game-claims");
const { sendText } = await import("@/lib/whatsapp-api");
const { getDb } = await import("@/lib/mongodb");
const { rememberOwnMessage } = await import("@/lib/chatbot");

describe("newOtpKey", () => {
  it("makes 6 letters and digits that can't be mixed up", () => {
    for (let i = 0; i < 200; i++) {
      const key = newOtpKey();
      expect(isOtpKey(key)).toBe(true);
      expect(key).not.toMatch(/[01OIL]/);
    }
    expect(OTP_KEY_CHARS).toHaveLength(31);
  });

  it("is different each time", () => {
    const keys = new Set(Array.from({ length: 200 }, newOtpKey));
    expect(keys.size).toBeGreaterThan(195);
  });

  it("isOtpKey refuses anything else", () => {
    expect(isOtpKey("K7P2QX")).toBe(true);
    expect(isOtpKey("k7p2qx")).toBe(false);
    expect(isOtpKey("K7P2Q")).toBe(false);
    expect(isOtpKey("K7P2QX1")).toBe(false);
    expect(isOtpKey("K0P2QX")).toBe(false);
    expect(isOtpKey(undefined)).toBe(false);
    expect(isOtpKey(["K7P2QX"])).toBe(false);
  });
});

describe("parseCodeRequest", () => {
  it("reads the website's request and its key", () => {
    expect(otpRequestText("K7P2QX")).toBe("GET OTP K7P2QX");
    expect(parseCodeRequest("GET OTP K7P2QX")).toEqual({ key: "K7P2QX" });
  });

  it("still reads it when WhatsApp or the customer changes the spacing or case", () => {
    expect(parseCodeRequest("get otp k7p2qx")).toEqual({ key: "K7P2QX" });
    expect(parseCodeRequest("  GET  OTP\nK7P2QX ")).toEqual({ key: "K7P2QX" });
    expect(parseCodeRequest("*GET OTP K7P2QX*")).toEqual({ key: "K7P2QX" });
  });

  it("GET OTP typed by hand is a request without a key: no code", () => {
    expect(parseCodeRequest("GET OTP")).toEqual({ key: null });
    expect(parseCodeRequest("get otp")).toEqual({ key: null });
    expect(parseCodeRequest("OTP")).toEqual({ key: null });
    expect(parseCodeRequest("send otp")).toEqual({ key: null });
  });

  it("a made-up or broken key is a request without a key: no code", () => {
    expect(parseCodeRequest("GET OTP 123")).toEqual({ key: null });
    expect(parseCodeRequest("GET OTP K0P2QX")).toEqual({ key: null }); // 0 is never in a key
    expect(parseCodeRequest("GET OTP K7P2QXZ")).toEqual({ key: null });
    expect(parseCodeRequest("get otp please")).toEqual({ key: null });
  });

  it("other messages are left to the chatbot", () => {
    expect(parseCodeRequest("Hi, I want to book a table")).toBeNull();
    expect(parseCodeRequest("otp not received")).toBeNull();
    expect(parseCodeRequest("")).toBeNull();
  });
});

// A request that gets no OTP is answered with a message that says so first
describe("the reply when no OTP is sent", () => {
  it("starts by saying no OTP will be sent, for every reason", () => {
    for (const why of ["typed", "other", "expired", "used"] as const) {
      expect(noOtpText(why, "971501234567").startsWith(NO_OTP)).toBe(true);
    }
    expect(NO_OTP).toBe("Sorry, we can't send you an OTP for this message.");
  });

  it("says why, and how to get one", () => {
    expect(noOtpText("typed", "971501234567")).toContain("only for a request from our website");
    expect(noOtpText("typed", "971501234567")).toContain("tap the WhatsApp button there");
    expect(noOtpText("expired", "971501234567")).toContain("This request has expired.");
    expect(noOtpText("other", "971501234567")).toContain("It came from +971501234567, but the request on our website was for another number.");
    expect(noOtpText("used", "971501234567")).toContain("This request was already used: each request gets one OTP.");
    expect(noOtpText("used", "971501234567")).toContain("tap the WhatsApp button on our website again");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Each "GET OTP <key>" gets ONE code. A small stand-in for the database (only what game-otp.ts
// asks of it), so the whole WhatsApp flow runs: the website notes the key, the customer sends it.
// ─────────────────────────────────────────────────────────────────────────────
type Doc = Record<string, unknown> & { _id: string };
function fakeDb() {
  const tables = new Map<string, Map<string, Doc>>();
  const fits = (doc: Doc | undefined, filter: Record<string, unknown>) =>
    !!doc &&
    Object.entries(filter).every(([k, want]) => {
      const have = doc[k];
      if (want === null) return have === null || have === undefined; // as MongoDB: null also matches a missing field
      if (want && typeof want === "object" && !(want instanceof Date)) {
        const op = want as { $gt?: Date; $ne?: unknown };
        if ("$gt" in op) return have instanceof Date && have > op.$gt!;
        if ("$ne" in op) return op.$ne === null ? have !== null && have !== undefined : have !== op.$ne;
      }
      return have === want;
    });
  const collection = (name: string) => {
    if (!tables.has(name)) tables.set(name, new Map());
    const rows = tables.get(name)!;
    const find = (filter: Record<string, unknown>) => [...rows.values()].find((d) => fits(d, filter)) ?? null;
    return {
      rows,
      createIndex: async () => "ok",
      findOne: async (filter: Record<string, unknown>) => find(filter),
      replaceOne: async (filter: { _id: string }, doc: Record<string, unknown>) => void rows.set(filter._id, { ...doc, _id: filter._id }),
      deleteOne: async (filter: { _id: string }) => void rows.delete(filter._id),
      findOneAndUpdate: async (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
        const doc = find(filter);
        if (doc) Object.assign(doc, update.$set);
        return doc;
      },
      updateOne: async (filter: Record<string, unknown> & { _id: string }, update: { $set: Record<string, unknown> }, opts?: { upsert?: boolean }) => {
        const doc = find(filter);
        if (doc) return void Object.assign(doc, update.$set);
        if (!opts?.upsert) return;
        if (rows.has(filter._id)) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 }); // as MongoDB
        rows.set(filter._id, { _id: filter._id, ...update.$set });
      },
    };
  };
  const cols = new Map<string, ReturnType<typeof collection>>();
  const db = { collection: (name: string) => cols.get(name) ?? (cols.set(name, collection(name)), cols.get(name)!) };
  return db;
}

describe("each GET OTP request gets one OTP", () => {
  const PHONE = "971501234567";
  const KEY = "4EKT9K";
  const send = (text: string, from = PHONE) =>
    handleOtpRequest({ eventType: "message", id: `msg-${Math.random()}`, text, waId: from, timestamp: String(Math.floor(Date.now() / 1000)) });
  const replies = () => vi.mocked(sendText).mock.calls.map(([, text]) => text);
  let db: ReturnType<typeof fakeDb>;
  let counts: Map<string, number>; // the limit counters (rate-limit.ts), all in one window here

  beforeEach(() => {
    db = fakeDb();
    vi.mocked(getDb).mockResolvedValue(db as unknown as Awaited<ReturnType<typeof getDb>>);
    counts = new Map();
    vi.mocked(hit).mockImplementation(async (key: string, limit: number) => {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return n > limit;
    });
    vi.mocked(hits).mockImplementation(async (key: string) => counts.get(key) ?? 0);
    vi.mocked(sendText).mockReset().mockResolvedValue({ ok: true } as Awaited<ReturnType<typeof sendText>>);
    vi.mocked(rememberOwnMessage).mockResolvedValue(undefined as Awaited<ReturnType<typeof rememberOwnMessage>>);
  });

  it("the first message gets a 6-digit OTP; the same message again gets none", async () => {
    await noteCodeRequest(PHONE, KEY); // the website's WhatsApp button
    await send(`GET OTP ${KEY}`);
    await send(`GET OTP ${KEY}`);
    await send(`get otp ${KEY.toLowerCase()}`);
    const [first, second, third] = replies();
    expect(first).toMatch(/^\d{6}$/);
    expect(second).toBe(noOtpText("used", PHONE));
    expect(third).toBe(noOtpText("used", PHONE));
  });

  it("the website noting a used key again (Open WhatsApp again) does not make it work again", async () => {
    await noteCodeRequest(PHONE, KEY);
    await send(`GET OTP ${KEY}`);
    await noteCodeRequest(PHONE, KEY); // no error, and the key stays used
    await send(`GET OTP ${KEY}`);
    expect(replies()[1]).toBe(noOtpText("used", PHONE));
  });

  it("a new key from the website gets a new OTP", async () => {
    await noteCodeRequest(PHONE, KEY);
    await send(`GET OTP ${KEY}`);
    await noteCodeRequest(PHONE, "7HQ3MZ"); // a code arrived, so the page made a new key
    await send("GET OTP 7HQ3MZ");
    const [first, second] = replies();
    expect(first).toMatch(/^\d{6}$/);
    expect(second).toMatch(/^\d{6}$/);
  });

  it("over the limit, the key is not used up: the same message works after the wait", async () => {
    await noteCodeRequest(PHONE, KEY);
    counts.set(`otp-code:${PHONE}`, 5); // 5 codes in these 15 minutes
    await send(`GET OTP ${KEY}`);
    expect(replies()[0]).toMatch(/kindly wait \d+ minutes? and send the same message again/);
    // the key keeps working until after the wait, even if its own 15 minutes end first
    const kept = db.collection("game_otp_requests").rows.get(`${PHONE}:${KEY}`)!;
    const waitEnds = (Math.floor(Date.now() / 900_000) + 1) * 900_000;
    expect((kept.expires_at as Date).getTime()).toBeGreaterThan(waitEnds);
    counts.clear(); // the wait is over
    await send(`GET OTP ${KEY}`);
    expect(replies()[1]).toMatch(/^\d{6}$/);
  });

  it("only OTPs sent count towards the limit, not the messages that got none", async () => {
    await noteCodeRequest(PHONE, KEY);
    await send(`GET OTP ${KEY}`); // OTP 1
    for (let i = 0; i < 4; i++) await send(`GET OTP ${KEY}`); // already used
    for (let i = 0; i < 4; i++) await send("GET OTP"); // typed by hand
    for (const key of ["7HQ3MZ", "8JR4NA", "9KS5PB", "2WT6QC"]) {
      await noteCodeRequest(PHONE, key);
      await send(`GET OTP ${key}`); // OTPs 2 to 5
    }
    expect(replies().filter((r) => /^\d{6}$/.test(r))).toHaveLength(5);
    await noteCodeRequest(PHONE, "3MU7RD");
    await send("GET OTP 3MU7RD"); // the 6th in 15 minutes
    expect(replies().at(-1)).toContain("kindly wait");
  });

  it("a flood of messages that get no OTP stops getting replies", async () => {
    for (let i = 0; i < 15; i++) await send("GET OTP");
    expect(replies()).toHaveLength(10);
  });

  it("over the day's limit, the reply says when: after 4:00 AM UAE time", async () => {
    await noteCodeRequest(PHONE, KEY);
    counts.set(`otp-code-day:${PHONE}`, 12);
    await send(`GET OTP ${KEY}`);
    expect(replies()[0]).toContain("You have had 12 OTPs today");
    expect(replies()[0]).toContain("after 4:00 AM (UAE time)");
  });

  it("when the OTP could not be sent on WhatsApp, the key works again and it is not counted", async () => {
    await noteCodeRequest(PHONE, KEY);
    vi.mocked(sendText).mockResolvedValueOnce({ ok: false, error: "WhatsApp down" } as Awaited<ReturnType<typeof sendText>>);
    await send(`GET OTP ${KEY}`);
    expect(counts.get(`otp-code:${PHONE}`)).toBeUndefined();
    await send(`GET OTP ${KEY}`);
    expect(replies()[1]).toMatch(/^\d{6}$/);
    expect(counts.get(`otp-code:${PHONE}`)).toBe(1);
  });

  it("another number sending the key gets no OTP and is told why", async () => {
    await noteCodeRequest(PHONE, KEY);
    await send(`GET OTP ${KEY}`, "971559876543");
    expect(replies()[0]).toBe(noOtpText("other", "971559876543"));
  });
});

describe("the wait message gives the real wait", () => {
  // 14 Dec 2026, 12:22 in the UAE (08:22 UTC): these 15 minutes end at 12:30
  const at = (h: number, m: number, s = 0) => Date.UTC(2026, 11, 14, h - 4, m, s);
  it("in minutes, for this number's 15 minutes and the site's", () => {
    expect(waitText("number", at(12, 22))).toContain("kindly wait 8 minutes");
    expect(waitText("number", at(12, 29, 30))).toContain("kindly wait 1 minute ");
    expect(waitText("site", at(12, 22))).toContain("We are sending many OTPs just now, so kindly wait 8 minutes");
  });
  it("until 4:00 AM UAE time, for the day's limit", () => {
    expect(waitText("day", at(12, 22))).toContain("after 4:00 AM (UAE time)");
    expect(waitText("day", at(2, 0))).toContain("after 4:00 AM (UAE time)"); // 2 AM: the same night's 4 AM
  });
});

describe('"GET OTP" typed by hand on WhatsApp', () => {
  const event = (text: string) => ({
    eventType: "message",
    id: `msg-${Math.random()}`,
    text,
    waId: "971501234567",
    timestamp: String(Math.floor(Date.now() / 1000)),
  });

  it("gets the no-OTP message, and no code is made", async () => {
    vi.mocked(sendText).mockResolvedValue({ ok: true } as Awaited<ReturnType<typeof sendText>>);
    vi.mocked(rememberOwnMessage).mockResolvedValue(undefined as Awaited<ReturnType<typeof rememberOwnMessage>>);
    vi.mocked(sendText).mockClear();
    vi.mocked(getDb).mockClear();
    for (const typed of ["GET OTP", "get otp", "OTP", "GET OTP please"]) {
      expect(await handleOtpRequest(event(typed))).toBe(true); // answered here, not by the chatbot
    }
    expect(sendText).toHaveBeenCalledTimes(4);
    for (const [, text] of vi.mocked(sendText).mock.calls) expect(text).toBe(noOtpText("typed", "971501234567"));
    expect(getDb).not.toHaveBeenCalled(); // no code saved, so none can be typed on the website
  });
});
