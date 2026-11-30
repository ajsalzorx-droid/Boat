"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLive } from "@/lib/use-live";

// The website, kept current while it is open: when staff save content (menu, offers, events,
// daily catch, site text: refreshSite -> a "site" event, src/lib/live-bus.ts), the page on screen
// fetches its new version in place (router.refresh: no reload, scroll and cart stay).
// It starts only once the page is idle, so it never competes with the page's own loading (Google
// and page speed see the same page as before), and not on the staff areas (they have their own).
const STAFF = /^\/(admin|seo|kitchen)(\/|$)/;

export default function LiveSiteRefresh() {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const start = () => setReady(true);
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(start, { timeout: 8000 });
      return () => (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const t = setTimeout(start, 4000);
    return () => clearTimeout(t);
  }, []);
  useLive(["site"], () => router.refresh(), ready && !STAFF.test(pathname));
  return null;
}
