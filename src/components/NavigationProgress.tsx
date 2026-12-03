"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import PageLoader from "@/components/PageLoader";
import { GAME_EVENT } from "@/lib/play-game";
import { loaderFor, type LoaderPlace } from "@/lib/nav-loader";

// The loading screen (src/components/PageLoader.tsx) the moment a link on this site is tapped,
// until the new page (or its own loading.tsx screen, which looks the same) is on screen, i.e. the
// URL changes. It replaced a thin bar across the top. Which links show it, and where (the whole
// page, or only the admin dashboard's content), is decided by loaderFor (src/lib/nav-loader.ts).
// In the admin, the new page's own shimmer placeholders then show while its lists load.

export default function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState<LoaderPlace>(false);

  // Clicks on internal links start it (captured early, before the router handles them)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a) return;
      const place = loaderFor(new URL(window.location.href), {
        href: a.href,
        target: a.target,
        download: a.hasAttribute("download"),
        mark: a.closest("[data-no-loader]")?.getAttribute("data-no-loader") ?? null,
      });
      if (place) setLoading(place);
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
