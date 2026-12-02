"use client";

import { useEffect, useState } from "react";
import { Fish, X } from "lucide-react";
import { CLAIM_AWAY_MINUTES } from "@/lib/game-claims";
import { clearGameLeft, readGameLeft } from "@/lib/play-game";

const AWAY_MS = CLAIM_AWAY_MINUTES * 60_000;

// "Your race is still on": the game was closed while a discount claim was being played. Its races
// end after CLAIM_AWAY_MINUTES away, so this counts down and takes the player back in one tap
export default function GameInProgress({ onResume, raised }: { onResume: () => void; raised?: boolean }) {
  const [leftAt, setLeftAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only known in the browser
    setLeftAt(readGameLeft());
  }, []);

  const remaining = leftAt === null ? 0 : leftAt + AWAY_MS - now;
  useEffect(() => {
    if (leftAt === null) return;
    if (remaining <= 0) {
      clearGameLeft();
      return;
    }
    const t = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(t);
  }, [leftAt, remaining]);

  if (leftAt === null || remaining <= 0) return null;

  const secs = Math.ceil(remaining / 1000);
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const dismiss = () => {
    clearGameLeft();
    setLeftAt(null);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-4 md:left-8 z-40 w-[min(20rem,calc(100vw-6.5rem))] md:w-80 transition-all duration-500 ${raised ? "bottom-32 md:bottom-8" : "bottom-5 md:bottom-8"}`}
    >
      <div className="relative flex items-center gap-3 rounded-2xl bg-navy text-cream pl-3 pr-9 py-3 shadow-2xl font-jost">
        <span className="relative shrink-0 w-10 h-10 rounded-full bg-ocean text-navy flex items-center justify-center">
          <Fish size={20} aria-hidden />
          <span aria-hidden className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-offer ring-2 ring-navy motion-safe:animate-pulse" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-bold leading-tight">Your race is still on!</span>
          <span className="block text-[12px] text-cream/75 leading-snug">
            Back in <span className="tabular-nums font-bold text-cream">{clock}</span> to keep your discount races
          </span>
          <button
            type="button"
            onClick={() => {
              dismiss();
              onResume();
            }}
            className="mt-1.5 inline-flex items-center rounded-full bg-ocean text-navy px-3 py-1 text-[11px] font-bold uppercase tracking-[1px] whitespace-nowrap hover:bg-white transition-colors"
          >
            Back to the race
          </button>
        </span>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Hide this notice"
          className="absolute top-2 right-2 w-7 h-7 rounded-full text-cream/60 hover:text-cream hover:bg-white/10 flex items-center justify-center"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
