// ഈ file: Customer-ന് പോകുന്ന WhatsApp message-കളുടെ അവസാനം Landline-ഉം Contact നമ്പറും ഉണ്ടോ
// എന്ന് നോക്കുന്നു (src/lib/message-sign-off.ts). ശരിക്കും message അയക്കുന്നില്ല.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { confirmationMessage } from "./bookings";
import { SIGN_OFF } from "./message-sign-off";
import { sendBookingReceived, sendDeliveryConfirmation, sendDeliveryReceived, sendGameClaimed } from "./whatsapp-api";

const NUMBERS = "Landline: +971 4 324 7998\nContact: +971 50 748 7220";
const order = { customer_name: "Sam", dishes: "1 x Oysters (AED 120)", total: "AED 120", location: "Deira" };

describe("message-ന്റെ അവസാനം രണ്ട് നമ്പറും", () => {
  const sent: string[] = [];
  beforeEach(() => {
    sent.length = 0;
    vi.stubEnv("WATI_API_HOST", "https://wati.invalid");
    vi.stubEnv("WATI_API_TOKEN", "test");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body).text);
      return new Response("{}", { status: 200 });
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("Order, booking കിട്ടി; order confirm; game discount", async () => {
    await sendDeliveryReceived("971500000000", order);
    await sendBookingReceived("971500000000", ["Sam", "Inside Table No. 3 for 2 guests", "Fri, 25 Dec 2026", "4:00 PM"]);
    await sendDeliveryConfirmation("971500000000", { ...order, cooking_time: "30 minutes", ready_time: "5:00 PM" });
    await sendGameClaimed("971500000000", { customer_name: "Sam", percent: "10", bill_no: "1", bill: "100", discount: "10", paid: "90" });
    expect(sent).toHaveLength(4);
    for (const text of sent) expect(text.endsWith(NUMBERS)).toBe(true);
  });

  it("Booking confirm", () => {
    const { text } = confirmationMessage({ type: "table", name: "Sam", guests: 2, table: "in-3", fish_type: null, date: "2026-12-25", time: "16:00" });
    expect(text.endsWith(NUMBERS)).toBe(true);
    expect(text.split("+971 50 748 7220")).toHaveLength(2); // ഒരേ നമ്പർ രണ്ടുതവണ വരുന്നില്ല
  });

  it("Admin / Reception അയക്കുന്ന എല്ലാ message-ഉം ഇതേ അവസാനം ഉപയോഗിക്കുന്നു", () => {
    const code = readFileSync("src/app/admin/actions.ts", "utf8");
    expect(SIGN_OFF.endsWith(NUMBERS)).toBe(true);
    expect(code).not.toContain("Warm regards"); // കൈകൊണ്ട് എഴുതിയ പഴയ അവസാനം ബാക്കിയില്ല
    expect(code.match(/\$\{SIGN_OFF\}/g)).toHaveLength(9);
  });
});
