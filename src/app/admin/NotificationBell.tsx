"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CalendarDays, ChefHat, CheckCircle2, Gift, Scale, ShoppingBag, Truck, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { AdminEvent, AdminEventKind } from "./actions";
import { dubaiClock } from "@/lib/deliveries";

// The admin's notifications: everything new in the last day (a table booking, a delivery, a menu
// order, a fresh catch weighed, a chef starting or completing an order), newest first, from the regular check in
// layout.tsx. The red count is what came in since the bell was last opened (kept on this device);
// opening it marks them read. A click on one goes to where it is handled.

const SEEN_KEY = "boat-admin-events-seen"; // the newest event time seen, ISO

const readSeen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) ?? "";
  } catch {
    return "";
  }
};

const LOOK: Record<AdminEventKind, { icon: LucideIcon; tone: string }> = {
  booking: { icon: CalendarDays, tone: "bg-amber-100 text-amber-700" },
  delivery: { icon: Truck, tone: "bg-emerald-100 text-emerald-700" },
  takeaway: { icon: ShoppingBag, tone: "bg-sky-100 text-sky-700" },
  order: { icon: UtensilsCrossed, tone: "bg-ocean/20 text-navy" },
  weighed: { icon: Scale, tone: "bg-violet-100 text-violet-700" },
  started: { icon: ChefHat, tone: "bg-orange-100 text-orange-700" },
  done: { icon: CheckCircle2, tone: "bg-green-100 text-green-700" },
  claim: { icon: Gift, tone: "bg-[#C49A3C]/20 text-[#8a6a22]" },
};

const whose = (name: string) => (name ? `${name}'s order` : "an order");

// One line for an event, as the pop-up and the list say it
export function eventText(e: AdminEvent) {
  const from = e.name ? ` from ${e.name}` : "";
  switch (e.kind) {
    case "booking":
      return `📅 New table booking${from}`;
    case "delivery":
      return `🛵 New delivery order${from}`;
    case "takeaway":
      return `🛍️ New ${e.detail === "Take away" ? "take away order" : "Fresh Catch take away"}${from}`;
    case "order":
      return `🍽️ New order${from} (${e.detail})`;
    case "weighed":
      return `⚖️ ${whose(e.name).replace(/^./, (c) => c.toUpperCase())} is weighed and in the kitchen. Open Confirmed to message the customer.`;
    case "started":
      return `👨‍🍳 ${e.chef || "A chef"} started cooking ${whose(e.name)}`;
    case "done":
      return `✅ ${whose(e.name).replace(/^./, (c) => c.toUpperCase())} is ready${e.chef ? ` (${e.chef})` : ""}. Press Complete Order.`;
    case "claim":
      return `🎁 ${e.name || "A customer"} is claiming a game discount: enter the bill amount`;
  }
}

export default function NotificationBell({ events, dark = false }: { events: AdminEvent[]; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState("");
  const box = useRef<HTMLDivElement>(null);

  // What this device saw last (read after the first render: the server has no localStorage)
  useEffect(() => {
    const t = setTimeout(() => setSeen(readSeen()), 0);
    return () => clearTimeout(t);
  }, []);

  // A click anywhere else, or Esc, closes the list
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const unread = events.filter((e) => e.at > seen).length;
  const markRead = () => {
    const newest = events[0]?.at ?? "";
    if (newest && newest > seen) {
      setSeen(newest);
      try {
        localStorage.setItem(SEEN_KEY, newest);
      } catch {}
    }
  };
  const toggle = () => {
    // Opening shows which are new (still marked for a moment), and marks them read for next time
    if (!open) setTimeout(markRead, 1500);
    setOpen((o) => !o);
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        title="Notifications"
        className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${dark ? "text-white/80 hover:bg-white/10 hover:text-white" : "text-navy hover:bg-gray-100"}`}
      >
        <Bell size={20} aria-hidden />
        {unread > 0 && (
          <span className={`absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ${dark ? "ring-navy" : "ring-white"}`}>
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-gray-100 bg-white text-navy shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
            <p className="text-sm font-bold">Notifications</p>
            <span className="text-[11px] text-gray-400">Last 24 hours · Dubai time</span>
          </div>
          {events.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-gray-400">Nothing new today yet.</p>
          ) : (
            <ul data-lenis-prevent className="admin-scroll max-h-[60vh] overflow-y-auto overscroll-contain divide-y divide-gray-50">
              {events.map((e) => {
                const fresh = e.at > seen;
                const L = LOOK[e.kind];
                return (
                  <li key={e.key}>
                    <Link href={e.href} onClick={() => setOpen(false)} className={`flex items-start gap-3 px-4 py-3 no-underline transition-colors hover:bg-gray-50 ${fresh ? "bg-ocean/5" : ""}`}>
                      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${L.tone}`}>
                        <L.icon size={16} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-snug text-navy">{eventText(e).replace(/^\S+\s/, "")}</span>
                        <span className="mt-0.5 block text-[11px] text-gray-500">
                          {e.kind === "order" ? "" : `${e.detail} · `}
                          {dubaiClock(e.at)}
                        </span>
                      </span>
                      {fresh && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-red-500" aria-label="new" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
