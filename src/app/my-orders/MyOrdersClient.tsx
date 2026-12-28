"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CalendarDays, Check, MessageSquareText, ChefHat, ChevronDown, Clock, Fish, MapPin, Package, RefreshCw, ScanLine, ShoppingBag, Trash2, Truck, Users, UtensilsCrossed } from "lucide-react";
import DishChoiceNote from "@/components/DishChoiceNote";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import PhoneVerify from "@/components/PhoneVerify";
import { COUNTRIES, countryNumberProblem, fullNumber } from "@/lib/phone-countries";
import { bookingFood, canOrderAtTable, formatDate, formatTime, tableLabel, visitDate } from "@/lib/bookings";
import { cookingLabel, dubaiClock, dubaiDateTime } from "@/lib/deliveries";
import { formatPrice } from "@/lib/offers";
import type { KitchenStatus } from "@/lib/kitchen";
import { readSeen, SEEN_EVENT, statusKey, writeSeen } from "@/lib/my-orders";
import { forgetMyNumber, myOrders, removeMyOrder, type MyBooking, type MyDelivery, type MyOrders } from "./actions";

// The camera, loaded only when the customer opens it
const TableScanner = dynamic(() => import("@/components/TableScanner"), { ssr: false });

// My Orders: the customer's table bookings and deliveries, by their WhatsApp number. The number is
// proved on this device first (the same WhatsApp code as the booking and delivery forms), then the
// device remembers it for 2 days.

type Tab = "bookings" | "deliveries";

const KITCHEN_TEXT: Record<KitchenStatus, string> = {
  waiting: "In the kitchen",
  cooking: "Being cooked",
  done: "Ready",
  cancelled: "Cancelled",
};

// One status line for a booking or delivery: confirmed by the restaurant, then the kitchen
function statusOf(status: string, kitchen: KitchenStatus | null, kind: Tab, takeaway = false) {
  if (status === "cancelled") return { text: "Cancelled", tone: "bg-gray-100 text-gray-600", icon: null };
  // The visit is over (the restaurant finished it): no longer "Confirmed"
  if (status === "completed") return { text: kind === "bookings" ? "Visit complete" : takeaway ? "Collected" : "Delivered", tone: "bg-gray-100 text-gray-600", icon: Check };
  if (status === "new") return { text: kind === "bookings" ? "Waiting for confirmation" : "Received · waiting for confirmation", tone: "bg-amber-50 text-amber-800", icon: Clock };
  if (kitchen && kitchen !== "cancelled") {
    if (kitchen === "done") return { text: takeaway ? "Ready to collect" : kind === "deliveries" ? "Ready · on its way soon" : "Your food is ready", tone: "bg-green-50 text-green-800", icon: Check };
    return { text: `Confirmed · ${KITCHEN_TEXT[kitchen].toLowerCase()}`, tone: kitchen === "cooking" ? "bg-orange-50 text-orange-800" : "bg-green-50 text-green-800", icon: ChefHat };
  }
  return { text: "Confirmed", tone: "bg-green-50 text-green-800", icon: Check };
}

const when = (d: string) => (d ? dubaiDateTime(d) : ""); // Dubai time, as the booking times and "ready about" are

export default function MyOrdersClient() {
  const [data, setData] = useState<MyOrders | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [updated, setUpdated] = useState<Set<string>>(new Set()); // "booking:<id>": changed since the last visit

  const load = async () => {
    setRefreshing(true);
    const res = await myOrders().catch(() => ({ phone: null }) as MyOrders);
    // Orders whose status changed since this device last looked get "Updated"; now they are seen
    // (the navbar's My Orders badge clears)
    if (res.phone) {
      const seen = readSeen();
      const now: Record<string, string> = {};
      const changed = new Set<string>();
      for (const b of res.bookings) now[`booking:${b.id}`] = statusKey(b.status, b.kitchen);
      for (const d of res.deliveries) now[`delivery:${d.id}`] = statusKey(d.status, d.kitchen);
      if (seen) for (const [key, value] of Object.entries(now)) if (key in seen && seen[key] !== value) changed.add(key);
      setUpdated((prev) => new Set([...prev, ...changed]));
      writeSeen(now);
      window.dispatchEvent(new Event(SEEN_EVENT));
    }
    setData(res);
    setRefreshing(false);
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first load
    load();
  }, []);

  // "Remove": the order leaves this list (the restaurant keeps its record)
  const removed = (kind: "booking" | "delivery", id: string) =>
    setData((d) =>
      d && d.phone
        ? { ...d, bookings: kind === "booking" ? d.bookings.filter((b) => b.id !== id) : d.bookings, deliveries: kind === "delivery" ? d.deliveries.filter((x) => x.id !== id) : d.deliveries }
        : d
    );

  const switchNumber = async () => {
    await forgetMyNumber();
    setData({ phone: null });
  };

  return (
    <>
      <Navbar />
      <main className="min-h-dvh bg-[#F7F3EA] px-4 sm:px-6 pt-[124px] pb-16 md:pt-[175px] text-navy">
        <div className="mx-auto max-w-4xl">
          <span className="mb-3 block text-[9px] font-bold uppercase tracking-[4px] text-ocean">Boat Seafood Restaurant</span>
          <h1 className="font-playfair text-4xl md:text-5xl font-bold mb-2 flex items-center gap-3">
            <Package size={34} className="text-ocean" aria-hidden /> My Orders
          </h1>

          {data === null ? (
            <p className="mt-8 rounded-2xl bg-white p-10 text-center text-navy/50">Loading your orders...</p>
          ) : !data.phone ? (
            <FindOrders onVerified={load} />
          ) : (
            <>
              <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-navy/60">
                <span>
                  Orders for <b className="text-navy whitespace-nowrap">+{data.phone}</b>
                </span>
                <button onClick={switchNumber} className="text-[12px] font-bold uppercase tracking-[1.5px] text-ocean hover:text-navy">Use another number</button>
                <button onClick={load} disabled={refreshing} className="ml-auto inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[1.5px] text-navy/60 hover:text-navy disabled:opacity-50">
                  <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} aria-hidden /> Refresh
                </button>
              </div>

              {/* Bookings and deliveries together, newest first: each card says which it is */}
              {data.bookings.length + data.deliveries.length === 0 ? (
                <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
                  <p className="mb-5 font-playfair text-xl italic text-navy/50">No orders yet.</p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <Link href="/book" className="inline-block rounded-lg bg-navy px-7 py-3.5 font-jost text-[10px] font-bold uppercase tracking-[3px] text-cream no-underline hover:bg-ocean hover:text-navy">Book a table</Link>
                    <Link href="/menu" className="inline-block rounded-lg border border-navy/25 px-7 py-3.5 font-jost text-[10px] font-bold uppercase tracking-[3px] text-navy no-underline hover:border-navy">Order from the menu</Link>
                  </div>
                </div>
              ) : (
                <ul className="flex flex-col gap-4">
                  {[
                    ...data.bookings.map((b) => ({ at: b.created_at, el: <BookingCard key={`b-${b.id}`} b={b} updated={updated.has(`booking:${b.id}`)} onRemoved={() => removed("booking", b.id)} /> })),
                    ...data.deliveries.map((d) => ({ at: d.created_at, el: <DeliveryCard key={`d-${d.id}`} d={d} updated={updated.has(`delivery:${d.id}`)} onRemoved={() => removed("delivery", d.id)} /> })),
                  ]
                    .sort((a, b) => (b.at > a.at ? 1 : b.at < a.at ? -1 : 0))
                    .map((x) => x.el)}
                </ul>
              )}
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}

// When it was placed, and "Remove" for an order the customer is done with (cancelled, or the food
// ready): asks once ("Remove? Yes / No"), then the card goes. The restaurant keeps its record.
function CardFooter({ text, kind, id, removable, onRemoved }: { text: string; kind: "booking" | "delivery"; id: string; removable: boolean; onRemoved: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    const res = await removeMyOrder(kind, id).catch(() => ({ ok: false as const, error: "Could not remove it. Please try again." }));
    setBusy(false);
    if (res.ok) onRemoved();
    else {
      setError(res.error);
      setAsking(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <p className="text-[11px] text-navy/40">{text}</p>
      {removable &&
        (asking ? (
          <span className="flex items-center gap-2 text-[12px]">
            <span className="text-navy/60">Remove from My Orders?</span>
            <button type="button" onClick={remove} disabled={busy} className="rounded-md bg-offer px-2.5 py-1 font-bold text-white hover:opacity-90 disabled:opacity-60">
              {busy ? "Removing..." : "Yes"}
            </button>
            <button type="button" onClick={() => setAsking(false)} disabled={busy} className="rounded-md px-2.5 py-1 font-bold text-navy/60 hover:bg-navy/5">
              No
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-bold uppercase tracking-[1.5px] text-navy/45 transition-colors hover:bg-offer/10 hover:text-offer"
          >
            <Trash2 size={13} aria-hidden /> Remove
          </button>
        ))}
      {error && <p role="alert" className="w-full text-[12px] font-semibold text-offer">{error}</p>}
    </div>
  );
}

// The restaurant's note, written when it confirmed the order
function RestaurantNote({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-ocean/10 px-4 py-2.5 text-[14px] text-navy">
      <MessageSquareText size={15} className="mt-0.5 shrink-0 text-ocean" aria-hidden />
      <span>
        <b className="font-semibold">Note from Boat:</b> {text}
      </span>
    </p>
  );
}

// Changed since the customer last looked
function UpdatedTag() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-offer px-2.5 py-1 text-[10px] font-bold uppercase tracking-[1.5px] text-white">
      <Bell size={11} aria-hidden /> Updated
    </span>
  );
}

function StatusPill({ status, kitchen, kind, takeaway }: { status: string; kitchen: KitchenStatus | null; kind: Tab; takeaway?: boolean }) {
  const s = statusOf(status, kitchen, kind, takeaway);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${s.tone}`}>
      {s.icon && <s.icon size={13} aria-hidden />} {s.text}
    </span>
  );
}

function Dishes({ items, total, tableCharge }: { items: MyBooking["items"]; total: number | null; tableCharge?: number | null }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const count = items.reduce((n, i) => n + i.quantity, 0);
  return (
    <div className="rounded-xl border border-navy/10">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-[12px] font-bold uppercase tracking-[1.5px] text-navy/70 hover:text-navy">
        <span className="flex items-center gap-2">
          <UtensilsCrossed size={14} aria-hidden /> {count} {count === 1 ? "dish" : "dishes"}
          {total ? <span className="normal-case tracking-normal font-semibold text-navy">· AED {formatPrice(total)}</span> : null}
        </span>
        <ChevronDown size={15} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <ul className="divide-y divide-navy/5 border-t border-navy/10">
          {items.map((i, idx) => (
            <li key={idx} className="flex items-center gap-3 px-4 py-2">
              <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-navy/5">
                {i.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- menu photos come from Cloudinary as they are
                  <img src={i.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <UtensilsCrossed size={14} className="absolute inset-0 m-auto text-navy/25" aria-hidden />
                )}
              </span>
              <span className="min-w-6 rounded bg-navy px-1 text-center text-[11px] font-bold leading-6 text-white">{i.quantity}</span>
              <span className="min-w-0"><span className="block text-[14px] text-navy/80">{i.name}</span><DishChoiceNote item={i} className="mt-1" /></span>
            </li>
          ))}
          {tableCharge ? (
            <li className="flex justify-between gap-3 px-4 py-2 text-[14px] text-navy/80">
              <span>Table charge</span>
              <span className="whitespace-nowrap">AED {formatPrice(tableCharge)}</span>
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}

// A table booked without food: scan the QR code on the table, or go to the menu. Both open the menu for
// this booking (?booking=), so the food is ordered for its table: at once during the visit, as a
// pre-order before it (placeBookingOrder in src/app/menu/actions.ts).
function AddFood({ b, when }: { b: MyBooking; when: "now" | "before" }) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  const menu = (table?: string) => `/menu?booking=${encodeURIComponent(b.id)}${table ? `&table=${encodeURIComponent(table)}` : ""}`;
  const button = "flex flex-1 basis-52 items-center justify-center gap-2 rounded-lg px-5 py-3 font-jost text-[10px] font-bold uppercase tracking-[2px] no-underline transition-colors";
  return (
    <div className="rounded-xl border border-ocean/40 bg-ocean/10 p-4">
      <p className="text-[14px] font-semibold text-navy">No food ordered yet</p>
      <p className="mb-3 text-[13px] leading-snug text-navy/65">
        {when === "now" ? `Order now for ${tableLabel(b.table)}.` : `Order now, and we have it ready for your visit at ${tableLabel(b.table)}.`}
      </p>
      <div className="flex flex-wrap gap-2.5">
        <button type="button" onClick={() => setScanning(true)} className={`${button} border border-navy/25 bg-white text-navy hover:border-navy`}>
          <ScanLine size={15} aria-hidden /> Scan table QR
        </button>
        <Link href={menu()} prefetch={false} className={`${button} bg-navy text-cream hover:bg-ocean hover:text-navy`}>
          <UtensilsCrossed size={14} aria-hidden /> Go to the menu
        </Link>
      </div>
      {scanning && b.table && <TableScanner table={b.table} onTable={(t) => router.push(menu(t))} onMenu={() => router.push(menu())} onClose={() => setScanning(false)} />}
    </div>
  );
}

function BookingCard({ b, updated, onRemoved }: { b: MyBooking; updated: boolean; onRemoved: () => void }) {
  // The table to order against while the guests are there, or null (src/lib/bookings.ts)
  const orderTable = canOrderAtTable(b);
  // No food at all yet: the two ways to order it
  const addFood = b.items.length || b.ordered ? null : bookingFood(b);
  return (
    <li className={`rounded-2xl bg-white p-5 shadow-sm flex flex-col gap-3 ${b.status === "cancelled" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[2px] text-ocean">
            {b.type === "fish" ? <Fish size={13} aria-hidden /> : <CalendarDays size={13} aria-hidden />} {b.type === "fish" ? "Fish preparation" : "Table booking"}
          </p>
          <p className="font-playfair text-xl font-bold leading-tight">
            {formatDate(visitDate(b.date, b.time))} · {formatTime(b.time)}
          </p>
        </div>
        <span className="flex flex-wrap items-center gap-2">
          {updated && <UpdatedTag />}
          <StatusPill status={b.status} kitchen={b.kitchen} kind="bookings" />
        </span>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-navy/70">
        <span className="flex items-center gap-1.5"><Users size={14} aria-hidden /> {b.guests} {b.guests === 1 ? "guest" : "guests"}</span>
        {b.type === "fish" ? (
          b.fish_type && <span className="flex items-center gap-1.5"><Fish size={14} aria-hidden /> {b.fish_type}</span>
        ) : (
          <span className="flex items-center gap-1.5"><UtensilsCrossed size={14} aria-hidden /> {tableLabel(b.table)}</span>
        )}
        {b.cooking_minutes && b.items.length ? <span className="flex items-center gap-1.5"><ChefHat size={14} aria-hidden /> {cookingLabel(b.cooking_minutes)}</span> : null}
      </div>
      {b.note && <RestaurantNote text={b.note} />}
      <Dishes items={b.items} total={b.items_total} tableCharge={b.table_charge} />
      {addFood && <AddFood b={b} when={addFood} />}
      {orderTable && !addFood && (
        // The guests are at their table now: they can order more food themselves, under this table.
        // The menu opens in table mode, exactly as the QR code on the table opens it.
        <Link
          href={`/menu?table=${encodeURIComponent(orderTable)}`}
          className="flex items-center justify-center gap-2 rounded-lg bg-navy px-5 py-3 font-jost text-[10px] font-bold uppercase tracking-[3px] text-cream no-underline transition-colors hover:bg-ocean hover:text-navy"
        >
          <UtensilsCrossed size={14} aria-hidden /> Order food at {tableLabel(orderTable)}
        </Link>
      )}
      <CardFooter text={`Booked ${when(b.created_at)}`} kind="booking" id={b.id} removable={b.status === "cancelled" || b.status === "completed" || b.kitchen === "done"} onRemoved={onRemoved} />
    </li>
  );
}

function DeliveryCard({ d, updated, onRemoved }: { d: MyDelivery; updated: boolean; onRemoved: () => void }) {
  return (
    <li className={`rounded-2xl bg-white p-5 shadow-sm flex flex-col gap-3 ${d.status === "cancelled" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[2px] text-ocean">
            {d.takeaway ? <ShoppingBag size={13} aria-hidden /> : <Truck size={13} aria-hidden />} {d.takeaway ? "Take Away" : "Delivery"}
          </p>
          <p className="font-playfair text-xl font-bold leading-tight">
            {d.items_total != null ? `AED ${formatPrice(d.items_total)}` : d.status === "cancelled" ? "Fresh catch" : "Price after weighing"}
          </p>
        </div>
        <span className="flex flex-wrap items-center gap-2">
          {updated && <UpdatedTag />}
          <StatusPill status={d.status} kitchen={d.kitchen} kind="deliveries" takeaway={d.takeaway} />
        </span>
      </div>
      <div className="flex flex-col gap-1 text-[14px] text-navy/70">
        <span className="flex items-start gap-1.5"><MapPin size={14} className="mt-0.5 shrink-0" aria-hidden /> {d.location}</span>
        {d.status === "confirmed" && d.cooking_minutes ? (
          <span className="flex items-center gap-1.5">
            <ChefHat size={14} aria-hidden /> {cookingLabel(d.cooking_minutes)}
            {d.ready_at ? ` · ready about ${dubaiClock(d.ready_at)}` : ""}
          </span>
        ) : null}
      </div>
      {d.note && <RestaurantNote text={d.note} />}
      <Dishes items={d.items} total={null} />
      <CardFooter text={`Ordered ${when(d.created_at)}`} kind="delivery" id={d.id} removable={d.status === "cancelled" || d.status === "completed" || d.kitchen === "done"} onRemoved={onRemoved} />
    </li>
  );
}

// Not verified on this device yet: the number, then the WhatsApp code
function FindOrders({ onVerified }: { onVerified: () => void }) {
  const [country, setCountry] = useState<string>(COUNTRIES[0][0]);
  const [typed, setTyped] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const phone = typed.trim() ? fullNumber(country, typed) : "";

  if (verifying) {
    return (
      <div className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
        <PhoneVerify phone={phone} onVerified={onVerified} onBack={() => setVerifying(false)} />
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (typed.replace(/\D/g, "").length < 7) return setError("Please enter your phone number.");
        if (countryNumberProblem(phone)) return setError(countryNumberProblem(phone));
        setError(null);
        setVerifying(true);
      }}
      className="mt-6 rounded-2xl bg-white p-6 shadow-sm flex flex-col gap-4"
    >
      <p className="text-[15px] text-navy/70 leading-relaxed">
        Enter the WhatsApp number you booked or ordered with. We check it is yours with a code on WhatsApp, then you see your table bookings and deliveries.
      </p>
      <div>
        <label htmlFor="mo-phone" className="mb-1.5 block text-[9px] font-bold uppercase tracking-[2px] text-navy/70">Phone number (WhatsApp)</label>
        <div className="flex items-stretch gap-2">
          <label htmlFor="mo-country" className="sr-only">Country code</label>
          <select id="mo-country" value={country} onChange={(e) => setCountry(e.target.value)} className="w-28 shrink-0 rounded-lg border border-navy/20 bg-white px-2 text-[15px] text-navy outline-none focus:border-navy">
            {COUNTRIES.map(([code, flag, label]) => (
              <option key={code} value={code}>{flag} +{code} {label}</option>
            ))}
          </select>
          <input
            id="mo-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            maxLength={20}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="e.g. 50 123 4567"
            className="min-w-0 flex-1 rounded-lg border border-navy/20 bg-white px-3.5 py-2.5 text-[16px] text-navy outline-none placeholder:text-navy/30 focus:border-navy focus:ring-2 focus:ring-ocean/40"
          />
        </div>
      </div>
      {error && <p role="alert" className="text-[13px] font-semibold text-offer">{error}</p>}
      <button type="submit" className="rounded-lg bg-navy py-4 font-jost text-[11px] font-bold uppercase tracking-[3px] text-cream hover:bg-ocean hover:text-navy">
        Show my orders
      </button>
    </form>
  );
}
