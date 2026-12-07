// ഈ file: phone number-ഉം country code-ഉം ചേരുന്നുണ്ടോ എന്ന് നോക്കുന്ന helpers
// (src/lib/phone-countries.ts) test ചെയ്യുന്നു.
//
// പ്രശ്നം ഉണ്ടായത്: country list UAE (+971)-ൽ ഇരിക്കുമ്പോൾ ഒരു Indian number type ചെയ്തു.
// WhatsApp OTP യഥാർത്ഥ +91 number-ലേക്ക് പോയി, page +971 number-ൽ code തിരഞ്ഞു, കിട്ടിയില്ല,
// resend ചെയ്താലും "expired" എന്ന് കാണിച്ചു. ഇപ്പോൾ form അത്തരം number ആദ്യമേ തടയുന്നു.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it } from "vitest";
import { countryNumberProblem, fullNumber } from "./phone-countries";

describe("fullNumber", () => {
  it("തിരഞ്ഞെടുത്ത country code മുന്നിൽ ചേർക്കുന്നു", () => {
    expect(fullNumber("91", "8590115811")).toBe("+91 8590115811");
  });
  it("UAE number-ന്റെ മുന്നിലെ 0 കളയുന്നു (050 → 50)", () => {
    expect(fullNumber("971", "0501234567")).toBe("+971 501234567");
  });
  it("+ അല്ലെങ്കിൽ 00 ഉള്ള number അതേപോലെ വിടുന്നു", () => {
    expect(fullNumber("971", "+91 8590115811")).toBe("+91 8590115811");
    expect(fullNumber("971", "0091 8590115811")).toBe("0091 8590115811");
  });
});

describe("countryNumberProblem", () => {
  it("ശരിയായ numbers അനുവദിക്കുന്നു (null)", () => {
    expect(countryNumberProblem("+91 8590115811")).toBeNull(); // India, 10 digits
    expect(countryNumberProblem("+971 501234567")).toBeNull(); // UAE mobile, 9 digits
    expect(countryNumberProblem("+971 42345678")).toBeNull(); // UAE landline, 8 digits
    expect(countryNumberProblem("+966 512345678")).toBeNull(); // Saudi, 9 digits
    expect(countryNumberProblem("0091 8590115811")).toBeNull(); // 00 ആയി തുടങ്ങുന്നത്
  });

  it("UAE തിരഞ്ഞെടുത്ത് Indian number type ചെയ്താൽ തടയുന്നു (ഈ bug)", () => {
    const msg = countryNumberProblem(fullNumber("971", "8590115811"));
    expect(msg).toContain("not a UAE number");
    expect(msg).toContain("+971");
  });

  it("digits കുറവോ കൂടുതലോ ആയാൽ തടയുന്നു", () => {
    expect(countryNumberProblem("+91 85901158")).toContain("India"); // 8 digits മാത്രം
    expect(countryNumberProblem("+974 123456789")).toContain("Qatar"); // 9, വേണ്ടത് 8
  });

  it("നീളമുള്ള code ആദ്യം നോക്കുന്നു (+977 Nepal, +97 അല്ല; +1 USA, +971 അല്ല)", () => {
    expect(countryNumberProblem("+977 9812345678")).toBeNull();
    expect(countryNumberProblem("+1 2025550123")).toBeNull();
  });

  it("list-ൽ ഇല്ലാത്ത code-ഉം + ഇല്ലാത്ത number-ഉം വിടുന്നു (മറ്റ് checks നോക്കും)", () => {
    expect(countryNumberProblem("+49 15123456789")).toBeNull(); // Germany list-ൽ ഇല്ല
    expect(countryNumberProblem("8590115811")).toBeNull();
    expect(countryNumberProblem("")).toBeNull();
  });
});
