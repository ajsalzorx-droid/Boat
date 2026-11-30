import { Ban, Flame } from "lucide-react";
import type { DishChoices } from "@/lib/dish-options";

// The customer's choices for a dish line, as small badges: the spice level, then each ingredient
// left out ("No Garlic"). Nothing when there are none. big: the kitchen screen, read from a distance.
export default function DishChoiceNote({ item, big = false, className = "" }: { item: DishChoices; big?: boolean; className?: string }) {
  if (!item.spice && !item.without?.length) return null;
  const badge = `inline-flex items-center gap-1 rounded-full font-semibold leading-none ${big ? "px-2.5 py-1 text-[13px]" : "px-2 py-0.5 text-[11px]"}`;
  const icon = big ? 13 : 11;
  return (
    <span className={`flex flex-wrap gap-1 ${className}`}>
      {item.spice && (
        <span className={`${badge} bg-offer/10 text-offer`}>
          <Flame size={icon} aria-hidden /> {item.spice}
        </span>
      )}
      {item.without?.map((ing) => (
        <span key={ing} className={`${badge} bg-navy/10 text-navy`}>
          <Ban size={icon} aria-hidden /> No {ing}
        </span>
      ))}
    </span>
  );
}
