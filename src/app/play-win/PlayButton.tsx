"use client";

import { Play } from "lucide-react";
import { GAME_HREF, playGame } from "@/lib/play-game";

// The big Play button: opens Catbo Racing over this page (src/components/FloatingActions.tsx). If the
// game can't open here, it goes to the homepage with the game open.
export default function PlayButton({ label = "Play now", className = "" }: { label?: string; className?: string }) {
  return (
    <a
      href={GAME_HREF}
      onClick={(e) => playGame(e)}
      className={`group inline-flex max-w-full items-center justify-center gap-2.5 sm:gap-3 whitespace-nowrap rounded-full bg-[#C49A3C] pl-3 pr-5 sm:px-9 py-3.5 sm:py-4 font-jost text-[12px] sm:text-[13px] font-bold uppercase tracking-[1px] min-[380px]:tracking-[1.5px] sm:tracking-[3px] text-navy no-underline shadow-[0_10px_30px_-8px_rgba(196,154,60,0.7)] transition-all hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_14px_34px_-8px_rgba(196,154,60,0.8)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C49A3C] ${className}`}
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy text-[#C49A3C] transition-transform group-hover:scale-110">
        <Play size={15} fill="currentColor" aria-hidden />
      </span>
      {/* One line always: smaller spacing on phones so the longest label fits */}
      <span className="truncate">{label}</span>
    </a>
  );
}
