"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Minus, Plus, Search, SlidersHorizontal, UtensilsCrossed } from "lucide-react";
import { formatPrice } from "@/lib/offers";
import { MAX_PREORDER_QTY, type PreorderLine } from "@/lib/bookings";
import { choiceKey, choiceText, hasChoices, savedChoices, type DishChoices } from "@/lib/dish-options";
import DishChoicePicker, { canChoose } from "@/components/DishChoicePicker";
import { useServerSearch } from "@/lib/use-server-search";
import { searchList } from "@/lib/search-match";

export type PreorderDish = {
  id: string;
  name: string;
  category: string;
  image: string;
  price: number; // menu price
  offerPrice: number; // price now (offer applied)
  discount: number; // % off, 0 = none
  ingredients?: string[]; // the customer can leave any of these out
  spice_choice?: boolean; // the customer can pick a spice level (src/lib/dish-options.ts)
};

// "Pre-order dishes" in the booking form: search the menu and pick quantities. Optional; the
// list opens on demand so the form stays short. The server prices the dishes again on sending.
// The search runs on the server (GET /api/menu/search, debounced and abortable: src/lib/use-server-search.ts);
// a typo still finds dishes starting with its first two letters. If the server can't be reached,
// the same rule runs on the dishes already here.
export default function PreorderPicker({
  dishes,
  value,
  onChange,
}: {
  dishes: PreorderDish[];
  value: PreorderLine[];
  onChange: (lines: PreorderLine[]) => void;
}) {
  const [open, setOpen] = useState(value.length > 0);
  // The latest lines, also between two quick taps before the form re-renders (so the second
  // tap never works from an old list and undoes the first)
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  const change = (next: PreorderLine[]) => {
    latest.current = next;
    onChange(next);
  };
  const search = useServerSearch<string[]>((q) => `/api/menu/search?${new URLSearchParams({ q })}`);

  // A dish can have several lines (e.g. from the cart: one "Mild", one "Extra Spicy"). The count is
  // all of them. The first line is the one edited here: + adds to it, "Spice & ingredients" changes
  // its choices; − takes from the last line first.
  const qty = (id: string) => value.filter((l) => l.id === id).reduce((n, l) => n + l.quantity, 0);
  const setQty = (id: string, quantity: number) => {
    const value = latest.current;
    const delta = Math.max(0, Math.min(MAX_PREORDER_QTY, quantity)) - qty(id);
    if (!delta) return;
    const first = value.find((l) => l.id === id);
    if (delta > 0) {
      change(first ? value.map((l) => (l === first ? { ...l, quantity: Math.min(MAX_PREORDER_QTY, l.quantity + delta) } : l)) : [...value, { id, quantity: delta }]);
      return;
    }
    let left = -delta;
    const order = value.filter((l) => l.id === id).reverse();
    const less = new Map<typeof value[number], number>();
    for (const l of order) {
      if (!left) break;
      const take = Math.min(left, l.quantity);
      less.set(l, take);
      left -= take;
    }
    change(value.map((l) => ({ ...l, quantity: l.quantity - (less.get(l) ?? 0) })).filter((l) => l.quantity > 0));
  };
  const choicesOf = (id: string) => value.filter((l) => l.id === id && hasChoices(l)).map((l) => `${l.quantity} × ${choiceText(l)}`);

  // The dish whose "Spice & ingredients" is open
  const [editing, setEditing] = useState<string | null>(null);
  // Change the first line's choices; a line that ends up the same as another of the dish joins it
  const changeChoices = (id: string, update: (prev: DishChoices) => DishChoices) => {
    const value = latest.current;
    const first = value.find((l) => l.id === id);
    if (!first) return;
    // Only the id and quantity carry over: a spice turned off or the last ingredient put back must go
    const next: PreorderLine = { id: first.id, quantity: first.quantity, ...savedChoices(update(first)) };
    const twin = value.find((l) => l !== first && l.id === id && choiceKey(l) === choiceKey(next));
    if (twin) {
      change(value.filter((l) => l !== twin).map((l) => (l === first ? { ...next, quantity: Math.min(MAX_PREORDER_QTY, next.quantity + twin.quantity) } : l)));
      return;
    }
    change(value.map((l) => (l === first ? next : l)));
  };

  const count = value.reduce((sum, l) => sum + l.quantity, 0);
  const total = value.reduce((sum, l) => sum + (dishes.find((d) => d.id === l.id)?.offerPrice ?? 0) * l.quantity, 0);
  const found = search.data ? new Set(search.data) : null;
  const shown = !search.query
    ? dishes
    : search.failed
      ? searchList(dishes, search.query, (d) => [d.name, d.category]).items
      : found
        ? dishes.filter((d) => found.has(d.id))
        : dishes; // the first answer is on its way

  if (!dishes.length) return null;

  return (
    <div className="rounded-xl border border-navy/10 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 py-3 bg-cream/50 text-left hover:bg-cream transition-colors"
      >
        <UtensilsCrossed size={16} className="text-navy/60 shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block text-[9px] sm:text-[10px] tracking-[2px] uppercase font-bold text-navy/70">
            Pre-order Dishes <span className="normal-case tracking-normal font-normal">(optional)</span>
          </span>
          <span className="block text-[12px] text-navy/60 truncate">
            {count ? `${count} ${count === 1 ? "dish" : "dishes"} · AED ${formatPrice(Math.round(total * 100) / 100)}` : "Choose from our menu so it's ready when you arrive"}
          </span>
        </span>
        <ChevronDown size={18} className={`text-navy/50 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="border-t border-navy/10">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-navy/10">
            <Search size={15} className="text-navy/40 shrink-0" />
            <input
              type="search"
              value={search.input}
              onChange={(e) => search.setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault(); // not the booking form's submit
                  search.searchNow();
                }
                if (e.key === "Escape" && search.input) search.clear();
              }}
              maxLength={60}
              autoComplete="off"
              placeholder="Search for a dish"
              aria-label="Search dishes"
              className="w-full bg-transparent text-[14px] text-navy placeholder:text-navy/30 outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {search.busy && <span aria-hidden className="w-4 h-4 shrink-0 border-2 border-ocean border-t-transparent rounded-full animate-spin" />}
          </div>
          <ul aria-busy={search.busy} className={`divide-y divide-navy/5 transition-opacity duration-150 ${search.busy && search.query ? "opacity-60" : ""}`}>
            {shown.length === 0 ? (
              <li className="px-4 py-4 text-[13px] text-navy/40 text-center">No dishes found.</li>
            ) : (
              shown.map((d) => {
                const n = qty(d.id);
                const choosing = editing === d.id && n > 0;
                const first = value.find((l) => l.id === d.id);
                return (
                  <li key={d.id} className={`px-3 sm:px-4 py-2.5 ${n ? "bg-ocean/5" : ""}`}>
                    <div className="flex items-center gap-3">
                    {d.image ? (
                      <img src={d.image} alt="" loading="lazy" className="w-11 h-11 rounded-md object-cover shrink-0 bg-cream" />
                    ) : (
                      <div className="w-11 h-11 rounded-md bg-cream shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-medium text-navy leading-snug line-clamp-2">{d.name}</p>
                      {choicesOf(d.id).map((c) => (
                        <p key={c} className="text-[11px] font-medium text-offer leading-snug">{c}</p>
                      ))}
                      {/* Added: choose how it is made (spice level, ingredients left out) */}
                      {n > 0 && canChoose(d) && (
                        <button
                          type="button"
                          onClick={() => setEditing(choosing ? null : d.id)}
                          aria-expanded={choosing}
                          className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[1px] text-ocean hover:text-navy"
                        >
                          <SlidersHorizontal size={11} aria-hidden />
                          {choosing ? "Done" : first && hasChoices(first) ? "Change" : "Spice & ingredients"}
                          <ChevronDown size={11} aria-hidden className={`transition-transform ${choosing ? "rotate-180" : ""}`} />
                        </button>
                      )}
                      <p className="text-[12px] text-navy/60">
                        {d.discount ? (
                          <>
                            <span className="line-through mr-1.5">AED {formatPrice(d.price)}</span>
                            <span className="text-offer font-semibold">AED {formatPrice(d.offerPrice)}</span>
                          </>
                        ) : (
                          <>AED {formatPrice(d.price)}</>
                        )}
                      </p>
                    </div>
                    {n ? (
                      <div className="flex items-center border border-navy/20 rounded-full shrink-0 bg-white">
                        <button type="button" onClick={() => setQty(d.id, n - 1)} aria-label={`One less ${d.name}`} className="p-1.5 text-navy/60 hover:text-navy">
                          <Minus size={14} />
                        </button>
                        <span className="w-6 text-center text-[12px] font-bold text-navy" aria-live="polite">{n}</span>
                        <button type="button" onClick={() => setQty(d.id, n + 1)} disabled={n >= MAX_PREORDER_QTY} aria-label={`One more ${d.name}`} className="p-1.5 text-navy/60 hover:text-navy disabled:opacity-30">
                          <Plus size={14} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setQty(d.id, 1)}
                        aria-label={`Add ${d.name}`}
                        className="flex items-center gap-1 shrink-0 border border-navy/20 rounded-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-[1px] text-navy hover:bg-navy hover:text-white transition-colors"
                      >
                        <Plus size={13} /> Add
                      </button>
                    )}
                    </div>
                    {choosing && first && (
                      <div className="mt-2 rounded-xl border border-navy/10 bg-white p-3">
                        <DishChoicePicker compact dish={d} value={first} onChange={(update) => changeChoices(d.id, update)} />
                      </div>
                    )}
                  </li>
                );
              })
            )}
          </ul>
          {count > 0 && (
            <div className="flex items-center justify-between px-4 py-2.5 bg-navy text-cream text-[12px]">
              <span>
                {count} {count === 1 ? "dish" : "dishes"} pre-ordered
              </span>
              <span className="font-bold">AED {formatPrice(Math.round(total * 100) / 100)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
