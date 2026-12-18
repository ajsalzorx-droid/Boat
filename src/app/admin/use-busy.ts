"use client";

import { useCallback, useRef, useState } from "react";

// Which actions are running now, by a key such as `${id}:confirm`, so that button shows a spinner
// and is disabled (a second tap does not send it twice). run() marks the key, waits for the
// action and clears it, even if the action throws.
export function useBusy() {
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());
  const running = useRef(new Set<string>());

  const run = useCallback(async <T,>(key: string, action: () => Promise<T>): Promise<T | undefined> => {
    if (running.current.has(key)) return undefined; // already running: ignore the second tap
    running.current.add(key);
    setKeys(new Set(running.current));
    try {
      return await action();
    } finally {
      running.current.delete(key);
      setKeys(new Set(running.current));
    }
  }, []);

  // is("abc:confirm") for one button; anyFor("abc") while anything runs for that card
  const is = (key: string) => keys.has(key);
  const anyFor = (id: string) => [...keys].some((k) => k === id || k.startsWith(`${id}:`));
  return { run, is, anyFor };
}
