"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

// A row of tabs that scrolls sideways. Desktop (lg and up): no scrollbar, two arrow buttons on the
// right move it (each one off at its end), hidden when every tab fits. Phones and tablets: no
// arrows, the row scrolls by swipe with a thin bar under it. A soft fade marks the side with more tabs.
export default function TabScroller({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setEdge({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
    el.addEventListener("scroll", update, { passive: true });
    // Also when the screen or the tabs change size (fires once at the start too)
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);

  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: "smooth" });
  };
  const fits = edge.start && edge.end;
  const arrow =
    "flex h-9 w-9 items-center justify-center rounded-full border border-navy/15 bg-white text-navy shadow-sm transition-colors hover:border-navy hover:bg-navy hover:text-white disabled:pointer-events-none disabled:opacity-30";

  return (
    <div className="flex items-center gap-3">
      <div className="relative min-w-0 flex-1">
        <div ref={ref} data-lenis-prevent className="tab-scroll overflow-x-auto py-1">
          {children}
        </div>
        {/* Where more tabs are hidden */}
        <span aria-hidden className={`pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-white to-transparent transition-opacity ${edge.start ? "opacity-0" : "opacity-100"}`} />
        <span aria-hidden className={`pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent transition-opacity ${edge.end ? "opacity-0" : "opacity-100"}`} />
      </div>
      {!fits && (
        <div className="hidden lg:flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => move(-1)} disabled={edge.start} aria-label={`Scroll ${label} left`} className={arrow}>
            <ChevronLeft size={18} aria-hidden />
          </button>
          <button type="button" onClick={() => move(1)} disabled={edge.end} aria-label={`Scroll ${label} right`} className={arrow}>
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
