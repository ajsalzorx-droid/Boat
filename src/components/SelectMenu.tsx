"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export type SelectOption = { value: string; label: string };

// A dropdown drawn by the page (the browser's own list can't be given a height): the open list
// is a fixed height with a thin scrollbar (.delivery-scroll in globals.css). Keyboard: arrows,
// Home/End, Enter or Space to choose, Esc to close. A click outside closes it.
export default function SelectMenu({
  id,
  value,
  options,
  onChange,
  className = "",
  listHeight = "max-h-44",
}: {
  id?: string; // the button's id, for a <label htmlFor>
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  className?: string; // the button's classes (the form's input style)
  listHeight?: string; // Tailwind max-height of the open list
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const chosen = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  // The highlighted option stays in view while moving with the keys
  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const show = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (i: number) => {
    onChange(options[i].value);
    setOpen(false);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    const last = options.length - 1;
    if (e.key === "ArrowDown") setActive((a) => Math.min(last, a + 1));
    else if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else if (e.key === "Enter" || e.key === " ") pick(active);
    else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      setOpen(false);
      return;
    } else return;
    e.preventDefault();
  };

  return (
    <div ref={box} className="relative">
      <button
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
        className={`flex items-center justify-between gap-2 text-left ${className}`}
      >
        <span className="truncate">{chosen?.label}</span>
        <ChevronDown size={16} aria-hidden className={`shrink-0 text-navy/50 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          data-lenis-prevent
          className={`delivery-scroll absolute left-0 right-0 top-full z-30 mt-1 overflow-y-auto overscroll-contain rounded-lg border border-navy/15 bg-white py-1 shadow-xl ${listHeight}`}
        >
          {options.map((o, i) => {
            const selected = o.value === value;
            return (
              <li
                key={o.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={selected}
                onPointerEnter={() => setActive(i)}
                onClick={() => pick(i)}
                className={`flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-[14px] ${
                  i === active ? "bg-navy text-white" : selected ? "text-navy font-semibold" : "text-navy"
                }`}
              >
                <span className="truncate">{o.label}</span>
                {selected && <Check size={14} aria-hidden className="shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
