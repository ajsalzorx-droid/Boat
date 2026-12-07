"use client";

import { useEffect, useState } from "react";
import { actionFailed } from "./client-helpers";
import { toast } from "./Toaster";

// Server-side search for the admin screens (Menu, Daily Catch, Game Claims), without lag.
// - useDebouncedSearch: typing is debounced (DEBOUNCE_MS), so the server is asked once the
//   user pauses, not on every key. Enter searches straight away.
// - useAbortableFetch: every request gets its own AbortController. A newer search, page or
//   reload aborts the one still running, so an old, slow answer can never replace newer
//   results. Requests that hang are aborted after TIMEOUT_MS and the user is told.
//   The data on screen stays until the new answer arrives (no "Loading..." flash).
// - useAdminList: both together for a paged table.

const DEBOUNCE_MS = 300;

// Sent by the admin layout when something new comes in (a booking, an order, the kitchen): every
// list on screen loads again at once, instead of at its next timed check
export const ADMIN_UPDATE_EVENT = "boat-admin-update";
const TIMEOUT_MS = 15_000;

type ApiResult<D> = { ok: true; data: D } | { ok: false; error: string; status?: number };

export function useDebouncedSearch(onSearch?: (query: string) => void) {
  const [input, setInput] = useState(""); // what is in the search box
  const [query, setQuery] = useState(""); // what was last searched

  const run = (q: string) => {
    setQuery(q);
    onSearch?.(q);
  };

  useEffect(() => {
    const q = input.trim();
    if (q === query) return;
    const timer = setTimeout(() => run(q), DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run only changes state
  }, [input, query]);

  return {
    /** The text in the box */
    search: input,
    setSearch: setInput,
    /** The search the results are for */
    query,
    /** Typed but not searched yet (typing hasn't paused) */
    typing: input.trim() !== query,
    /** Enter: search now, don't wait for the pause */
    searchNow: () => {
      const q = input.trim();
      if (q !== query) run(q);
    },
    clearSearch: () => {
      setInput("");
      if (query) run("");
    },
  };
}

// GET `url` (an /api/admin route) whenever it changes or reload() is called.
// `pending`: a request is on its way. `changing`: the url differs from the data on screen
// (a new search, filter or page, not a background refresh).
// pollMs: fetch again every so often while the tab is in view (live lists: orders, deliveries)
export function useAbortableFetch<D>(url: string, opts: { onData?: (data: D) => boolean | void; pollMs?: number } = {}) {
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState<D | null>(null);
  const [shown, setShown] = useState<{ url: string; key: number } | null>(null);

  // Something new came in (a notification): load again now
  useEffect(() => {
    const again = () => setReloadKey((k) => k + 1);
    window.addEventListener(ADMIN_UPDATE_EVENT, again);
    return () => window.removeEventListener(ADMIN_UPDATE_EVENT, again);
  }, []);

  useEffect(() => {
    if (!opts.pollMs) return;
    const timer = setInterval(() => {
      if (!document.hidden) setReloadKey((k) => k + 1);
    }, opts.pollMs);
    const onVisible = () => {
      if (!document.hidden) setReloadKey((k) => k + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [opts.pollMs]);

  useEffect(() => {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, TIMEOUT_MS);
    // A background refresh of what is already on screen only reports a lost login, not every
    // hiccup (it runs again soon); a new search/page reports any error.
    const refresh = shown?.url === url;

    fetch(url, { signal: controller.signal, cache: "no-store" })
      .then((r) => r.json() as Promise<ApiResult<D>>)
      .then((res) => {
        if (!res.ok) {
          if (!refresh || res.status === 401) actionFailed(res);
          setShown({ url, key: reloadKey });
          return;
        }
        // onData can return false to skip these rows (e.g. it moved to another page instead)
        if (opts.onData?.(res.data) === false) return;
        setData(res.data);
        setShown({ url, key: reloadKey });
      })
      .catch(() => {
        // Aborted because something newer was asked for: nothing to tell anyone
        if (controller.signal.aborted && !timedOut) return;
        if (!refresh)
          toast(timedOut ? "The server is taking too long. Please try again." : "Could not load the list. Check the connection and try again.", "error");
        setShown({ url, key: reloadKey });
      })
      .finally(() => clearTimeout(timer));

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch only for a new url or reload
  }, [url, reloadKey]);

  return {
    data,
    /** Nothing loaded yet (first visit) */
    loading: shown === null,
    pending: shown?.url !== url || shown?.key !== reloadKey,
    changing: shown?.url !== url,
    /** Fetch again (after add, edit or delete, or a timed refresh) */
    reload: () => setReloadKey((k) => k + 1),
    /** Change what is on screen now, before the server answers (see useAdminList's change) */
    mutate: (fn: (d: D) => D) => setData((d) => (d === null ? d : fn(d))),
  };
}

// A paged admin table with search: GET endpoint?page&size&q -> { items, total }
export function useAdminList<T>(endpoint: string, pageSize: number) {
  const [page, setPage] = useState(0);
  const s = useDebouncedSearch(() => setPage(0)); // a new search starts on page 1

  const url = `${endpoint}?${new URLSearchParams({ page: String(page), size: String(pageSize), q: s.query })}`;
  const f = useAbortableFetch<{ items: T[]; total: number }>(url, {
    onData: ({ items, total }) => {
      // The page no longer exists (e.g. its items were deleted): go to the last one that does
      if (items.length === 0 && total > 0 && page > 0) {
        setPage(Math.max(Math.ceil(total / pageSize) - 1, 0));
        return false;
      }
    },
  });

  return {
    items: f.data?.items ?? [],
    total: f.data?.total ?? 0,
    page,
    query: s.query,
    loading: f.loading,
    /** A search or page is on its way (or typing hasn't paused yet) */
    busy: s.typing || f.pending,
    search: s.search,
    setSearch: s.setSearch,
    searchNow: s.searchNow,
    clearSearch: s.clearSearch,
    goToPage: setPage,
    reload: f.reload,
    /**
     * Show an add, edit or delete at once, while the server saves it: the rows on screen change
     * now, then a reload brings the saved ones (an added row's real id). If the server refuses,
     * the reload puts the list back as it was. Rows added here have an id starting PENDING_ID.
     */
    change: (fn: (items: T[]) => T[]) =>
      f.mutate(({ items, total }) => {
        const next = fn(items);
        return { items: next, total: Math.max(0, total + next.length - items.length) };
      }),
  };
}

// Page numbers for a list that already came whole from the server (Fish, Cooking Styles, Events,
// Offers, Menu Categories): shows `size` rows at a time. A new search (resetKey) goes back to
// page 1; when rows are deleted and the page is empty, it steps back to the last page that has rows.
export function usePaged<T>(rows: T[], size: number, resetKey = "") {
  const [page, setPage] = useState(0);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setPage(0);
  }
  const last = Math.max(Math.ceil(rows.length / size) - 1, 0);
  const shown = Math.min(page, last);
  return {
    page: shown,
    size,
    total: rows.length,
    /** The rows on this page */
    rows: rows.slice(shown * size, shown * size + size),
    /** Where this page starts in the whole list (for a row's place in the full order) */
    offset: shown * size,
    goToPage: setPage,
  };
}

// The id of a row shown before the server has saved it (its controls wait for the real one)
export const PENDING_ID = "pending-";
export const pendingId = () => `${PENDING_ID}${Date.now()}`;
export const isPending = (id: unknown) => typeof id === "string" && id.startsWith(PENDING_ID);
// For such a row: faded, its buttons not clickable yet
export const PENDING_ROW = "opacity-50 pointer-events-none animate-pulse";
