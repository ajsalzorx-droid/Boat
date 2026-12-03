"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import PageLoader from "@/components/PageLoader";
import { GAME_EVENT } from "@/lib/play-game";

// The loading screen (src/components/PageLoader.tsx) the moment a link on this site is tapped,
// until the new page (or its own loading.tsx screen, which looks the same) is on screen, i.e. the
// URL changes. It replaced a thin bar across the top. It never shows for new tabs, downloads,
// files (photos, PDFs), same-page #anchor links, or links marked data-no-loader (ones whose click
// opens something on the page instead of a new page, e.g. the cart drawer at a table).
// In the admin dashboard it covers only the content area (the sidebar stays usable) until the new
// admin page is in; that page's own shimmer placeholders then show while its lists load.
// Not in the SEO Studio or the kitchen screen, nor on the admin login page.
const STAFF = /^\/(seo|kitchen)(\/|$)/;
const ADMIN = /^\/admin(\/|$)/;
const LOGIN = /^\/admin\/login(\/|$)/;
const FILE = /\.[a-z0-9]{2,5}$/i; // /menu.pdf, /images/x.webp: opened as a file, not a page

export default function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // false, or where it shows: over the whole page, or over the admin content
  const [loading, setLoading] = useState<false | "page" | "admin">(false);

  // Clicks on internal links start it (captured early, before the router handles them)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const from = window.location.pathname;
      if (STAFF.test(from) || LOGIN.test(from)) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      // Marked: data-no-loader never shows it; data-no-loader="at-table" not at a restaurant table
      // (the menu's ?table=, where the cart icon opens the table's order instead of a page)
      const mark = a.closest("[data-no-loader]")?.getAttribute("data-no-loader");
      if (mark !== undefined && mark !== null) {
        const atTable = window.location.pathname === "/menu" && new URLSearchParams(window.location.search).has("table");
        if (mark !== "at-table" || atTable) return;
      }
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || STAFF.test(url.pathname) || LOGIN.test(url.pathname) || FILE.test(url.pathname)) return;
      // Same page, or only a #hash change: no navigation to wait for
      if (url.pathname === from && url.search === window.location.search) return;
      // Admin to admin: over the content only. Anything else (also "Back to Site"): the whole page
      setLoading(ADMIN.test(from) && ADMIN.test(url.pathname) ? "admin" : "page");
    };
    // A Play link that opens the game right on this page (src/lib/play-game.ts) is no navigation;
    // the game shows its own loading screen while it downloads
    const onGame = () => setLoading(false);
    document.addEventListener("click", onClick, true);
    window.addEventListener(GAME_EVENT, onGame);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(GAME_EVENT, onGame);
    };
  }, []);

  // The new page is in (or its loading.tsx screen, which takes over): this one goes.
  // (Worked out while rendering, React's way to reset state when a value changes)
  const route = `${pathname}?${searchParams.toString()}`;
  const [shownRoute, setShownRoute] = useState(route);
  if (route !== shownRoute) {
    setShownRoute(route);
    setLoading(false);
  }

  // Safety net: a navigation that never completes must not leave the screen covered
  useEffect(() => {
    if (!loading) return;
    const t = window.setTimeout(() => setLoading(false), 10000);
    return () => window.clearTimeout(t);
  }, [loading]);

  return loading ? <PageLoader place={loading} /> : null;
}
