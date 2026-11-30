"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, Package, X } from "lucide-react";
import { myOrderStatuses, type OrderStatusRow } from "@/app/my-orders/actions";
import { orderStatusText, orderUpdateText, readSeen, SEEN_EVENT, statusKey, writeSeen } from "@/lib/my-orders";

// Notifications for My Orders: for a number verified on this device, the navbar's My Orders icon
// shows how many orders changed (confirmed, in the kitchen, being cooked, ready, cancelled) since
// the customer last opened My Orders, and a short note pops up when one changes while they are on
// the site. The statuses are checked every half minute (only while the tab is in view).

const POLL_MS = 30_000;
const NOTE_MS = 7000;

type Note = { id: number; text: string };

export function useOrderUpdates() {
  const pathname = usePathname();
  const [count, setCount] = useState(0);
  const [note, setNote] = useState<Note | null>(null);
  const last = useRef<Map<string, string> | null>(null); // statuses at the last check (for the pop-up)
  const onMyOrders = pathname === "/my-orders";

  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (document.hidden) return;
      const res = await myOrderStatuses().catch(() => undefined);
      if (stopped || res === undefined) return;
      if (res === null) {
        setCount(0); // no number verified here
        return;
      }
      const rows = res.statuses;
      const now = new Map(rows.map((r) => [r.key, statusKey(r.status, r.kitchen)]));
      let seen = readSeen();
      // First time on this device: what is there now counts as seen (no flood of old news)
      if (!seen) {
        seen = Object.fromEntries(now);
        writeSeen(seen);
      }
      // A new order the customer just placed is not news either
      let added = false;
      for (const r of rows)
        if (!(r.key in seen) && r.status === "new") {
          seen[r.key] = now.get(r.key)!;
          added = true;
        }
      if (added) writeSeen(seen);
      if (onMyOrders) {
        // The page shows everything: all seen
        writeSeen(Object.fromEntries(now));
        setCount(0);
      } else setCount(rows.filter((r) => seen![r.key] !== now.get(r.key)).length);

      // Changed since the last check while on the site: say so
      const before = last.current;
      last.current = now;
      if (!before || onMyOrders) return;
      const changed = rows.filter((r: OrderStatusRow) => before.has(r.key) && before.get(r.key) !== now.get(r.key));
      if (changed.length) {
        const r = changed[0];
        const text = orderUpdateText(r.kind, orderStatusText(r.status, r.kitchen, r.kind));
        setNote({ id: Date.now(), text: changed.length > 1 ? `${text} (+${changed.length - 1} more)` : text });
      }
    };
    check();
    const timer = setInterval(check, POLL_MS);
    const onVisible = () => !document.hidden && check();
    const onSeen = () => setCount(0);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(SEEN_EVENT, onSeen);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(SEEN_EVENT, onSeen);
    };
  }, [onMyOrders]);

  // The pop-up goes by itself after a few seconds
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(t);
  }, [note]);

  return { count, note, closeNote: () => setNote(null) };
}

// The My Orders icon, with the number of updates
export function MyOrdersLink({ count, showLabel = false, className = "" }: { count: number; showLabel?: boolean; className?: string }) {
  return (
    <Link
      href="/my-orders"
      title={count ? `My Orders: ${count} ${count === 1 ? "update" : "updates"}` : "My Orders"}
      aria-label={count ? `My Orders, ${count} new ${count === 1 ? "update" : "updates"}` : "My Orders"}
      className={`relative flex items-center gap-1.5 p-1 text-white/80 hover:text-white transition-colors ${className}`}
    >
      <Package size={21} aria-hidden />
      {showLabel && <span className="hidden min-[1600px]:inline whitespace-nowrap text-[12px] font-medium uppercase tracking-[1.5px]">My Orders</span>}
      {count > 0 && (
        <span className="absolute -top-1.5 left-4 min-w-5 h-5 px-1 rounded-full bg-offer text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-ink animate-pulse">
          {count}
        </span>
      )}
    </Link>
  );
}

// The pop-up when an order changes (under the navbar, top right)
export function OrderUpdateNote({ note, onClose }: { note: Note | null; onClose: () => void }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed right-3 top-[88px] z-[60] md:right-6 md:top-[120px]">
      <AnimatePresence>
        {note && (
          <motion.div
            key={note.id}
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto flex w-[min(340px,calc(100vw-1.5rem))] items-start gap-3 rounded-xl bg-white p-4 text-navy shadow-2xl ring-1 ring-navy/10"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ocean/20 text-navy">
              <Bell size={17} aria-hidden />
            </span>
            <Link href="/my-orders" onClick={onClose} className="min-w-0 flex-1 no-underline">
              <span className="block text-[10px] font-bold uppercase tracking-[2px] text-ocean">Order update</span>
              <span className="block text-[14px] leading-snug text-navy">{note.text}</span>
              <span className="mt-1 block text-[11px] font-bold uppercase tracking-[1.5px] text-navy/60">View my orders →</span>
            </Link>
            <button onClick={onClose} aria-label="Close" className="p-1 text-navy/40 hover:text-navy">
              <X size={16} aria-hidden />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
