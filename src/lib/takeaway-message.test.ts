// ഈ file: Take Away order-ന് (cart, fresh catch) പോകുന്ന WhatsApp message-കളിൽ "ready to collect" എന്ന വാചകമാണോ,
// delivery വാചകം ("on its way", "delivered") വരുന്നില്ലേ എന്ന് നോക്കുന്നു. Delivery-യുടെ വാചകം
// പഴയതുപോലെ തന്നെ വേണം. ശരിക്കും message അയക്കുന്നില്ല.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { orderWords } from "./deliveries";
import { orderStatusText, orderUpdateText } from "./my-orders";
import { sendDeliveryConfirmation, sendDeliveryReceived } from "./whatsapp-api";

const DELIVERY_WORDS = /deliver|on its way|on our way|arrive/i;
const order = { customer_name: "Sam", dishes: "1 x Oysters (AED 120)", total: "AED 120", location: "Take away: collect at Boat Seafood" };
const confirm = { ...order, cooking_time: "30 minutes", ready_time: "5:00 PM" };

describe("Take Away message", () => {
  const sent: { url: string; text?: string }[] = [];
  let textStatus = 200;
  beforeEach(() => {
    sent.length = 0;
    textStatus = 200;
    vi.stubEnv("WATI_API_HOST", "https://wati.invalid");
    vi.stubEnv("WATI_API_TOKEN", "test");
    vi.stubEnv("WATI_DELIVERY_RECEIVED_TEMPLATE", "delivery_received");
    vi.stubEnv("WATI_DELIVERY_CONFIRM_TEMPLATE", "delivery_confirmed");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      const text = JSON.parse(init.body).text;
      sent.push({ url, text });
      return new Response("{}", { status: text ? textStatus : 200 });
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("order കിട്ടി, confirm: collect എന്ന് പറയുന്നു", async () => {
    await sendDeliveryReceived("971500000000", order, true);
    await sendDeliveryConfirmation("971500000000", confirm, null, null, true);
    expect(sent).toHaveLength(2);
    for (const { text } of sent) {
      expect(text).toContain("Collect at: Boat Seafood Restaurant");
      expect(text).not.toMatch(DELIVERY_WORDS);
    }
    expect(sent[1].text).toContain("your take away order");
  });

  it("text പോയില്ലെങ്കിൽ delivery template അയക്കുന്നില്ല", async () => {
    textStatus = 400;
    expect((await sendDeliveryConfirmation("971500000000", confirm, null, null, true)).ok).toBe(false);
    expect(sent.every((s) => s.text)).toBe(true);
  });

  it("cooking, ready, അവസാന message, My Orders", () => {
    const w = orderWords({ takeaway: true });
    for (const text of [w.order, w.cooking("30 minutes"), w.cooking(""), w.ready("0 minutes"), w.done]) expect(text).not.toMatch(DELIVERY_WORDS);
    expect(w.ready("")).toContain("ready to collect");
    expect(orderUpdateText("takeaway", orderStatusText("confirmed", "done", "takeaway"))).toBe("Your take away: ready to collect");
  });

  it("Fresh Catch Take Away-യും കസ്റ്റമർ വന്ന് വാങ്ങുന്നതാണ് (takeaway ഇല്ലാത്ത പഴയ order-ഉം)", () => {
    expect(orderWords({ fresh_catch: { name: "Hammour" }, location: "Deira" })).toMatchObject({ collected: true, order: "take away order" });
  });

  it("Delivery-യുടെ വാചകം പഴയതുപോലെ", async () => {
    await sendDeliveryReceived("971500000000", { ...order, location: "Deira" });
    await sendDeliveryConfirmation("971500000000", { ...confirm, location: "Deira" });
    expect(sent[0].text).toContain("Delivery to: Deira");
    expect(sent[1].text).toContain("confirm your delivery order");
    expect(sent[1].text).toContain("We will be on our way to you as soon as it is ready.");
    const w = orderWords({ fresh_catch: null, location: "Deira" });
    expect(w.ready("30 minutes")).toBe("your order is ready and on its way to you. It should arrive in about 30 minutes, depending on the traffic.");
    expect(orderStatusText("confirmed", "done", "delivery")).toBe("Ready · on its way soon");
  });
});
