// The country code in front of a phone number, chosen in a form (UAE first): the game's discount
// form and the table booking form. A number typed with its own + (or 00) code is used as it is.
// Without one, a number like 9562xx9404 (India) would be read as a +956 number, and the WhatsApp
// message would go nowhere.
// [code, flag, name]: the box shows the flag and code; the list it opens shows the names too
export const COUNTRIES = [
  ["971", "🇦🇪", "UAE"],
  ["91", "🇮🇳", "India"],
  ["92", "🇵🇰", "Pakistan"],
  ["880", "🇧🇩", "Bangladesh"],
  ["63", "🇵🇭", "Philippines"],
  ["94", "🇱🇰", "Sri Lanka"],
  ["977", "🇳🇵", "Nepal"],
  ["966", "🇸🇦", "Saudi Arabia"],
  ["968", "🇴🇲", "Oman"],
  ["974", "🇶🇦", "Qatar"],
  ["965", "🇰🇼", "Kuwait"],
  ["973", "🇧🇭", "Bahrain"],
  ["20", "🇪🇬", "Egypt"],
  ["44", "🇬🇧", "UK"],
  ["1", "🇺🇸", "USA / Canada"],
] as const;

// How many digits a number has after each country code [fewest, most] (mobiles, and UAE landlines)
const LOCAL_DIGITS: Record<string, [number, number]> = {
  "971": [8, 9], "91": [10, 10], "92": [10, 10], "880": [10, 10], "63": [10, 10], "94": [9, 9], "977": [8, 10],
  "966": [9, 9], "968": [8, 8], "974": [8, 8], "965": [8, 8], "973": [8, 8], "20": [10, 10], "44": [10, 10], "1": [10, 10],
};

// A full number ("+971 8590115811") whose length doesn't fit its country code: usually a number
// typed while the wrong country was chosen (the list starts on UAE). Its WhatsApp code would never
// match, since WhatsApp reports the real number. null when it fits, or the code isn't in the list.
export function countryNumberProblem(full: string): string | null {
  const t = full.trim();
  if (!t.startsWith("+") && !t.startsWith("00")) return null;
  const digits = t.replace(/\D/g, "").replace(/^00/, "");
  const found = COUNTRIES.filter(([code]) => digits.startsWith(code)).sort((a, b) => b[0].length - a[0].length)[0];
  if (!found) return null;
  const [code, , name] = found;
  const [min, max] = LOCAL_DIGITS[code];
  const local = digits.length - code.length;
  if (local >= min && local <= max) return null;
  const want = min === max ? `${min}` : `${min} or ${max}`;
  return `This is not a ${name} number: ${name} numbers have ${want} digits after +${code}. Choose your country from the list, or check the number.`;
}

// "+91 9562919404" from the chosen code and the number as typed (the local 0 of 050 ... goes)
export const fullNumber = (country: string, typed: string) => {
  const t = typed.trim();
  if (t.startsWith("+") || t.startsWith("00")) return t;
  return `+${country} ${t.replace(/^0+/, "")}`;
};
