"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, Check, CheckCircle2, Clock, Fish, LayoutDashboard, LogOut, MessageCircle, RefreshCw, Scale, ShoppingBag, StickyNote, User, XCircle } from "lucide-react";
import DishChoiceNote from "@/components/DishChoiceNote";
import DubaiNow from "@/components/DubaiNow";
import { dubaiClock, dubaiDateTime } from "@/lib/deliveries";
import { catchFishPrice, catchOrderTotal, cleaningLabel, isTableCharge, isWeighedKg, kgLabel, orderCharges, processingFor, roundKg, TABLE_CHARGE_MAX, WEIGH_MAX_KG, WEIGH_MIN_KG } from "@/lib/fresh-catch";
import { formatPrice } from "@/lib/offers";
import { useLive } from "@/lib/use-live";
import { newOrders } from "@/lib/new-orders";
import NewOrderAlert from "@/components/NewOrderAlert";
import { logout } from "@/app/admin/login/actions";
import { actionFailed, confirmDialog } from "@/app/admin/client-helpers";
import Toaster, { toast } from "@/app/admin/Toaster";
import { SkeletonCards } from "@/app/admin/Skeleton";
import Pagination from "@/app/admin/Pagination";
import Spinner from "@/components/Spinner";
import { resendWeighedConfirmation, weighAndConfirm, weighOrders, type WeighOrder } from "@/app/admin/actions";

// The weight taker screen: only fresh catch orders (/fresh-catch) that wait for their fish to be
// weighed. The weight taker types each fish's weight from the scale; the price is worked out again
// from its charges (the fish itself is not charged), and "Confirm & send to kitchen" confirms the order, puts it on the kitchen
// screen and sends the customer the WhatsApp confirmation with the final weights and total
// (weighAndConfirm in src/app/admin/actions.ts, which checks and prices everything again).

const POLL_MS = 5_000;
const POLL_LIVE_MS = 30_000; // with live updates on: only a fallback
const PAGE_SIZE = 6; // orders per page: two full rows on the 3-column screen, three on the 2-column one

type Tab = "waiting" | "weighed";
const keyOf = (o: Pick<WeighOrder, "kind" | "id">) => `${o.kind}-${o.id}`;
const aed = (n: number) => `AED ${formatPrice(n)}`;

// What was typed in a weight box: "1.25" or "1,25" -> 1.25; null when it is not a usable weight
function parseKg(typed: string | undefined): number | null {
  const n = Number((typed ?? "").trim().replace(",", "."));
  return typed && typed.trim() && isWeighedKg(n) ? roundKg(n) : null;
}

// What was typed in the table charge box: empty = none (0); null when it is not a usable amount
function parseCharge(typed: string | undefined): number | null {
  const t = (typed ?? "").trim().replace(",", ".");
  const n = Number(t || 0);
  return isTableCharge(n) ? Math.round(n * 100) / 100 : null;
}

// A short two-note chime when a new order comes in (browsers allow it only after a tap on the page)
function chime() {
  try {
    const ctx = new AudioContext();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.15, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch {}
}

export default function WeightTakerPage() {
  const [waiting, setWaiting] = useState<WeighOrder[]>([]);
  const [weighed, setWeighed] = useState<WeighOrder[]>([]);
  const [role, setRole] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("waiting");
  const [page, setPage] = useState(0); // 0-based; back to the first page when the tab changes
  // The weights typed so far, per order and fish (kept while the list refreshes)
  const [typed, setTyped] = useState<Record<string, string[]>>({});
  const [tableCharges, setTableCharges] = useState<Record<string, string>>({}); // table bookings: the table charge typed
  const [busy, setBusy] = useState<string | null>(null);
  const known = useRef<Set<string> | null>(null);
  const [news, setNews] = useState<string[]>([]); // new orders (keyOf) in the notice, until it is tapped

  const load = async () => {
    const res = await weighOrders();
    if (!res.ok) {
      // Logged out: back to the sign-in page. Other errors (offline): keep showing the last list
      if (res.status === 401 || res.status === 403) actionFailed(res);
      else console.error("Error loading orders:", res.error);
      return;
    }
    const data = res.data!;
    setWaiting(data.waiting);
    setWeighed(data.weighed);
    setRole(data.role);
    setLoaded(true);
    // A new order to weigh: a chime and the notice (not for the ones already there when the screen opened)
    const { fresh, seen } = newOrders(known.current, data.waiting, keyOf);
    known.current = seen;
    if (fresh.length) {
      setNews((keys) => [...keys, ...fresh.map(keyOf)]);
      chime();
    }
  };

  // Live feed: a new or changed order is pushed at once (src/lib/use-live.ts); the timed check stays
  // as the fallback, and right away when the screen wakes up
  // (also while another tab is in front: the chime must be heard)
  const live = useLive(["orders"], () => load(), true, true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first load of the live feed
    load();
    const timer = setInterval(() => load(), live ? POLL_LIVE_MS : POLL_MS);
    const onVisible = () => !document.hidden && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load: the one of this render
  }, [live]);

  // The weight boxes start at the weight the customer chose
  const weightsOf = (o: WeighOrder) => typed[keyOf(o)] ?? o.fish.map((f) => String(f.ordered_kg));
  const setWeight = (o: WeighOrder, i: number, value: string) => {
    const next = [...weightsOf(o)];
    next[i] = value.replace(/[^\d.,]/g, "").slice(0, 6);
    setTyped((t) => ({ ...t, [keyOf(o)]: next }));
  };

  // Prices for the weights typed (the server works them out again when confirming)
  const priced = (o: WeighOrder) => {
    const kgs = weightsOf(o).map(parseKg);
    const prices = o.fish.map((f, i) => (kgs[i] == null ? null : catchFishPrice(kgs[i]!, f.cleaning, f.cleaning_charge, f.processing_per_kg, f.processing_min)));
    const table = o.kind === "booking" ? parseCharge(tableCharges[keyOf(o)]) : 0;
    const ready = prices.every((p) => p != null) && table != null;
    return { kgs, prices, table, ready, total: ready ? catchOrderTotal(prices as number[], orderCharges(o.charge, o.style_charges) + table!) : null };
  };

  const confirmOrder = async (o: WeighOrder) => {
    const p = priced(o);
    if (!p.ready) return;
    const lines = o.fish.map((f, i) => `${f.name}: ${kgLabel(p.kgs[i]!)}${p.kgs[i] !== f.ordered_kg ? ` (ordered ${kgLabel(f.ordered_kg)})` : ""} – ${aed(p.prices[i]!)}`);
    const ok = await confirmDialog({
      title: `Confirm ${o.name || "this order"}?`,
      text: `${lines.join("\n")}${p.table ? `\nTable charge: ${aed(p.table)}` : ""}\nTotal: ${aed(p.total!)}\n\nThe order goes to the kitchen and the customer gets a WhatsApp message with these weights and the total.`,
      confirmText: "Confirm & send",
    });
    if (!ok) return;
    const key = keyOf(o);
    setBusy(key);
    const res = await weighAndConfirm(o.kind, o.id, p.kgs as number[], p.table || null);
    setBusy(null);
    if (!res.ok) {
      actionFailed(res);
      load(); // e.g. someone else confirmed or cancelled it: the list shows how it is now
      return;
    }
    const wa = res.data!;
    if (wa.whatsapp === "sent") toast(`Confirmed · ${aed(wa.total)}. Sent to the kitchen and WhatsApp message sent to ${o.name || "the customer"}.`);
    else toast(`Confirmed and sent to the kitchen, but the WhatsApp message was not sent${wa.error ? `: ${wa.error}` : "."}`, "error");
    const without = (t: Record<string, string>) => Object.fromEntries(Object.entries(t).filter(([k]) => k !== key));
    setTyped((t) => {
      const next = { ...t };
      delete next[key];
      return next;
    });
    setTableCharges(without);
    load();
  };

  const resend = async (o: WeighOrder) => {
    const key = keyOf(o);
    setBusy(key);
    const res = await resendWeighedConfirmation(o.kind, o.id);
    setBusy(null);
    if (!res.ok) {
      actionFailed(res);
      return;
    }
    if (res.data?.whatsapp === "sent") toast(`WhatsApp message sent to ${o.name || "the customer"}.`);
    else toast(`WhatsApp message not sent${res.data?.error ? `: ${res.data.error}` : "."}`, "error");
    load();
  };

  const signOut = async () => {
    await logout("weight_taker").catch((e) => console.error("Logout error:", e));
    window.location.assign("/weight-taker/login");
  };

  const shown = tab === "waiting" ? waiting : weighed;
  // This page's orders. When the list gets shorter (an order confirmed) the last page may be gone:
  // then the last page that still has orders is shown
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const pageOrders = shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const goToPage = (p: number) => {
    setPage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  // The notice: only new orders still to weigh
  const newWaiting = waiting.filter((o) => news.includes(keyOf(o)));
  const viewNew = () => {
    setNews([]);
    setTab("waiting");
    goToPage(0);
  };
  const TABS: { value: Tab; label: string; count: number }[] = [
    { value: "waiting", label: "To weigh", count: waiting.length },
    { value: "weighed", label: "Weighed", count: weighed.length },
  ];

  return (
    <main className="bg-gray-50 min-h-screen text-navy p-4 sm:p-8">
      <Toaster />
      <NewOrderAlert title="New order to weigh" lines={newWaiting.map((o) => `${o.name || "Guest"} · ${o.fish.map((f) => `${f.name} ${kgLabel(f.ordered_kg)}`).join(", ")}`)} onView={viewNew} />
      <header className="flex flex-wrap gap-4 justify-between items-center mb-8 border-b border-gray-200 pb-6">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-3 h-3 rounded-full bg-ocean animate-pulse" aria-hidden></div>
            <h1 className="text-[10px] tracking-[4px] uppercase font-bold text-ocean">Fresh Catch Weighing</h1>
            <DubaiNow />
          </div>
          <h2 className="font-playfair text-3xl md:text-4xl font-bold text-navy">Weight Taker</h2>
        </div>
        <div className="flex items-center gap-3 sm:gap-6">
          <button onClick={load} className="flex items-center gap-2 bg-white border border-gray-200 hover:bg-gray-50 text-gray-600 px-4 py-2 rounded-lg transition-all">
            <RefreshCw size={16} />
            <span className="text-[9px] tracking-[2px] uppercase font-bold">Refresh</span>
          </button>
          {role === "admin" ? (
            <Link href="/admin" title="Admin dashboard" aria-label="Admin dashboard" className="text-gray-400 hover:text-navy transition-colors">
              <LayoutDashboard size={20} />
            </Link>
          ) : (
            <button onClick={signOut} title="Log out" aria-label="Log out" className="text-gray-400 hover:text-navy transition-colors">
              <LogOut size={20} />
            </button>
          )}
        </div>
      </header>

      <div role="tablist" aria-label="Show orders" className="mb-8 flex w-full sm:w-fit gap-1 rounded-lg bg-gray-100 p-1">
        {TABS.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => {
              setTab(t.value);
              setPage(0);
            }}
            className={`flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-md px-4 py-2 text-xs font-bold uppercase tracking-wider transition-all ${
              tab === t.value ? "bg-white text-navy shadow-sm" : "text-gray-500 hover:text-navy"
            }`}
          >
            {t.label}
            <span className={`min-w-6 rounded-full px-1.5 py-0.5 text-[10px] ${tab === t.value ? "bg-navy text-white" : "bg-gray-200 text-gray-600"}`}>{t.count}</span>
          </button>
        ))}
      </div>

      {/* Each card takes three rows of this grid (subgrid): header, fish, total. So the cards side by
          side are the same height, and their fish lists and totals start on the same line */}
      <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-x-6">
        <AnimatePresence mode="popLayout">
          {!loaded ? (
            <SkeletonCards key="loading" count={2} className="contents *:mb-6" label="Loading orders" />
          ) : shown.length === 0 ? (
            <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="col-span-full h-[50vh] flex flex-col items-center justify-center text-gray-400">
              <Scale size={64} className="mb-6 opacity-10" />
              <p className="font-playfair text-2xl italic">{tab === "waiting" ? "No fish to weigh right now" : "Nothing weighed in the last 24 hours"}</p>
            </motion.div>
          ) : (
            pageOrders.map((o) => (
              <motion.article
                key={keyOf(o)}
                layout
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.2 } }}
                className="mb-4 row-span-3 grid grid-rows-subgrid gap-0 bg-white border border-gray-100 rounded-xl shadow-sm overflow-hidden"
              >
                <OrderHead o={o} />
                {tab === "waiting" ? (
                  <WeighForm
                    o={o}
                    weights={weightsOf(o)}
                    tableCharge={tableCharges[keyOf(o)] ?? ""}
                    p={priced(o)}
                    busy={busy === keyOf(o)}
                    onWeight={(i, v) => setWeight(o, i, v)}
                    onTableCharge={(v) => setTableCharges((t) => ({ ...t, [keyOf(o)]: v.replace(/[^\d.,]/g, "").slice(0, 8) }))}
                    onConfirm={() => confirmOrder(o)}
                  />
                ) : (
                  <WeighedSummary o={o} busy={busy === keyOf(o)} onResend={() => resend(o)} />
                )}
              </motion.article>
            ))
          )}
        </AnimatePresence>
      </div>

      {loaded && (
        <div className="mt-8">
          <Pagination
            page={current}
            pageSize={PAGE_SIZE}
            total={shown.length}
            onPage={goToPage}
            alwaysNav
            noun={tab === "waiting" ? (shown.length === 1 ? "order to weigh" : "orders to weigh") : shown.length === 1 ? "weighed order" : "weighed orders"}
            label={tab === "waiting" ? "Orders to weigh pages" : "Weighed orders pages"}
          />
        </div>
      )}
    </main>
  );
}

// Who and when: the customer's name, a table booking's visit or a take away's order time, the cooking
// style, and the customer's note
function OrderHead({ o }: { o: WeighOrder }) {
  return (
    <div className="p-3 sm:p-4 border-b border-gray-100">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <p className="flex items-start gap-1.5 text-lg sm:text-xl font-playfair font-bold text-navy leading-tight break-words min-w-0 flex-1 basis-40">
          <User size={15} className="shrink-0 mt-1 text-gray-400" aria-hidden />
          <span className="min-w-0">{o.name || <span className="text-gray-400 font-normal italic text-base">No name given</span>}</span>
        </p>
        <span className="flex items-center gap-1.5 text-[11px] text-gray-400 pt-0.5">
          <Clock size={12} aria-hidden /> {dubaiDateTime(o.created_at)}
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {o.kind === "booking" ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
            <CalendarDays size={11} aria-hidden /> Table · {o.date}
            {o.time ? `, ${o.time}` : ""}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
            <ShoppingBag size={11} aria-hidden /> Take Away
          </span>
        )}
        {o.kind === "booking" && o.table && (
          <span className="inline-flex items-center gap-1 rounded-full bg-navy text-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
            {o.table}
            {o.guests ? ` · ${o.guests} ${o.guests === 1 ? "guest" : "guests"}` : ""}
          </span>
        )}
        {o.cooking && (
          <span className="inline-flex items-center gap-1 rounded-full bg-ocean/10 text-ocean px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">{o.cooking}</span>
        )}
      </div>
      {o.note && (
        <p className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-100 px-2.5 py-1.5 text-[13px] text-amber-900">
          <StickyNote size={14} className="shrink-0 mt-0.5" aria-hidden /> <span className="min-w-0 break-words">{o.note}</span>
        </p>
      )}
    </div>
  );
}

// Each fish with a box for its weight on the scale, the price for that weight, a table booking's
// table charge (optional), and Confirm
function WeighForm({
  o,
  weights,
  tableCharge,
  p,
  busy,
  onWeight,
  onTableCharge,
  onConfirm,
}: {
  o: WeighOrder;
  weights: string[];
  tableCharge: string;
  p: { kgs: (number | null)[]; prices: (number | null)[]; table: number | null; ready: boolean; total: number | null };
  busy: boolean;
  onWeight: (i: number, value: string) => void;
  onTableCharge: (value: string) => void;
  onConfirm: () => void;
}) {
  const orderedTotal = o.total;
  const tableId = `t-${o.kind}-${o.id}`;
  return (
    <>
      <ul className="divide-y divide-gray-100">
        {o.fish.map((f, i) => {
          const kg = p.kgs[i];
          const diff = kg == null ? 0 : roundKg(kg - f.ordered_kg);
          const inputId = `w-${o.kind}-${o.id}-${i}`;
          const bad = kg == null;
          return (
            <li key={i} className="p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <p className="flex items-center gap-2 font-bold text-navy text-base min-w-0 break-words">
                  <Fish size={16} className="shrink-0 text-ocean" aria-hidden /> {f.name}
                </p>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px]">
                <span className="rounded-full bg-gray-100 text-gray-700 px-2 py-0.5 font-semibold">Ordered {kgLabel(f.ordered_kg)}</span>
                <span className={`rounded-full px-2 py-0.5 font-semibold ${f.cleaning === "unclean" ? "bg-red-50 text-red-600" : "bg-gray-100 text-gray-700"}`}>
                  {cleaningLabel(f.cleaning)}
                  {f.cleaning === "unclean" && f.cleaning_charge ? ` +${aed(f.cleaning_charge)}` : ""}
                </span>
                <span className="rounded-full bg-gray-100 text-gray-700 px-2 py-0.5 font-semibold">{f.style} style</span>
                {f.processing_per_kg ? (
                  // The sum behind the price, so the weight taker can check it against the scale
                  <span className="rounded-full bg-gray-100 text-gray-700 px-2 py-0.5 font-semibold tabular-nums">
                    {kg != null ? `${kgLabel(kg)} × ${aed(f.processing_per_kg)}/kg${f.processing_min ? ` (min ${aed(f.processing_min)})` : ""} = ${aed(processingFor(f.processing_per_kg, kg, f.processing_min))}` : `${aed(f.processing_per_kg)} / kg`}
                  </span>
                ) : (
                  // No rate set for this fish or its cooking style: every weight prices at AED 0, which
                  // is easy to confirm without noticing. Say so here instead of showing a silent zero.
                  <span className="rounded-full bg-amber-50 text-amber-700 px-2 py-0.5 font-semibold">No price per kg set — this fish charges AED 0</span>
                )}
                <DishChoiceNote item={f} />
              </div>
              <div className="mt-2 flex flex-wrap items-end gap-3">
                <div>
                  <label htmlFor={inputId} className="block text-[10px] font-bold uppercase tracking-[2px] text-gray-500 mb-0.5">
                    Actual weight
                  </label>
                  <div className={`flex items-center rounded-lg border bg-white focus-within:ring-2 ${bad ? "border-red-300 focus-within:ring-red-200" : "border-gray-200 focus-within:ring-ocean/30 focus-within:border-ocean"}`}>
                    <input
                      id={inputId}
                      inputMode="decimal"
                      autoComplete="off"
                      enterKeyHint="done"
                      value={weights[i] ?? ""}
                      onChange={(e) => onWeight(i, e.target.value)}
                      onFocus={(e) => e.target.select()}
                      aria-invalid={bad}
                      aria-describedby={bad ? `${inputId}-err` : undefined}
                      disabled={busy}
                      className="w-24 bg-transparent px-2.5 py-2 text-xl font-bold tabular-nums text-navy outline-none disabled:opacity-50"
                    />
                    <span className="pr-3 text-sm font-semibold text-gray-400">kg</span>
                  </div>
                </div>
                <div className="flex-1 min-w-32 text-right pb-1">
                  {kg != null && diff !== 0 && (
                    <p className={`text-[11px] font-semibold ${diff > 0 ? "text-amber-600" : "text-sky-600"}`}>
                      {diff > 0 ? "+" : "−"}
                      {kgLabel(Math.abs(diff))} than ordered
                    </p>
                  )}
                  <p className="text-lg font-bold text-navy tabular-nums">{p.prices[i] != null ? aed(p.prices[i]!) : "–"}</p>
                </div>
              </div>
              {bad && (
                <p id={`${inputId}-err`} className="mt-1.5 text-xs text-red-600">
                  Enter the weight from the scale ({WEIGH_MIN_KG} to {WEIGH_MAX_KG} kg).
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="p-3 sm:p-4 border-t border-gray-100 bg-gray-50/60 space-y-1 text-[13px]">
        {o.charge ? (
          <p className="flex justify-between text-gray-600">
            <span>{o.cooking ? `${o.cooking} processing charge` : "Processing charge"}</span>
            <span className="tabular-nums">{aed(o.charge)}</span>
          </p>
        ) : null}
        {o.style_charges.map((c) => (
          <p key={c.style} className="flex justify-between text-gray-600">
            <span>{c.style} style charge</span>
            <span className="tabular-nums">{aed(c.charge)}</span>
          </p>
        ))}
        {o.kind === "booking" && (
          <div>
            <div className="flex items-center justify-between gap-3 text-gray-600">
              <label htmlFor={tableId}>
                Table charge <span className="text-gray-400">(optional)</span>
              </label>
              <div className={`flex items-center rounded-lg border bg-white focus-within:ring-2 ${p.table == null ? "border-red-300 focus-within:ring-red-200" : "border-gray-200 focus-within:ring-ocean/30 focus-within:border-ocean"}`}>
                <span className="pl-3 text-xs font-semibold text-gray-400">AED</span>
                <input
                  id={tableId}
                  inputMode="decimal"
                  autoComplete="off"
                  enterKeyHint="done"
                  placeholder="0"
                  value={tableCharge}
                  onChange={(e) => onTableCharge(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  aria-invalid={p.table == null}
                  aria-describedby={p.table == null ? `${tableId}-err` : undefined}
                  disabled={busy}
                  className="w-20 bg-transparent px-2 py-2 text-right text-base font-bold tabular-nums text-navy outline-none disabled:opacity-50"
                />
              </div>
            </div>
            {p.table == null && (
              <p id={`${tableId}-err`} className="mt-1 text-right text-xs text-red-600">
                Enter an amount up to AED {TABLE_CHARGE_MAX.toLocaleString("en-US")}, or leave it empty.
              </p>
            )}
          </div>
        )}
        <p className="flex justify-between font-bold text-navy text-base">
          <span>Total</span>
          <span className="tabular-nums">{p.total != null ? aed(p.total) : "–"}</span>
        </p>
        {p.total != null && p.total !== orderedTotal && <p className="text-right text-[11px] text-gray-400">When ordered: {aed(orderedTotal)}</p>}
        <button
          onClick={onConfirm}
          disabled={!p.ready || busy}
          className="mt-2 w-full flex items-center justify-center gap-2 bg-green-500 hover:bg-green-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white py-3 rounded-lg text-xs sm:text-sm font-bold uppercase tracking-wider transition-colors"
        >
          {busy ? (
            <>
              <Spinner size={16} /> Confirming...
            </>
          ) : (
            <>
              <Check size={16} aria-hidden /> Confirm &amp; send to kitchen{p.total != null ? ` · ${aed(p.total)}` : ""}
            </>
          )}
        </button>
      </div>
    </>
  );
}

// A weighed order: the weights, the total, whether it is still confirmed, and whether the customer's
// WhatsApp message went
function WeighedSummary({ o, busy, onResend }: { o: WeighOrder; busy: boolean; onResend: () => void }) {
  return (
    <>
      <ul className="divide-y divide-gray-100 text-sm">
        {o.fish.map((f, i) => (
          <li key={i} className="px-3 sm:px-4 py-2 flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="font-semibold text-navy">{f.name}</span>
              <span className="text-gray-500">
                {" "}
                · {kgLabel(f.kg)}
                {f.kg !== f.ordered_kg ? ` (ordered ${kgLabel(f.ordered_kg)})` : ""} · {cleaningLabel(f.cleaning)} · {f.style} style
                {f.processing_per_kg ? ` · with ${aed(processingFor(f.processing_per_kg, f.kg, f.processing_min))} processing` : ""}
              </span>
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{aed(f.price)}</span>
          </li>
        ))}
      </ul>
      <div className="p-3 sm:p-4 border-t border-gray-100 bg-gray-50/60 space-y-1.5 text-[13px]">
        {o.table_charge ? (
          <p className="flex justify-between text-gray-600">
            <span>Table charge</span>
            <span className="tabular-nums">{aed(o.table_charge)}</span>
          </p>
        ) : null}
        <p className="flex justify-between font-bold text-navy">
          <span>Total{o.style_charges.length ? ` (with ${aed(orderCharges(o.charge, o.style_charges))} charges)` : o.charge ? ` (with ${aed(o.charge)} processing)` : ""}</span>
          <span className="tabular-nums">{aed(o.total)}</span>
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
          {o.status === "cancelled" ? (
            <span className="inline-flex items-center gap-1 font-bold text-red-600">
              <XCircle size={12} aria-hidden /> Cancelled since
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-bold text-green-700">
              <CheckCircle2 size={12} aria-hidden /> Confirmed, sent to the kitchen
            </span>
          )}
          {o.weighed_at && (
            <span>
              Weighed {dubaiClock(o.weighed_at)}
              {o.weighed_by ? ` by ${o.weighed_by}` : ""}
            </span>
          )}
        </p>
        {o.status === "confirmed" &&
          (o.whatsapp_sent_at ? (
            <p className="flex items-center gap-1.5 text-[11px] text-[#128C7E]">
              <MessageCircle size={12} aria-hidden /> WhatsApp message sent {dubaiClock(o.whatsapp_sent_at)}
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-start gap-1.5 text-[11px] text-red-500 min-w-0">
                <MessageCircle size={12} className="shrink-0 mt-0.5" aria-hidden /> WhatsApp not sent{o.whatsapp_error ? `: ${o.whatsapp_error}` : ""}
              </p>
              <button
                onClick={onResend}
                disabled={busy}
                className="flex items-center gap-1.5 bg-[#25D366]/10 text-[#128C7E] hover:bg-[#25D366]/20 disabled:opacity-50 px-3 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors"
              >
                {busy ? <><Spinner size={13} /> Sending...</> : <><MessageCircle size={13} aria-hidden /> Send WhatsApp again</>}
              </button>
            </div>
          ))}
      </div>
    </>
  );
}
