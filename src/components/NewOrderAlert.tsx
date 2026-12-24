"use client";

import { useEffect, useSyncExternalStore } from "react";
import { BellRing, VolumeX } from "lucide-react";

// The new order notice on the kitchen and weight taker screens. It stays until somebody taps it
// (a note that fades after 3 seconds is missed by a person busy at the stove or the scale), and the
// browser tab's title says it too, for a screen that is open behind another tab.
//
// Until the page has been tapped once, browsers refuse to play any sound: a small note says so.
const onFirstTap = (changed: () => void) => {
  const events = ["click", "pointerup", "keyup"] as const;
  events.forEach((e) => window.addEventListener(e, changed));
  return () => events.forEach((e) => window.removeEventListener(e, changed));
};
const soundAllowed = () => navigator.userActivation?.hasBeenActive ?? true;

export default function NewOrderAlert({ title, lines, onView }: { title: string; lines: string[]; onView: () => void }) {
  const canSound = useSyncExternalStore(onFirstTap, soundAllowed, () => true);
  const count = lines.length;

  useEffect(() => {
    if (!count) return;
    const before = document.title;
    document.title = `(${count}) ${title}`;
    return () => {
      document.title = before;
    };
  }, [count, title]);

  return (
    <>
      {!canSound && (
        <p className="mb-6 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-800">
          <VolumeX size={16} className="shrink-0" aria-hidden /> Tap anywhere once to turn on the sound for new orders.
        </p>
      )}
      <div aria-live="assertive" className="fixed inset-x-4 top-4 z-40 mx-auto max-w-lg">
        {count > 0 && (
          <div className="flex items-center gap-3 rounded-xl border-2 border-ocean bg-navy p-4 text-white shadow-2xl">
            <BellRing size={26} className="shrink-0 animate-pulse text-ocean" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-bold">{count > 1 ? `${count} × ${title}` : title}</p>
              {lines.slice(0, 3).map((l, i) => (
                <p key={i} className="truncate text-sm text-white/80">{l}</p>
              ))}
              {count > 3 && <p className="text-sm text-white/60">and {count - 3} more</p>}
            </div>
            <button type="button" onClick={onView} className="shrink-0 rounded-lg bg-ocean px-5 py-2.5 text-sm font-bold text-navy transition-colors hover:bg-white">
              View
            </button>
          </div>
        )}
      </div>
    </>
  );
}
