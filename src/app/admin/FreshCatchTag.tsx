import { Waves } from "lucide-react";
import { choiceText } from "@/lib/dish-options";
import type { FreshCatchInfo } from "@/lib/fresh-catch";

// The "Fresh Catch" tag on a booking or delivery card that came from the fresh catch order form
// (/fresh-catch, src/lib/fresh-catch.ts)
export function FreshCatchTag() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-ocean/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-navy whitespace-nowrap">
      <Waves size={11} aria-hidden /> Fresh Catch
    </span>
  );
}

// What the customer chose: the fish, style, spice, ingredients left out, and their note
export function FreshCatchDetails({ fc }: { fc: FreshCatchInfo }) {
  const choices = choiceText(fc);
  return (
    <div className="rounded-lg border border-ocean/25 bg-ocean/5 px-3 py-2.5 text-sm">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <FreshCatchTag />
        <span className="font-semibold text-navy">{fc.name}</span>
        <span className="text-navy/70">· {fc.style} style</span>
        {fc.cooking && <span className="text-navy/70">· {fc.cooking}</span>}
      </div>
      {fc.discount ? <p className="text-xs text-offer">{fc.discount}% offer on the fish</p> : null}
      {fc.charge ? <p className="text-xs text-navy/70">Includes AED {fc.charge} processing charge</p> : null}
      {choices && <p className="text-xs text-navy/70">{choices}</p>}
      {fc.note && <p className="mt-1 text-xs text-navy/80 break-words">Note: {fc.note}</p>}
    </div>
  );
}
