// ഈ file: WhatsApp links (src/lib/whatsapp.ts) test ചെയ്യുന്നു.
//
// ഒരു phone-ൽ സാധാരണ WhatsApp-ഉം WhatsApp Business-ഉം ഉണ്ടെങ്കിൽ, Android-ൽ തെറ്റായ app
// തുറക്കാം. അപ്പോൾ "GET OTP" വേറൊരു നമ്പറിൽ നിന്ന് പോകും, code കിട്ടില്ല. അതുകൊണ്ട് ഓരോ
// button-ഉം ശരിയായ app തന്നെ തുറക്കണം (Android-ൽ app-ന്റെ package പേര് വെച്ച്).
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { beforeAll, describe, expect, it, vi } from "vitest";

let lib: typeof import("./whatsapp");

beforeAll(async () => {
  // Restaurant-ന്റെ നമ്പർ (.env.local-ൽ നിന്ന് വരുന്നത്), test-നായി ഒരു മാതൃക
  vi.stubEnv("NEXT_PUBLIC_WHATSAPP_NUMBER", "971500000000");
  lib = await import("./whatsapp");
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 1: Android-ലെ link ഏത് app തുറക്കും
//   "whatsapp" → com.whatsapp (സാധാരണ WhatsApp)
//   "business" → com.whatsapp.w4b (WhatsApp Business)
//   ഒന്നും പറഞ്ഞില്ലെങ്കിൽ → phone-ന്റെ സ്വന്തം തിരഞ്ഞെടുപ്പ് (package ഇല്ല)
// ─────────────────────────────────────────────────────────────────────────────
describe("whatsappAndroid", () => {
  it("opens plain WhatsApp for sure", () => {
    const url = lib.whatsappAndroid("GET OTP", "whatsapp");
    expect(url).toContain("package=com.whatsapp;");
    expect(url).not.toContain("w4b");
  });

  it("opens WhatsApp Business for sure", () => {
    expect(lib.whatsappAndroid("GET OTP", "business")).toContain("package=com.whatsapp.w4b;");
  });

  it("leaves the choice to the phone when no app is named", () => {
    expect(lib.whatsappAndroid("GET OTP")).not.toContain("package=");
  });

  it("always carries our number, the text, and a wa.me fallback", () => {
    // App ഇല്ലാത്ത phone-ൽ browser wa.me page തുറക്കും
    const url = lib.whatsappAndroid("GET OTP", "business");
    expect(url).toContain("phone=971500000000");
    expect(url).toContain("text=GET%20OTP");
    expect(url).toContain(`S.browser_fallback_url=${encodeURIComponent("https://wa.me/971500000000?text=GET%20OTP")}`);
  });
});
