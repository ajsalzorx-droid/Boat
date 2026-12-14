"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export type SelectOption = { value: string; label: string };

// A dropdown drawn by the page (the browser's own list can't be given a height): the open list
// is a fixed height with a thin scrollbar (.delivery-scroll in globals.css). Keyboard: arrows,
// Home/End, Enter or Space to choose, Esc to close. A click outside closes it.
// searchable: a search box at the top of the open list (typing narrows the options by name;
// arrows and Enter still choose; Esc closes).
export default function SelectMenu({
  id,
  value,
  options,
  onChange,
  className = "",
  listHeight = "max-h-44",
  searchable = false,
  searchPlaceholder = "Search...",
  noMatchText = "Nothing found",
}: {
  id?: string; // the button's id, for a <label htmlFor>
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  className?: string; // the button's classes (the form's input style)
  listHeight?: string; // Tailwind max-height of the open list
  searchable?: boolean;
  searchPlaceholder?: string;
  noMatchText?: string; // shown when the search matches nothing
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const chosen = options.find((o) => o.value === value) ?? options[0];
  const q = query.trim().toLowerCase();
  const shown = searchable && q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  // The search box takes the typing as soon as the list opens
  useEffect(() => {
    if (open && searchable) search.current?.focus();
  }, [open, searchable]);

  // The highlighted option stays in view while moving with the keys
  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const show = () => {
    setQuery("");
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const hide = () => {
    setOpen(false);
    if (searchable) button.current?.focus(); // back from the search box to the dropdown
  };
  const pick = (o: SelectOption | undefined) => {
    if (!o) return;
    onChange(o.value);
    hide();
  };

  // fromSearch: typed in the search box, where Space, Home and End belong to the text
  const onKey = (e: React.KeyboardEvent, fromSearch = false) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    const last = shown.length - 1;
    if (e.key === "ArrowDown") setActive((a) => Math.min(last, a + 1));
    else if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
    else if (e.key === "Home" && !fromSearch) setActive(0);
    else if (e.key === "End" && !fromSearch) setActive(last);
    else if (e.key === "Enter" || (e.key === " " && !fromSearch)) pick(shown[active]);
    else if (e.key === "Escape") hide();
    else if (e.key === "Tab") {
      setOpen(false);
      return;
    } else return;
    e.preventDefault();
  };

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && !searchable && shown.length ? `${listId}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => onKey(e)}
        className={`flex items-center justify-between gap-2 text-left ${className}`}
      >
        <span className="truncate">{chosen?.label}</span>
        <ChevronDown size={16} aria-hidden className={`shrink-0 text-navy/50 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-navy/15 bg-white shadow-xl">
          {searchable && (
            <div className="relative border-b border-navy/10 p-2">
              <Search size={15} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-navy/40" />
              <input
                ref={search}
                type="search"
                role="combobox"
                aria-label={searchPlaceholder}
                aria-expanded
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={shown.length ? `${listId}-${active}` : undefined}
                autoComplete="off"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={(e) => onKey(e, true)}
                placeholder={searchPlaceholder}
                className="w-full rounded-md border border-navy/15 bg-white py-2 pl-8 pr-3 text-[14px] text-navy placeholder:text-navy/35 outline-none focus:border-navy focus:ring-2 focus:ring-ocean/30"
              />
            </div>
          )}
          <ul ref={list} id={listId} role="listbox" data-lenis-prevent className={`delivery-scroll overflow-y-auto overscroll-contain py-1 ${listHeight}`}>
            {shown.map((o, i) => {
              const selected = o.value === value;
              return (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={selected}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => pick(o)}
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
          {shown.length === 0 && (
            <p role="status" className="px-3.5 pb-3 pt-1 text-[13px] text-navy/50">
              {noMatchText}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
