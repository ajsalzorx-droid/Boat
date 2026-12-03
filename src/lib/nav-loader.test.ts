// ഈ file: ഒരു link tap ചെയ്യുമ്പോൾ loading screen കാണിക്കണോ, എവിടെ കാണിക്കണം എന്ന്
// തീരുമാനിക്കുന്ന loaderFor() (src/lib/nav-loader.ts) ശരിയായി പ്രവർത്തിക്കുന്നുണ്ടോ എന്ന് നോക്കുന്നു.
//
// loaderFor() മൂന്ന് ഉത്തരങ്ങളിൽ ഒന്ന് തരും:
//   "page"  → page മുഴുവൻ മൂടുന്ന navy loader
//   "admin" → admin dashboard-ന്റെ content ഭാഗം മാത്രം മൂടുന്ന loader (sidebar കാണാം)
//   false   → loader വേണ്ട
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { describe, expect, it } from "vitest";
import { loaderFor } from "./nav-loader";

// ഇപ്പോൾ നമ്മൾ ഏത് page-ൽ ആണ് എന്ന് ഉണ്ടാക്കുന്ന ചെറിയ helper.
// ഉദാ: at("/menu?table=5") → boatseafood.com/menu?table=5 എന്ന page-ൽ ഇരിക്കുന്നു.
const at = (path: string) => new URL(path, "https://boatseafood.com");

// Tap ചെയ്ത link-ന്റെ വിവരങ്ങൾ. സാധാരണ link ആണെങ്കിൽ href മാത്രം മതി.
const link = (href: string, extra: { target?: string; download?: boolean; mark?: string | null } = {}) => ({
  href: new URL(href, "https://boatseafood.com").href,
  mark: null,
  ...extra,
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 1: Website-ലെ സാധാരണ links
// Menu, cart, events പോലുള്ള വേറൊരു page-ലേക്ക് പോകുമ്പോൾ page മുഴുവൻ മൂടുന്ന
// loader ("page") വരണം. ഇതാണ് ഇന്ന് ചേർത്ത പ്രധാന feature.
// ─────────────────────────────────────────────────────────────────────────────
describe("website links", () => {
  it("shows the full-page loader when going to another page", () => {
    // Homepage-ൽ നിന്ന് Menu-വിലേക്ക് → "page"
    expect(loaderFor(at("/"), link("/menu"))).toBe("page");
    // Events-ൽ നിന്ന് Cart-ലേക്ക് → "page"
    expect(loaderFor(at("/events"), link("/cart"))).toBe("page");
  });

  it("shows it when only the ?query changes (a different page for the router)", () => {
    // /menu-ൽ നിന്ന് /menu?offers-ലേക്ക്: address മാറുന്നതുകൊണ്ട് page load ആകും → loader വേണം
    expect(loaderFor(at("/menu"), link("/menu?offers"))).toBe("page");
  });

  it("does not show it for the same page or a #section on it", () => {
    // ഇതേ page-ലേക്ക് തന്നെ ഉള്ള link: ഒന്നും load ആകുന്നില്ല, loader വന്നാൽ കുടുങ്ങിക്കിടക്കും
    expect(loaderFor(at("/menu"), link("/menu"))).toBe(false);
    // "#exp" പോലുള്ള ഭാഗത്തേക്ക് scroll ചെയ്യുന്ന link: page മാറുന്നില്ല
    expect(loaderFor(at("/"), link("/#exp"))).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 2: Loader വരാൻ പാടില്ലാത്ത links
// ഇവയിൽ page മാറുന്നില്ല (അല്ലെങ്കിൽ പുതിയ tab-ൽ ആണ് തുറക്കുന്നത്). Loader വന്നാൽ
// 10 sec screen മൂടിക്കിടക്കും. അതുകൊണ്ട് ഇവയ്ക്കെല്ലാം false ആയിരിക്കണം.
// ─────────────────────────────────────────────────────────────────────────────
describe("links that must not show it", () => {
  it("skips new tabs and downloads", () => {
    // target="_blank": പുതിയ tab-ൽ തുറക്കും, ഈ page അതുപോലെ നിൽക്കും
    expect(loaderFor(at("/"), link("/menu", { target: "_blank" }))).toBe(false);
    // download: file download ആകും, page മാറില്ല
    expect(loaderFor(at("/"), link("/menu", { download: true }))).toBe(false);
  });

  it("skips other websites", () => {
    // WhatsApp, YouTube പോലുള്ള പുറത്തെ sites: അവ നമ്മുടെ loader കാണിക്കേണ്ടതില്ല
    expect(loaderFor(at("/"), link("https://wa.me/971500000000"))).toBe(false);
  });

  it("skips files such as photos and PDFs", () => {
    // Event photo click ചെയ്താൽ photo viewer തുറക്കും (page മാറില്ല)
    expect(loaderFor(at("/events/x"), link("/images/events/x/photo-01.webp"))).toBe(false);
    // Menu PDF: browser file ആയി തുറക്കും
    expect(loaderFor(at("/"), link("/boat-seafood-menu.pdf"))).toBe(false);
  });

  it("skips links marked data-no-loader", () => {
    // data-no-loader ഉള്ള link: page-ൽ തന്നെ എന്തെങ്കിലും തുറക്കുന്നു (ഉദാ: menu-വിൽ
    // ഇരിക്കുമ്പോൾ "Order Online" dishes-ലേക്ക് scroll ചെയ്യുന്നു)
    expect(loaderFor(at("/menu"), link("/cart", { mark: "" }))).toBe(false);
    expect(loaderFor(at("/menu"), link("/cart", { mark: "true" }))).toBe(false);
  });

  it("skips the SEO Studio, the kitchen screen and the admin login", () => {
    // ഈ staff pages-ന് അവയുടേതായ loading ഉണ്ട്, അവിടെ നമ്മുടെ loader വേണ്ട
    expect(loaderFor(at("/"), link("/seo"))).toBe(false);
    expect(loaderFor(at("/admin"), link("/kitchen"))).toBe(false);
    expect(loaderFor(at("/seo/blog"), link("/menu"))).toBe(false);
    expect(loaderFor(at("/admin"), link("/admin/login"))).toBe(false);
    expect(loaderFor(at("/admin/login"), link("/admin"))).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 3: Restaurant table-ൽ ഇരിക്കുമ്പോൾ cart icon
// Table-ലെ QR code scan ചെയ്താൽ /menu?table=5 തുറക്കും. അവിടെ cart icon tap ചെയ്താൽ
// cart page-ലേക്ക് പോകില്ല, table-ന്റെ order drawer തുറക്കും. അതുകൊണ്ട് അവിടെ loader
// വരരുത്. മറ്റെല്ലാ page-ലും cart icon cart page തുറക്കും, അപ്പോൾ loader വരണം.
// (ഇന്ന് വന്ന "window is not defined" error fix ചെയ്തത് ഈ check browser-ലേക്ക് മാറ്റിയാണ്.)
// ─────────────────────────────────────────────────────────────────────────────
describe('the cart icon (data-no-loader="at-table")', () => {
  const cart = link("/cart", { mark: "at-table" });

  it("shows no loader at a restaurant table (it opens the table's order instead)", () => {
    expect(loaderFor(at("/menu?table=5"), cart)).toBe(false);
  });

  it("shows the loader everywhere else (it opens the cart page)", () => {
    expect(loaderFor(at("/menu"), cart)).toBe("page");
    expect(loaderFor(at("/events"), cart)).toBe("page");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ഭാഗം 4: Admin dashboard
// Admin-ൽ ഒരു page-ൽ നിന്ന് മറ്റൊന്നിലേക്ക് പോകുമ്പോൾ "admin" loader വരണം. ഇത്
// content ഭാഗം മാത്രം മൂടും, sidebar ഉപയോഗിക്കാം. Admin-ൽ നിന്ന് website-ലേക്ക്
// ("Back to Site") പോകുമ്പോൾ സാധാരണ full-page loader ("page") വരണം.
// ─────────────────────────────────────────────────────────────────────────────
describe("admin dashboard", () => {
  it("covers only the content area between admin pages", () => {
    expect(loaderFor(at("/admin"), link("/admin/menu"))).toBe("admin");
    expect(loaderFor(at("/admin/menu"), link("/admin/bookings"))).toBe("admin");
    expect(loaderFor(at("/admin/bookings"), link("/admin"))).toBe("admin");
  });

  it("covers the whole page when leaving the admin for the website", () => {
    expect(loaderFor(at("/admin/menu"), link("/"))).toBe("page");
  });
});
