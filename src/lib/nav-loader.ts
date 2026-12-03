// When a tapped link shows the loading screen, and where (src/components/NavigationProgress.tsx).
// A plain function of the page's address and the link, so it can be tested (nav-loader.test.ts).
//
//   "page":  over the whole page (the website, and leaving the admin for the website)
//   "admin": over the admin dashboard's content only (admin page to admin page)
//   false:   no loading screen
//
// Never for: new tabs, downloads, other sites, files (photos, PDFs), the same page or only a
// #hash change, the SEO Studio, the kitchen screen, the admin login, and links marked
// data-no-loader (they open something on the page instead of a new page).
// data-no-loader="at-table" skips it only at a restaurant table (the menu's ?table=), where the
// cart icon opens the table's order instead of the cart page.

export type LoaderPlace = false | "page" | "admin";

export type TappedLink = {
  href: string; // the link's full address (a.href)
  target?: string; // "_blank" opens a new tab
  download?: boolean;
  mark?: string | null; // its data-no-loader value (or a parent's); null = not marked
};

const STAFF = /^\/(seo|kitchen)(\/|$)/;
const ADMIN = /^\/admin(\/|$)/;
const LOGIN = /^\/admin\/login(\/|$)/;
const FILE = /\.[a-z0-9]{2,5}$/i; // /menu.pdf, /images/x.webp: opened as a file, not a page

export function loaderFor(current: URL, link: TappedLink): LoaderPlace {
  const from = current.pathname;
  if (STAFF.test(from) || LOGIN.test(from)) return false;
  if (link.target === "_blank" || link.download) return false;
  if (link.mark !== undefined && link.mark !== null) {
    const atTable = from === "/menu" && current.searchParams.has("table");
    if (link.mark !== "at-table" || atTable) return false;
  }
  let url: URL;
  try {
    url = new URL(link.href, current);
  } catch {
    return false;
  }
  if (url.origin !== current.origin || STAFF.test(url.pathname) || LOGIN.test(url.pathname) || FILE.test(url.pathname)) return false;
  // Same page, or only a #hash change: no navigation to wait for
  if (url.pathname === from && url.search === current.search) return false;
  return ADMIN.test(from) && ADMIN.test(url.pathname) ? "admin" : "page";
}
