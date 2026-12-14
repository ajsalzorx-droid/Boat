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
vi.mock("@/lib/rate-limit", () => ({ hit: vi.fn() }));
vi.mock("@/lib/whatsapp-api", () => ({ sendText: vi.fn(), whatsappChatReady: () => true }));
vi.mock("@/lib/chatbot", () => ({ rememberOwnMessage: vi.fn() }));

const { handleOtpRequest, NO_OTP, noOtpText, noteCodeRequest, parseCodeRequest } = await import("./game-otp");
const { hit } = await import("@/lib/rate-limit");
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

  beforeEach(() => {
    db = fakeDb();
    vi.mocked(getDb).mockResolvedValue(db as unknown as Awaited<ReturnType<typeof getDb>>);
    vi.mocked(hit).mockResolvedValue(false);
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
    vi.mocked(hit).mockImplementation(async (key: string) => key.startsWith("otp-number:")); // too many codes just now
    await send(`GET OTP ${KEY}`);
    expect(replies()[0]).toContain("kindly wait a few minutes");
    vi.mocked(hit).mockResolvedValue(false); // the wait is over
    await send(`GET OTP ${KEY}`);
    expect(replies()[1]).toMatch(/^\d{6}$/);
  });

  it("when the OTP could not be sent on WhatsApp, the key works again", async () => {
    await noteCodeRequest(PHONE, KEY);
    vi.mocked(sendText).mockResolvedValueOnce({ ok: false, error: "WhatsApp down" } as Awaited<ReturnType<typeof sendText>>);
    await send(`GET OTP ${KEY}`);
    await send(`GET OTP ${KEY}`);
    expect(replies()[1]).toMatch(/^\d{6}$/);
  });

  it("another number sending the key gets no OTP and is told why", async () => {
    await noteCodeRequest(PHONE, KEY);
    await send(`GET OTP ${KEY}`, "971559876543");
    expect(replies()[0]).toBe(noOtpText("other", "971559876543"));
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
