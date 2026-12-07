"use client";

import type { ReactNode } from "react";
import { Plus } from "lucide-react";

// The "Add ..." button at the top right of the admin lists (Fresh Catch, Menu, Offers, Events,
// Fish, Cooking Styles, Categories, Chefs, Tables): one look for all of them. Navy with the
// plus in an ocean-blue tile that turns a quarter on hover.
export default function AddButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group inline-flex shrink-0 items-center gap-2 md:gap-2.5 whitespace-nowrap rounded-xl bg-navy py-1.5 pl-1.5 pr-3.5 md:py-2 md:pl-2 md:pr-5 text-sm md:text-[15px] font-bold text-cream shadow-md shadow-navy/20 ring-1 ring-inset ring-white/10 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#0a3d5c] hover:shadow-lg hover:shadow-navy/30 active:translate-y-0 active:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ocean disabled:pointer-events-none disabled:opacity-50"
    >
      <span className="grid h-6 w-6 md:h-7 md:w-7 place-items-center rounded-lg bg-ocean text-navy transition-transform duration-300 group-hover:rotate-90">
        <Plus className="h-4 w-4 md:h-[18px] md:w-[18px]" strokeWidth={2.75} aria-hidden />
      </span>
      {children}
    </button>
  );
}
