"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, Clock, Utensils, AlertCircle, RefreshCw, LogOut, BellOff, User, CalendarDays, LayoutDashboard, Truck, ChefHat, Flame, ChevronDown, Trash2, X } from "lucide-react";
import DishChoiceNote from "@/components/DishChoiceNote";
import { tableLabel } from "@/lib/bookings";
import { cookingLabel, dubaiClock } from "@/lib/deliveries";
import DubaiNow from "@/components/DubaiNow";
import Link from "next/link";
import { clearPendingOrders } from "@/app/admin/actions";
import { logout } from "@/app/admin/login/actions";
import { actionFailed, confirmDialog } from "@/app/admin/client-helpers";
import Toaster, { toast } from "@/app/admin/Toaster";
import type { Chef } from "@/lib/kitchen";
import { kitchenCompleteOrder, kitchenDeleteDone, kitchenOrders, kitchenStartOrder, type KitchenOrder } from "./actions";
import { useLive } from "@/lib/use-live";
import { newOrders } from "@/lib/new-orders";
import NewOrderAlert from "@/components/NewOrderAlert";
import { SkeletonCards } from "@/app/admin/Skeleton";
import Spinner from "@/components/Spinner";

// The kitchen screen: only confirmed food (deliveries and booking pre-orders once the admin confirms
// them; a table's order once the admin presses Move to kitchen, src/lib/kitchen.ts).
// A waiting order shows "Start processing": the chef taps it and picks their name, and the order is
// theirs (no other chef can take it). Then only "Complete" shows, until it is done.

// How often the kitchen screen checks for new orders
const ORDER_POLL_MS = 5000;
const ORDER_POLL_LIVE_MS = 30_000; // with live updates on: only a fallback

// All = everything still to cook; Completed = the latest done orders (an admin can delete them here)
type Filter = "all" | "waiting" | "cooking" | "done";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "waiting", label: "Waiting" },
  { value: "all", label: "All" },
  { value: "cooking", label: "Cooking" },
  { value: "done", label: "Completed" },
];

const minutesSince = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));

const OWN_ALARM = "/sounds/kitchen-alarm.wav";

// "Delivery · Sam · 3 dishes" in the new order notice
const orderLine = (o: KitchenOrder) => {
  const dishes = o.items.reduce((n, i) => n + (Number(i.quantity) || 1), 0);
  return [o.table === "Takeaway" ? "Take away" : o.source === "delivery" || o.table === "Delivery" ? "Delivery" : tableLabel(o.table), o.name, `${dishes} ${dishes === 1 ? "dish" : "dishes"}`].filter(Boolean).join(" · ");
};

export default function KitchenPage() {
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [chefs, setChefs] = useState<Chef[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  // Who is looking: kitchen accounts see only the orders; admins also get Clear All and the dashboard link
  const [role, setRole] = useState<string | null>(null);
  const [picking, setPicking] = useState<KitchenOrder | null>(null); // "Start processing": choosing the chef
  const [busy, setBusy] = useState<string | null>(null); // the order being started or completed
  const [now, setNow] = useState(() => Date.now());
  // Orders this screen has already had: a new one rings the bell and shows the notice (news) until tapped
  const seen = useRef<Set<string> | null>(null);
  const [news, setNews] = useState<string[]>([]); // ids
  const [isRinging, setIsRinging] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // One alarm sound. It is stopped when the screen closes (going to the dashboard, a reload), or an
  // old one would keep ringing where Silence can no longer reach it
  const ringing = useRef(false); // false = silenced: a play that was still starting stops at once
  useEffect(() => {
    const audio = new Audio("https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3");
    audio.loop = true;
    // The sound comes from another website: not reachable, the kitchen still rings, with our own
    audio.onerror = () => {
      if (audio.src.endsWith(OWN_ALARM) || audioRef.current !== audio) return;
      audio.src = OWN_ALARM;
      if (ringing.current) audio.play().catch(() => {});
    };
    audioRef.current = audio;
    const t = setInterval(() => setNow(Date.now()), 30000); // "cooking for 12 min"
    return () => {
      clearInterval(t);
      ringing.current = false;
      audio.pause();
      audio.src = "";
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, []);

  const ring = () => {
    const audio = audioRef.current;
    if (!audio) return;
    ringing.current = true;
    setIsRinging(true);
    audio.currentTime = 0;
    audio
      .play()
      .then(() => {
        if (!ringing.current) audio.pause(); // silenced while it was starting
      })
      .catch(() => console.log("Audio play blocked"));
  };

  const stopRinging = () => {
    ringing.current = false;
    setIsRinging(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const loadOrders = async () => {
    const res = await kitchenOrders();
    if (!res.ok) {
      // Logged out: back to login. Other errors (e.g. offline): keep showing the last orders
      if (res.status === 401) actionFailed(res);
      else console.error("Error loading orders:", res.error);
      return;
    }
    const data = res.data.orders;
    setOrders(data);
    setChefs(res.data.chefs);
    setRole(res.data.role);
    setLoaded(true);
    setNow(Date.now());
    const waiting = data.filter((o) => o.status === "waiting");
    const opening = seen.current === null;
    const check = newOrders(seen.current, waiting, (o) => o.id);
    seen.current = check.seen;
    if (check.fresh.length) setNews((ids) => [...ids, ...check.fresh.map((o) => o.id)]);
    if (check.fresh.length || (opening && waiting.length)) ring(); // also for orders already waiting when it opens
  };

  // Live feed: a new or changed order is pushed at once (src/lib/use-live.ts); the timed check stays
  // as the fallback (every few seconds, slower while live is connected), and right away on wake-up
  // (also while another tab is in front: the alarm must ring)
  const live = useLive(["orders"], () => loadOrders(), true, true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first load of the live feed
    loadOrders();
    const timer = setInterval(() => {
      loadOrders();
    }, live ? ORDER_POLL_LIVE_MS : ORDER_POLL_MS);
    const onVisible = () => {
      if (!document.hidden) loadOrders();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadOrders: the one of this render
  }, [live]);

  const start = async (order: KitchenOrder, chef: Chef) => {
    setPicking(null);
    stopRinging();
    setBusy(order.id);
    const res = await kitchenStartOrder(order.id, chef.id);
    setBusy(null);
    if (!actionFailed(res)) toast(`${chef.name} is cooking ${order.name ? `${order.name}'s order` : "this order"}`);
    loadOrders(); // also when another chef was first: the card shows who has it
  };

  const complete = async (order: KitchenOrder) => {
    stopRinging();
    const ok = await confirmDialog({
      title: "Is this order ready?",
      text: `${order.name ? `${order.name}'s order` : "This order"} moves to Completed and the admin is told it is ready. This can't be undone.`,
      confirmText: "Yes, it's ready",
      cancelText: "No, go back",
    });
    if (!ok) return;
    setBusy(order.id);
    const res = await kitchenCompleteOrder(order.id);
    setBusy(null);
    if (!actionFailed(res)) toast(`${order.name ? `${order.name}'s order` : "The order"} is ready. The admin has been told.`);
    loadOrders();
  };

  // Admins only, completed orders only: it leaves this screen (the dashboard keeps its record)
  const removeDone = async (order: KitchenOrder) => {
    const ok = await confirmDialog({
      title: "Delete this completed order?",
      text: `${order.name ? `${order.name}'s order` : "This order"} will be removed from the kitchen screen. The dashboard keeps its record.`,
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    setBusy(order.id);
    const res = await kitchenDeleteDone(order.id);
    setBusy(null);
    if (actionFailed(res)) return;
    toast("Completed order deleted");
    setOrders((list) => list.filter((o) => o.id !== order.id));
  };

  const clearAll = async () => {
    const ok = await confirmDialog({
      title: "Clear all pending orders?",
      text: "Pending table orders will be removed. Orders of deliveries, take aways and bookings stay: cancel those from the dashboard, so the customer is told.",
      confirmText: "Yes, clear all",
      danger: true,
    });
    if (!ok) return;
    stopRinging();
    const res = await clearPendingOrders();
    if (actionFailed(res)) return;
    const kept = res.ok ? res.data?.kept ?? 0 : 0;
    toast(kept ? `Table orders cleared. ${kept} delivery or booking ${kept === 1 ? "order" : "orders"} left` : "Pending orders cleared");
    loadOrders();
  };

  const signOut = async () => {
    await logout("kitchen").catch((e) => console.error("Logout error:", e));
    window.location.assign("/kitchen/login");
  };

  const active = orders.filter((o) => o.status === "waiting" || o.status === "cooking");
  const counts = { all: active.length, waiting: orders.filter((o) => o.status === "waiting").length, cooking: orders.filter((o) => o.status === "cooking").length, done: orders.filter((o) => o.status === "done").length };
  // The notice: only new orders still waiting (one a chef has taken meanwhile needs no notice)
  const newWaiting = orders.filter((o) => o.status === "waiting" && news.includes(o.id));
  const viewNew = () => {
    stopRinging();
    setNews([]);
    setFilter("waiting");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const shown = filter === "all" ? active : orders.filter((o) => o.status === filter);

  return (
    <main className="bg-gray-50 min-h-screen text-navy p-4 sm:p-8">
      <Toaster />
      <NewOrderAlert title="New kitchen order" lines={newWaiting.map(orderLine)} onView={viewNew} />
      {/* Header */}
      <header className="flex flex-wrap gap-4 justify-between items-center mb-8 border-b border-gray-200 pb-6">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-3 h-3 rounded-full bg-ocean animate-pulse"></div>
            <h1 className="text-[10px] tracking-[4px] uppercase font-bold text-ocean">Kitchen Live Feed</h1>
            {/* All times here are Dubai time */}
            <DubaiNow />
          </div>
          <h2 className="font-playfair text-3xl md:text-4xl font-bold text-navy">Kitchen Orders</h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-6">
          {isRinging && (
            <button
              onClick={stopRinging}
              className="flex items-center gap-2 bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg transition-all animate-pulse shadow-[0_0_15px_rgba(239,68,68,0.5)]"
            >
              <BellOff size={16} />
              <span className="text-[9px] tracking-[2px] uppercase font-bold">Silence Alarm</span>
            </button>
          )}
          <button onClick={loadOrders} className="flex items-center gap-2 bg-white border border-gray-200 hover:bg-gray-50 text-gray-600 px-4 py-2 rounded-lg transition-all">
            <RefreshCw size={16} />
            <span className="text-[9px] tracking-[2px] uppercase font-bold">Refresh</span>
          </button>
          {role === "admin" && (
            <button onClick={clearAll} className="flex items-center gap-2 bg-red-50 text-red-600 hover:bg-red-100 px-4 py-2 rounded-lg transition-all">
              <AlertCircle size={16} />
              <span className="text-[9px] tracking-[2px] uppercase font-bold">Clear All</span>
            </button>
          )}
          {role === "admin" ? (
            <Link href="/admin" title="Admin dashboard" className="text-gray-400 hover:text-navy transition-colors">
              <LayoutDashboard size={20} />
            </Link>
          ) : (
            <button onClick={signOut} title="Log out" aria-label="Log out" className="text-gray-400 hover:text-navy transition-colors">
              <LogOut size={20} />
            </button>
          )}
        </div>
      </header>

      {/* Which orders */}
      <div role="tablist" aria-label="Show orders" className="mb-8 flex w-full sm:w-fit gap-1 rounded-lg bg-gray-100 p-1">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            role="tab"
            aria-selected={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={`flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-md px-4 py-2 text-xs font-bold uppercase tracking-wider transition-all ${
              filter === f.value ? "bg-white text-navy shadow-sm" : "text-gray-500 hover:text-navy"
            }`}
          >
            {f.label}
            <span className={`min-w-6 rounded-full px-1.5 py-0.5 text-[10px] ${filter === f.value ? "bg-navy text-white" : "bg-gray-200 text-gray-600"}`}>{counts[f.value]}</span>
          </button>
        ))}
      </div>

      {/* Orders Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        <AnimatePresence mode="popLayout">
          {!loaded ? (
            <SkeletonCards key="loading" count={4} className="contents" label="Loading orders" />
          ) : shown.length === 0 ? (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="col-span-full h-[50vh] flex flex-col items-center justify-center text-gray-400">
              <Utensils size={64} className="mb-6 opacity-10" />
              <p className="font-playfair text-2xl italic">{filter === "cooking" ? "Nothing on the stove" : filter === "done" ? "No completed orders yet" : "Waiting for orders..."}</p>
            </motion.div>
          ) : (
            shown.map((order) => {
              const cooking = order.status === "cooking";
              return (
                <motion.div
                  key={order.id}
                  layout
                  initial={{ opacity: 0, y: 20, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
                  className={`bg-white border rounded-xl shadow-sm overflow-hidden flex flex-col ${cooking ? "border-orange-300" : "border-gray-100"}`}
                >
                  {/* Order Header */}
                  <div className="p-4 sm:p-5 border-b border-gray-100 bg-white flex flex-wrap justify-between items-start gap-x-3 gap-y-2">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="flex items-start gap-1.5 text-xl sm:text-2xl font-playfair font-bold text-navy leading-tight break-words">
                        <User size={16} className="shrink-0 mt-1.5 text-gray-400" aria-hidden />
                        <span className="min-w-0">{order.name || <span className="text-gray-400 font-normal italic text-base">No name given</span>}</span>
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {/* Who took it (only they complete it) */}
                        {cooking && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-orange-500 text-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
                            <ChefHat size={12} aria-hidden /> Chef {order.chef ?? ""}
                          </span>
                        )}
                        {order.source === "booking" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
                            <CalendarDays size={11} aria-hidden /> Booking {order.booking_date}{order.booking_time ? `, ${order.booking_time}` : ""}
                          </span>
                        )}
                        {order.source === "delivery" && order.table !== "Takeaway" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
                            <Truck size={11} aria-hidden /> Delivery
                          </span>
                        )}
                        {/* The cooking time set when it was confirmed: a delivery is ready by then, a
                            booking's pre-order starts then (that long before the guests come) */}
                        {order.cooking_minutes ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-green-100 text-green-800 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
                            <ChefHat size={12} aria-hidden /> {cookingLabel(order.cooking_minutes)}
                            {order.ready_at ? ` · ready ${dubaiClock(order.ready_at)}` : order.cook_at ? ` · start ${dubaiClock(order.cook_at)}` : ""}
                          </span>
                        ) : null}
                        {order.table === "Takeaway" && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 text-gray-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">Take away</span>
                        )}
                        {order.table && order.table !== "Takeaway" && order.table !== "Delivery" && order.source !== "delivery" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-navy text-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
                            <Utensils size={11} aria-hidden /> {tableLabel(order.table)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="flex items-center gap-1.5 text-gray-400 mb-1">
                        <Clock size={12} />
                        <span className="text-[9px] font-bold tracking-[1px]">{dubaiClock(order.sent_at)}</span>
                      </div>
                      <div className="text-[10px] text-gray-400">#{order.id.slice(0, 8)}</div>
                    </div>
                  </div>

                  {/* Who is cooking it */}
                  {cooking && (
                    <div className="flex items-center justify-between gap-2 bg-orange-50 px-4 sm:px-5 py-2.5 text-orange-800">
                      <span className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[1.5px]">
                        <Flame size={14} aria-hidden /> {order.chef ?? "A chef"}
                      </span>
                      {order.started_at && <span className="text-[11px] text-orange-700/80">cooking for {minutesSince(order.started_at, now)} min</span>}
                    </div>
                  )}

                  {/* The dishes, with their photos */}
                  <ul className="p-4 sm:p-5 flex-grow flex flex-col gap-3">
                    {order.items.map((item, idx) => (
                      <li key={idx} className="flex items-center gap-3">
                        <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-navy/5">
                          {item.image ? (
                            // eslint-disable-next-line @next/next/no-img-element -- menu photos come from Cloudinary as they are
                            <img src={item.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                          ) : (
                            <Utensils size={18} className="absolute inset-0 m-auto text-navy/25" aria-hidden />
                          )}
                        </span>
                        <span className="bg-navy text-white min-w-7 h-7 px-1 rounded flex items-center justify-center text-[12px] font-bold">{item.quantity}</span>
                        <span className="min-w-0"><span className="block text-[15px] font-medium text-navy/80 break-words">{item.name}</span><DishChoiceNote item={item} big className="mt-1.5" /></span>
                      </li>
                    ))}
                  </ul>

                  {/* One button at a time: Start processing, then Complete; a completed order says who
                      finished it, and an admin can delete it from this screen */}
                  <div className="p-4 bg-white border-t border-gray-100">
                    {order.status === "done" ? (
                      <div className="flex items-center gap-2">
                        <p className="flex flex-1 items-center gap-1.5 rounded-lg bg-green-50 px-3 py-3 text-[11px] font-bold uppercase tracking-[1px] text-green-700">
                          <Check size={15} aria-hidden /> Completed{order.chef ? ` by ${order.chef}` : ""}
                          {order.completed_at && <span className="ml-auto font-semibold normal-case tracking-normal opacity-80">{dubaiClock(order.completed_at)}</span>}
                        </p>
                        {role === "admin" && (
                          <button
                            onClick={() => removeDone(order)}
                            disabled={busy === order.id}
                            aria-label={`Delete ${order.name ? `${order.name}'s` : "this"} completed order`}
                            title="Delete (admin)"
                            className="shrink-0 flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-3 text-[11px] font-bold uppercase tracking-[1px] text-red-600 hover:bg-red-50 disabled:opacity-60"
                          >
                            {busy === order.id ? <Spinner size={14} /> : <Trash2 size={14} aria-hidden />} Delete
                          </button>
                        )}
                      </div>
                    ) : cooking ? (
                      <button
                        onClick={() => complete(order)}
                        disabled={busy === order.id}
                        className="w-full bg-green-500 hover:bg-green-600 text-white py-4 rounded-lg shadow-sm flex items-center justify-center gap-2 transition-all font-bold text-[11px] tracking-[2px] uppercase disabled:opacity-60"
                      >
                        {busy === order.id ? <><Spinner size={18} /> Completing...</> : <><Check size={18} /> Complete</>}
                      </button>
                    ) : (
                      <button
                        onClick={() => setPicking(order)}
                        disabled={busy === order.id}
                        className="w-full bg-ocean hover:bg-navy hover:text-white text-navy py-4 rounded-lg flex items-center justify-center gap-2 transition-all font-bold text-[11px] tracking-[2px] uppercase disabled:opacity-60"
                      >
                        {busy === order.id ? <><Spinner size={18} /> Starting...</> : <><Flame size={18} /> Start processing</>}
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
      </div>

      {picking && <ChefPicker chefs={chefs} order={picking} onPick={(chef) => start(picking, chef)} onClose={() => setPicking(null)} />}
    </main>
  );
}

// "Who is cooking this?": the chef chooses their name from the list (Admin -> Chefs), then Start
function ChefPicker({ chefs, order, onPick, onClose }: { chefs: Chef[]; order: KitchenOrder; onPick: (chef: Chef) => void; onClose: () => void }) {
  const [chefId, setChefId] = useState("");
  const chef = chefs.find((c) => c.id === chefId) ?? null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="chef-picker-title" className="fixed inset-0 z-50 flex items-center justify-center bg-navy/40 p-4 backdrop-blur-sm" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="w-full max-w-md rounded-xl border border-gray-100 bg-white p-6 text-navy shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h3 id="chef-picker-title" className="font-playfair text-2xl font-bold">Who is cooking this?</h3>
            <p className="mt-1 text-[13px] text-gray-500">{order.name ? `${order.name}'s order` : "This order"}: only you can complete it.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-navy">
            <X size={22} />
          </button>
        </div>
        {chefs.length === 0 ? (
          <p className="rounded-lg bg-gray-50 p-4 text-[14px] text-gray-600">No chefs are listed yet. Please ask the admin to add the chefs in Admin → Chefs.</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (chef) onPick(chef);
            }}
            className="flex flex-col gap-4"
          >
            <div>
              <label htmlFor="chef-select" className="mb-1.5 block text-[10px] font-bold uppercase tracking-[2px] text-gray-500">Chef</label>
              <div className="relative">
                <ChefHat size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
                <select
                  id="chef-select"
                  autoFocus
                  value={chefId}
                  onChange={(e) => setChefId(e.target.value)}
                  className="w-full appearance-none rounded-lg border border-gray-200 bg-white py-3.5 pl-10 pr-10 text-[16px] font-semibold text-navy outline-none focus:border-navy focus:ring-2 focus:ring-ocean/40"
                >
                  <option value="" disabled>Choose your name</option>
                  {chefs.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <ChevronDown size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
              </div>
            </div>
            <button
              type="submit"
              disabled={!chef}
              className="flex items-center justify-center gap-2 rounded-lg bg-ocean py-4 text-[11px] font-bold uppercase tracking-[2px] text-navy transition-colors hover:bg-navy hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Flame size={17} aria-hidden /> {chef ? `Start processing as ${chef.name}` : "Start processing"}
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
