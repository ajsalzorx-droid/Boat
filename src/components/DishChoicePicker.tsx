"use client";

import { ChevronDown, Flame, SlidersHorizontal, X } from "lucide-react";
import { choiceText, hasSpiceChoice, SPICE_LEVELS, type DishChoices } from "@/lib/dish-options";
import { useCart, type CartItem } from "@/context/CartContext";

// Spice level and "leave out" ingredients for one dish (src/lib/dish-options.ts). Used in the
// dish's details and to change a line in the cart. compact: the smaller version for cart lines.
// Shows nothing for a dish with no spice choice and no ingredients.
export default function DishChoicePicker({
  dish,
  value,
  onChange,
  compact = false,
}: {
  dish: { spice_choice?: boolean; category?: string; ingredients?: string[] };
  value: DishChoices;
  // An update from the latest choices, so quick taps in a row never undo each other
  onChange: (update: (prev: DishChoices) => DishChoices) => void;
  compact?: boolean;
}) {
  const spiceChoice = hasSpiceChoice(dish);
  const ingredients = dish.ingredients ?? [];
  const without = value.without ?? [];
  const toggleIngredient = (ing: string) =>
    onChange((prev) => {
      const w = prev.without ?? [];
      return { ...prev, without: w.includes(ing) ? w.filter((x) => x !== ing) : [...w, ing] };
    });

  const heading = `${compact ? "mb-2" : "mb-3"} flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[3px] text-navy/60`;
  const pill = compact ? "px-2.5 py-1 text-[12px]" : "px-3.5 py-1.5 text-[13px]";

  return (
    <>
      {spiceChoice && (
        <fieldset className={compact ? "mb-3" : "mb-6"}>
          <legend className={heading}>
            <Flame size={13} aria-hidden className="text-offer" /> Spice level{" "}
            <span className="normal-case tracking-normal font-normal text-navy/45">(optional)</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {SPICE_LEVELS.map((level, n) => {
              const on = value.spice === level;
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange((prev) => ({ ...prev, spice: prev.spice === level ? null : level }))}
                  className={`inline-flex items-center gap-1 rounded-full border transition-colors ${pill} ${
                    on ? "border-offer bg-offer text-white" : "border-navy/15 text-navy/75 hover:border-offer hover:text-offer"
                  }`}
                >
                  {/* 0 to 4 small flames: how hot */}
                  {n > 0 && (
                    <span aria-hidden className="flex">
                      {Array.from({ length: n }, (_, k) => <Flame key={k} size={11} className="-mx-[1px]" />)}
                    </span>
                  )}
                  {level}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {ingredients.length ? (
        <div className={compact ? "" : "mb-6"}>
          <h3 className={`${heading} !mb-1`}>Ingredients</h3>
          <p className={`${compact ? "mb-2" : "mb-3"} text-[12px] text-navy/50`}>Tap an ingredient to leave it out.</p>
          <ul className="flex flex-wrap gap-2">
            {ingredients.map((ing) => {
              const out = without.includes(ing);
              return (
                <li key={ing}>
                  <button
                    type="button"
                    aria-pressed={out}
                    aria-label={out ? `Add ${ing} back` : `Leave out ${ing}`}
                    onClick={() => toggleIngredient(ing)}
                    className={`inline-flex items-center gap-1.5 rounded-full transition-colors ${pill} ${
                      out ? "bg-navy/5 text-navy/40 ring-1 ring-navy/15" : "bg-cream text-navy/80 hover:bg-cream/70"
                    }`}
                  >
                    <span className={out ? "line-through" : ""}>{ing}</span>
                    {out ? <span className="text-[11px] font-semibold text-offer">removed</span> : <X size={12} aria-hidden className="text-navy/35" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </>
  );
}

// Does this dish have anything to choose?
export const canChoose = (dish: { spice_choice?: boolean; category?: string; ingredients?: string[] }) =>
  hasSpiceChoice(dish) || !!dish.ingredients?.length;

// On a cart line: what was chosen, and a button to change it. open / onToggle: the caller keeps
// which line's editor is open (one at a time), and shows CartLineChoicePanel under the line.
export function CartLineChoices({ line, open, onToggle }: { line: CartItem; open: boolean; onToggle: () => void }) {
  if (!canChoose(line.item)) return null;
  const chosen = choiceText(line.choices);
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
      {chosen && <span className="text-[13px] font-medium text-offer">{chosen}</span>}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`choices-${line.uid}`}
        className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[1.5px] text-ocean hover:text-navy"
      >
        <SlidersHorizontal size={12} aria-hidden />
        {open ? "Done" : chosen ? "Change" : "Spice & ingredients"}
        <ChevronDown size={12} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
    </div>
  );
}

// "In your order": every cart line of this dish with its choices, e.g. "1 × Mild · No Garlic".
// On the menu's dish card and in the dish's details, so a choice is never out of sight.
export function InOrderNote({ dishId, className = "" }: { dishId: string; className?: string }) {
  const { cart } = useCart();
  const mine = cart.filter((c) => c.item.id === dishId);
  if (!mine.length) return null;
  return (
    <div className={`rounded-lg border border-ocean/30 bg-ocean/5 px-3 py-2 text-[12px] text-navy/80 ${className}`}>
      <p className="mb-1 text-[9px] font-bold uppercase tracking-[2px] text-navy/55">In your order</p>
      <ul className="space-y-0.5">
        {mine.map((c) => (
          <li key={c.uid}>
            <b className="font-semibold text-navy">{c.quantity} ×</b>{" "}
            {choiceText(c.choices) ? <span className="font-medium text-offer">{choiceText(c.choices)}</span> : <span className="text-navy/60">As the chef makes it</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

// The picker for a cart line; each tap saves at once (changeChoices, src/context/CartContext.tsx)
export function CartLineChoicePanel({ line, className = "" }: { line: CartItem; className?: string }) {
  const { changeChoices } = useCart();
  return (
    <div id={`choices-${line.uid}`} className={`rounded-xl border border-navy/10 bg-cream/30 p-3 sm:p-4 ${className}`}>
      <DishChoicePicker compact dish={line.item} value={line.choices ?? {}} onChange={(update) => changeChoices(line.uid, update)} />
    </div>
  );
}
