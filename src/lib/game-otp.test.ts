// The WhatsApp code request (src/lib/game-otp.ts, src/lib/game-claims.ts): a code is sent only for
// the website's request, "GET OTP" with the page's one-time key ("GET OTP K7P2QX"). "GET OTP" typed
// by hand has no key, so it gets no code.
//
// How to run: npm test

import { describe, expect, it, vi } from "vitest";

// game-otp.ts is server code: these stand in for the database, WhatsApp and the chatbot, which the
// parsing tested here never uses
vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ getDb: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ hit: vi.fn() }));
vi.mock("@/lib/whatsapp-api", () => ({ sendText: vi.fn(), whatsappChatReady: () => true }));
vi.mock("@/lib/chatbot", () => ({ rememberOwnMessage: vi.fn() }));

const { handleOtpRequest, NO_OTP, noOtpText, parseCodeRequest } = await import("./game-otp");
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
    for (const why of ["typed", "other", "expired"] as const) {
      expect(noOtpText(why, "971501234567").startsWith(NO_OTP)).toBe(true);
    }
    expect(NO_OTP).toBe("Sorry, we can't send you an OTP for this message.");
  });

  it("says why, and how to get one", () => {
    expect(noOtpText("typed", "971501234567")).toContain("only for a request from our website");
    expect(noOtpText("typed", "971501234567")).toContain("tap the WhatsApp button there");
    expect(noOtpText("expired", "971501234567")).toContain("This request has expired.");
    expect(noOtpText("other", "971501234567")).toContain("It came from +971501234567, but the request on our website was for another number.");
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
