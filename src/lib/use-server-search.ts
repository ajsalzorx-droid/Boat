"use client";

import { useEffect, useState } from "react";

// A search box on the customer pages that asks the server, without lag (the admin pages use
// src/app/admin/use-admin-list.ts, which also reports lost logins):
// - Debounced: the server is asked once typing pauses (DEBOUNCE_MS), not on every key.
// - Abortable: each request has its own AbortController; newer typing aborts the one on its way, so
//   an old, slow answer never replaces a newer one. A request that hangs is aborted after TIMEOUT_MS.
// - The last answer stays on screen until the new one arrives (no flash of "nothing found").
// url(query) gives the GET address for a search (it answers { ok: true, data }); null = no server
// for this search (then it counts as failed, and the page searches what it has).
// failed: the server could not be asked (offline, timeout, too many searches): the page can fall
// back to searching what it already has.

const DEBOUNCE_MS = 300;
const TIMEOUT_MS = 10_000;

export function useServerSearch<D>(url: (query: string) => string | null) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState(""); // what was last searched
  const [answer, setAnswer] = useState<{ query: string; data: D | null; failed: boolean } | null>(null);

  useEffect(() => {
    const q = input.trim();
    if (q === query) return;
    const timer = setTimeout(() => setQuery(q), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input, query]);

  useEffect(() => {
    const address = query ? url(query) : null;
    if (!address) return;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, TIMEOUT_MS);
    fetch(address, { signal: controller.signal, cache: "no-store" })
      .then((r) => r.json() as Promise<{ ok: boolean; data?: D }>)
      .then((res) => setAnswer({ query, data: res.ok ? (res.data ?? null) : null, failed: !res.ok }))
      .catch(() => {
        // Aborted by newer typing: that search's answer is the one wanted
        if (controller.signal.aborted && !timedOut) return;
        setAnswer({ query, data: null, failed: true });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new search only for a new query
  }, [query]);

  const searching = !!query;
  return {
    /** The text in the box */
    input,
    setInput,
    /** The search the answer is for ("" = none) */
    query,
    /** Typed but not searched yet, or the answer is on its way */
    busy: input.trim() !== query || (searching && url(query) !== null && answer?.query !== query),
    /** The latest answer while searching (may be for the previous text until the new one comes) */
    data: searching ? (answer?.data ?? null) : null,
    /** The server could not answer this search */
    failed: searching && (url(query) === null || (answer?.query === query && answer.failed)),
    /** Search now (Enter), without waiting for the pause */
    searchNow: () => setQuery(input.trim()),
    clear: () => {
      setInput("");
      setQuery("");
    },
  };
}
