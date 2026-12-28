"use client";

import { FreshCatchDetails, FreshCatchTag, WaitingForWeighing } from "../FreshCatchTag";
import { needsWeighing } from "@/lib/fresh-catch";
import { useState } from "react";
import Link from "next/link";
import { notifyBookingComplete, notifyBookingCooking, notifyBookingInKitchen, notifyBookingReady, notifyCookingStarted, notifySentToKitchen, resendBookingConfirmation, setBookingStatus, deleteBooking, type BookingRow, type BookingTableOrder, type BookingStatusFilter, type BookingTypeFilter } from "../actions";
import { actionFailed, confirmDialog, confirmWithCookingTime, cancelWithReason, saved } from "../client-helpers";
import { toast } from "../Toaster";
import Pagination from "../Pagination";
import SearchBox from "../SearchBox";
import OpenConfirmedFromLink from "../OpenConfirmedFromLink";
import { useAbortableFetch, useDebouncedSearch } from "../use-admin-list";
import { CalendarDays, Fish, Users, Phone, Mail, MessageCircle, Check, X, Trash2, RefreshCw, Clock, StickyNote, UtensilsCrossed, ChefHat, CookingPot, Send, Heart, Armchair } from "lucide-react";
import DishChoiceNote from "@/components/DishChoiceNote";
import { formatPrice } from "@/lib/offers";
import { formatDate, FISH_PREP_ENABLED, formatTime, tableLabel, visitAt, visitDate, type BookingStatus } from "@/lib/bookings";
import { cookingLabel, dubaiClock, dubaiDateTime } from "@/lib/deliveries";
import { SkeletonCards } from "../Skeleton";
import { useDeskArea } from "../desk-role";
import { useBusy } from "../use-busy";
import Spinner from "@/components/Spinner";

// Bookings per page (2 rows of 3 on wide screens)
const PAGE_SIZE = 9;
// New bookings show up without reloading
const POLL_MS = 8_000; // the fallback when the live stream is not coming through

const TYPES: { value: BookingTypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "table", label: "Table" },
  { value: "fish", label: "Fish Preparation" },
];

const STATUSES: { value: BookingStatusFilter; label: string }[] = [
  { value: "new", label: "New" },
  { value: "all", label: "All" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const STATUS_STYLE: Record<BookingStatus, string> = {
  new: "bg-orange-100 text-orange-700",
  confirmed: "bg-green-100 text-green-700",
  completed: "bg-slate-200 text-slate-700",
  cancelled: "bg-gray-200 text-gray-600",
};

type View = { type: BookingTypeFilter; status: BookingStatusFilter; page: number };

// The badge on the card: new / cancelled, or once confirmed what the kitchen is doing with the
// pre-ordered food (the same steps as a delivery)
function statusOf(b: BookingRow) {
  if (b.status !== "confirmed")
    return { label: b.status === "new" ? "New" : b.status === "completed" ? "Completed" : "Cancelled", style: STATUS_STYLE[b.status] };
  // The pre-order and the food ordered at the table together: what is still to be done shows first
  const all = [b.kitchen, ...(b.table_orders ?? []).map((o) => o.kitchen)].map((x) => x?.status);
  const k = (["cooking", "waiting", "done"] as const).find((s) => all.includes(s));
  if (k === "waiting") return { label: "In kitchen", style: "bg-amber-100 text-amber-800" };
  if (k === "cooking") return { label: "Cooking", style: "bg-orange-100 text-orange-800" };
  if (k === "done") return { label: "Food ready", style: "bg-emerald-600 text-white" };
  return { label: "Confirmed", style: STATUS_STYLE.confirmed };
}

type Data = { bookings: BookingRow[]; total: number; counts: Record<BookingStatusFilter, number>; whatsappApi: boolean };

export default function AdminBookingsPage() {
  // The reception desk (/reception/bookings) uses this page too, without Delete
  const { role, base } = useDeskArea();
  const isAdmin = role === "admin";
  const [view, setView] = useState<View>({ type: "all", status: "new", page: 0 });
  // Search on the server (name, phone, email, table, fish, notes, dish): debounced, and an older
  // request is aborted when a newer one starts (src/app/admin/use-admin-list.ts). A new search starts on page 1.
  const s = useDebouncedSearch(() => setView((v) => ({ ...v, page: 0 })));
  const url = `/api/admin/bookings?${new URLSearchParams({ page: String(view.page), size: String(PAGE_SIZE), type: view.type, status: view.status, q: s.query })}`;
  const f = useAbortableFetch<Data>(url, {
    pollMs: POLL_MS, // new bookings show up without reloading
    // This page has emptied (e.g. bookings confirmed): go to the last page that still has some
    onData: ({ bookings, total }) => {
      if (bookings.length === 0 && total > 0 && view.page > 0) {
        setView((v) => ({ ...v, page: Math.ceil(total / PAGE_SIZE) - 1 }));
        return false;
      }
    },
  });
  const bookings = f.data?.bookings ?? [];
  const total = f.data?.total ?? 0;
  const counts = f.data?.counts ?? { all: 0, new: 0, confirmed: 0, completed: 0, cancelled: 0 };
  // true = the WhatsApp API is set up: Confirm sends the message from the restaurant's number.
  // false = Confirm opens WhatsApp with the message ready, and staff tap Send.
  const whatsappApi = f.data?.whatsappApi ?? false;
  const loaded = !f.loading;
  const load = f.reload;
  const [notice, setNotice] = useState<string | null>(null);

  const show = (next: View) => setView(next);
  const openConfirmed = () => {
    s.clearSearch();
    show({ type: "all", status: "confirmed", page: 0 });
  };

  // The booking's messages, step by step like a delivery's: "cooking started" (once a chef started
  // the pre-order: when it is ready and a short note) and "table ready" (a short note)
  const [telling, setTelling] = useState<string | null>(null);

  // "Send: in the kitchen" (the pre-order reached the kitchen, before a chef presses Start): the
  // guest hears that it moved on. This is the step right after the weight taker confirms a weighed
  // fresh catch; "Send: cooking started" is the next message.
  // order: food ordered at the table; without it, the booking's pre-order
  const tellInKitchen = async (b: BookingRow, order?: BookingTableOrder) => {
    const picked = await confirmWithCookingTime({
      title: `Tell ${b.name} the order is in the kitchen?`,
      text: `${b.name} (${b.phone}) gets a WhatsApp message that the booking is confirmed and the ${order ? "dishes they ordered" : "pre-ordered dishes"} have gone to our kitchen, and that we will tell them when the cooking starts.`,
      confirmText: "Send WhatsApp",
      withNote: true,
      withTime: false,
      confirmColor: "#25D366",
    });
    if (!picked) return;
    setTelling(order?.id ?? b.id);
    const res = await (order ? notifySentToKitchen(order.id, picked.note) : notifyBookingInKitchen(b.id, picked.note));
    setTelling(null);
    if (actionFailed(res)) return;
    toast(`WhatsApp sent to ${b.name}: the order is in the kitchen`);
    load();
  };
  // Confirm, Cancel and Send WhatsApp: a spinner on the button while the server works
  const busy = useBusy();
  const tellCooking = async (b: BookingRow, order?: BookingTableOrder) => {
    const picked = await confirmWithCookingTime({
      title: `Tell ${b.name} their dishes are being prepared?`,
      text: `${b.name} (${b.phone}) gets a WhatsApp message that our chef has started ${order ? "the dishes they ordered" : "their pre-ordered dishes for the visit"}, with the time below.`,
      confirmText: "Send WhatsApp",
      timeLabel: "Ready in",
      withNote: true,
      confirmColor: "#25D366",
    });
    if (!picked) return;
    setTelling(order?.id ?? b.id);
    const res = await (order ? notifyCookingStarted(order.id, picked.minutes, picked.note) : notifyBookingCooking(b.id, picked.minutes, picked.note));
    setTelling(null);
    if (actionFailed(res)) return;
    toast(`WhatsApp sent to ${b.name}: ready in ${cookingLabel(picked.minutes)}`);
    load();
  };
  const tellReady = async (b: BookingRow) => {
    const picked = await confirmWithCookingTime({
      title: `Tell ${b.name} their table is ready?`,
      text: `${b.name} (${b.phone}) gets a WhatsApp message that ${b.table ? tableLabel(b.table) : "their table"} is ready${b.items?.length ? " with their pre-ordered dishes" : ""}, and that we look forward to welcoming them.`,
      confirmText: "Send WhatsApp",
      withTime: false,
      withNote: true,
      confirmColor: "#25D366",
    });
    if (!picked) return;
    setTelling(b.id);
    const res = await notifyBookingReady(b.id, picked.note);
    setTelling(null);
    if (actionFailed(res)) return;
    toast(`WhatsApp sent to ${b.name}: table ready`);
    load();
  };
  // The last step, after the visit: a thank-you with the Google review link and a short note
  const tellComplete = async (b: BookingRow) => {
    const picked = await confirmWithCookingTime({
      title: `Thank ${b.name} for their visit?`,
      text: `${b.name} (${b.phone}) gets a WhatsApp message thanking them for dining with us, with the link to leave a Google review.`,
      confirmText: "Send WhatsApp",
      withTime: false,
      withNote: true,
      confirmColor: "#25D366",
    });
    if (!picked) return;
    setTelling(b.id);
    const res = await notifyBookingComplete(b.id, picked.note);
    setTelling(null);
    if (actionFailed(res)) return;
    toast(`WhatsApp sent to ${b.name}: visit complete`);
    load();
  };

  // Finish the visit without sending anything: the table has to free up even when WhatsApp can not
  // reach the guest (a message we start only goes within 24 hours of their last one).
  // It can't be undone here, so the popup says whose visit it is and warns when it looks like a slip:
  // before the booking's time, or with the pre-order still in the kitchen
  const markCompleted = async (b: BookingRow) => {
    const early = visitAt(b.date, b.time).getTime() > Date.now();
    const cooking = (!!b.items?.length && b.kitchen?.status !== "done") || !!b.table_orders?.some((o) => o.kitchen?.status === "waiting" || o.kitchen?.status === "cooking");
    const ok = await confirmDialog({
      title: early ? "This visit has not started yet. Complete it?" : "Have the guests left?",
      text: [
        `${b.name} · ${tableLabel(b.table)} · ${formatDate(visitDate(b.date, b.time))}, ${formatTime(b.time)}`,
        ...(cooking ? ["The kitchen has not finished their food yet."] : []),
        "The booking moves to Completed and the table is free for the next guest. This can't be undone. No message is sent.",
      ].join("\n\n"),
      confirmText: "Yes, complete",
      cancelText: "No, go back",
      danger: early || cooking,
    });
    if (!ok) return;
    const res = await busy.run(`${b.id}:completed`, () => setBookingStatus(b.id, "completed"));
    if (!res || actionFailed(res)) return;
    toast(`The visit for ${b.name} is complete`);
    load();
  };

  const changeStatus = async (b: BookingRow, status: BookingStatus) => {
    // Cancelling asks for an optional reason: it goes in the WhatsApp message the guest gets
    let reason = "";
    if (status === "cancelled") {
      const typed = await cancelWithReason({ title: "Cancel this booking?", text: `The booking for ${b.name} will be cancelled, and ${b.name} gets a WhatsApp message.` });
      if (typed === null) return;
      reason = typed;
    }
    // Confirming asks only for a note (no cooking time: the time goes with "Send: cooking started")
    const cooking: number | undefined = undefined;
    let note = "";
    if (status === "confirmed") {
      const picked = await confirmWithCookingTime({
        title: `Confirm ${b.name}'s booking?`,
        text: b.items?.length ? "The pre-ordered dishes go to the kitchen screen, and the guest gets the confirmation on WhatsApp." : "The guest gets the confirmation on WhatsApp.",
        confirmText: "Confirm booking",
        withTime: false,
        withNote: true,
      });
      if (!picked) return;
      note = picked.note;
    }
    // The confirmation goes only from Boat's WhatsApp number (Wati), never from the staff
    // member's own phone. If it can't go yet, the card says so and "Send WhatsApp" tries again
    const res = await busy.run(`${b.id}:${status}`, () => setBookingStatus(b.id, status, cooking, status === "cancelled" ? reason : note));
    if (!res || actionFailed(res)) return;
    const wa = res.ok ? res.data : undefined;
    toast(status === "confirmed" ? `Booking for ${b.name} confirmed` : status === "cancelled" ? `Booking for ${b.name} cancelled` : `Booking for ${b.name} updated`);
    const done = status === "cancelled" ? "cancelled" : status === "confirmed" ? "confirmed" : "updated";
    if (wa?.whatsapp === "sent") setNotice(`Booking ${done}. WhatsApp message sent to ${b.name} (${b.phone}) from Boat's number.`);
    if (wa?.whatsapp === "failed") toast(`Booking ${done}, but the WhatsApp message was not sent: ${wa.error}`, "error");
    load();
  };

  const resend = async (b: BookingRow) => {
    const res = await busy.run(`${b.id}:resend`, () => resendBookingConfirmation(b.id));
    if (!res || actionFailed(res)) return;
    const wa = res.ok ? res.data : undefined;
    if (wa?.whatsapp === "sent") setNotice(`WhatsApp message sent to ${b.name} (${b.phone}) from Boat's number.`);
    else toast(`WhatsApp message not sent: ${wa?.error ?? "please try again"}`, "error");
    load();
  };

  const remove = async (b: BookingRow) => {
    const ok = await confirmDialog({
      title: "Delete this booking?",
      text: `The booking for ${b.name} will be deleted. This cannot be undone.`,
      confirmText: "Yes, delete",
      danger: true,
    });
    if (!ok) return;
    // Gone at once; back if refused
    f.mutate((d) => ({ ...d, bookings: d.bookings.filter((x) => x.id !== b.id), total: Math.max(0, d.total - 1) }));
    if (actionFailed(await saved(deleteBooking(b.id)))) return load();
    toast("Booking deleted");
    load();
  };

  const statusLabel = STATUSES.find((s) => s.value === view.status)!.label.toLowerCase();

  return (
    <div className="space-y-6">
      <OpenConfirmedFromLink onOpen={openConfirmed} />
      <div className="flex flex-col items-start md:flex-row md:justify-between md:items-center gap-3">
        <div className="min-w-0 w-full md:w-auto">
          <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">Table Booking</h1>
          <p className="text-sm md:text-base text-gray-500">{FISH_PREP_ENABLED ? "Table reservations and fish-preparation requests from the website (/book)." : "Table bookings from the website (/book)."}</p>
        </div>
        <button
          onClick={load}
          className="flex items-center justify-center gap-2 whitespace-nowrap bg-white border border-gray-200 hover:bg-gray-50 text-gray-600 px-4 py-2 rounded-lg transition-all shrink-0"
        >
          <RefreshCw size={16} />
          <span className="text-xs font-bold uppercase tracking-wider">Refresh</span>
        </button>
      </div>

      <SearchBox
        value={s.search}
        onChange={s.setSearch}
        onEnter={s.searchNow}
        onClear={s.clearSearch}
        busy={s.typing || f.pending}
        placeholder="Search name, phone, table or dish"
        label="Search bookings"
      />

      <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        {/* Table / fish preparation: only while fish preparation is offered (FISH_PREP_ENABLED) */}
        {FISH_PREP_ENABLED && <div role="tablist" aria-label="Booking type" className="flex gap-1 p-1 bg-gray-100 rounded-lg w-full sm:w-fit">
          {TYPES.map((t) => (
            <button
              key={t.value}
              role="tab"
              aria-selected={view.type === t.value}
              onClick={() => show({ ...view, type: t.value, page: 0 })}
              className={`flex-1 sm:flex-none px-3 sm:px-4 py-2 rounded-md text-xs font-bold uppercase tracking-wider whitespace-nowrap transition-all ${
                view.type === t.value ? "bg-white text-navy shadow-sm" : "text-gray-500 hover:text-navy"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>}
        <div aria-label="Booking status" className="flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <button
              key={s.value}
              aria-pressed={view.status === s.value}
              onClick={() => show({ ...view, status: s.value, page: 0 })}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider border transition-all ${
                view.status === s.value ? "bg-navy text-white border-navy" : "bg-white text-gray-500 border-gray-200 hover:text-navy"
              }`}
            >
              {s.label}
              <span className={`min-w-5 px-1.5 rounded-full text-[10px] ${view.status === s.value ? "bg-white/20" : "bg-gray-100"}`}>{counts[s.value]}</span>
            </button>
          ))}
          {/* Which tables are free and which are booked, at any date and time */}
          <Link href={`${base}/table-view`} className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider border border-ocean bg-ocean/10 text-navy hover:bg-ocean/25 transition-all">
            <Armchair size={14} aria-hidden /> View tables
          </Link>
        </div>
      </div>

      {loaded && !whatsappApi && (
        <div role="note" className="flex items-start gap-3 bg-amber-50 border border-amber-200 text-amber-900 p-3.5 rounded-xl text-sm">
          <MessageCircle size={18} className="shrink-0 mt-0.5" />
          <span>
            Confirmation messages can&rsquo;t be sent from Boat&rsquo;s WhatsApp number yet: an approved Wati template is needed. You can still confirm bookings and use &ldquo;Send WhatsApp&rdquo; once it is set up.
          </span>
        </div>
      )}

      {notice && (
        <div role="status" className="flex items-center gap-3 bg-green-50 border border-green-100 text-green-800 p-3.5 rounded-xl text-sm">
          <MessageCircle size={18} className="shrink-0" />
          <span className="flex-1">{notice}</span>
          <button onClick={() => setNotice(null)} aria-label="Close" className="p-1 hover:bg-green-100 rounded">
            <X size={16} />
          </button>
        </div>
      )}

      {!loaded ? (
        <SkeletonCards count={6} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-6" label="Loading bookings" />
      ) : bookings.length === 0 ? (
        <div className="p-10 text-center bg-white rounded-xl border border-gray-100">
          <CalendarDays size={40} className="mx-auto mb-3 text-gray-300" />
          <p className="font-playfair text-xl italic text-gray-400">
            {s.query ? `No ${view.status === "all" ? "" : `${statusLabel} `}bookings match “${s.query}”.` : `No ${view.status === "all" ? "" : `${statusLabel} `}bookings.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-6">
          {bookings.map((b) => (
            <article key={b.id} className={`bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden flex flex-col ${b.status === "cancelled" ? "opacity-60" : ""}`}>
              <div className="p-4 md:p-5 border-b border-gray-100 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider mb-2 ${b.type === "fish" ? "text-ocean" : "text-navy/70"}`}>
                    {b.type === "fish" ? <Fish size={13} /> : <CalendarDays size={13} />}
                    {b.type === "fish" ? "Fish Preparation" : b.table ? tableLabel(b.table) : "Table"}
                  </span>
                  {b.fresh_catch && <span className="ml-2 align-top"><FreshCatchTag /></span>}
                  <p className="font-playfair text-xl font-bold text-navy leading-tight">{formatDate(visitDate(b.date, b.time))}</p>
                  <p className="text-sm font-semibold text-navy/80 mt-0.5">
                    {formatTime(b.time)} · {b.guests} {b.guests === 1 ? "guest" : "guests"}
                  </p>
                </div>
                {(() => {
                  const st = statusOf(b);
                  return <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 whitespace-nowrap ${st.style}`}>{st.label}</span>;
                })()}
              </div>

              <div className="p-4 md:p-5 flex flex-col gap-2 text-sm flex-grow">
                <p className="flex items-center gap-2 text-navy font-semibold"><Users size={14} className="text-gray-400 shrink-0" /> {b.name}</p>
                <a href={`tel:${b.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-2 text-ocean font-medium hover:text-navy w-fit">
                  <Phone size={14} className="shrink-0" /> {b.phone}
                </a>
                {b.email && (
                  <a href={`mailto:${b.email}`} className="flex items-center gap-2 text-ocean font-medium hover:text-navy min-w-0">
                    <Mail size={14} className="shrink-0" /> <span className="truncate">{b.email}</span>
                  </a>
                )}
                {b.fresh_catch && <FreshCatchDetails fc={b.fresh_catch} />}
                {b.type === "fish" && (
                  <div className="mt-1 p-3 bg-ocean/10 rounded-lg text-navy">
                    <p className="flex items-center gap-2 font-semibold"><Fish size={14} className="shrink-0" /> {b.fish_type}{b.fish_weight ? ` · ${b.fish_weight} kg` : ""}</p>
                    <p className="text-xs text-navy/70 mt-1">Cook it: <b>{b.style}</b></p>
                  </div>
                )}
                {b.items && b.items.length > 0 && (
                  <div className="mt-1 rounded-lg border border-gray-100 overflow-hidden">
                    <p className="flex items-center gap-2 px-3 py-2 bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                      <UtensilsCrossed size={13} className="shrink-0" /> Pre-ordered dishes
                    </p>
                    <ul className="divide-y divide-gray-50">
                      {b.items.map((item, i) => (
                        <li key={i} className="flex items-center gap-2.5 px-3 py-2">
                          <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-navy/5">
                            {item.image ? (
                              // eslint-disable-next-line @next/next/no-img-element -- menu photos come from Cloudinary as they are
                              <img src={item.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                            ) : (
                              <UtensilsCrossed size={14} className="absolute inset-0 m-auto text-navy/25" aria-hidden />
                            )}
                          </span>
                          <span className="bg-navy text-white min-w-[22px] h-[22px] rounded flex items-center justify-center text-[11px] font-bold shrink-0">{item.quantity}</span>
                          <span className="flex-1 min-w-0"><span className="block text-navy/80">{item.name}</span><DishChoiceNote item={item} className="mt-1" /></span>
                          <span className="text-gray-500 whitespace-nowrap">AED {formatPrice(Math.round(item.price * item.quantity * 100) / 100)}</span>
                        </li>
                      ))}
                    </ul>
                    {b.fresh_catch?.table_charge ? (
                      <p className="flex justify-between px-3 py-2 border-t border-gray-50 text-gray-500">
                        <span>Table charge</span>
                        <span>AED {formatPrice(b.fresh_catch.table_charge)}</span>
                      </p>
                    ) : null}
                    <p className="flex justify-between px-3 py-2 bg-gray-50 font-bold text-navy">
                      <span>Total</span>
                      <span>AED {formatPrice(b.items_total ?? 0)}</span>
                    </p>
                  </div>
                )}
                {b.table_orders?.map((o) => (
                  <div key={o.id} className="mt-1 rounded-lg border border-gray-100 overflow-hidden">
                    <p className="flex items-center gap-2 px-3 py-2 bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                      <UtensilsCrossed size={13} className="shrink-0" /> Table order · {dubaiClock(o.timestamp)}
                      <span className="ml-auto text-navy">{o.kitchen?.status === "waiting" ? "In kitchen" : o.kitchen?.status === "cooking" ? "Cooking" : o.kitchen?.status === "done" ? "Ready" : "Not in kitchen"}</span>
                    </p>
                    <ul className="divide-y divide-gray-50">
                      {o.items.map((item, i) => (
                        <li key={i} className="flex items-center gap-2.5 px-3 py-2">
                          <span className="bg-navy text-white min-w-[22px] h-[22px] rounded flex items-center justify-center text-[11px] font-bold shrink-0">{item.quantity}</span>
                          <span className="flex-1 min-w-0"><span className="block text-navy/80">{item.name}</span><DishChoiceNote item={item} className="mt-1" /></span>
                        </li>
                      ))}
                    </ul>
                    <p className="flex justify-between px-3 py-2 bg-gray-50 font-bold text-navy">
                      <span>Total</span>
                      <span>AED {formatPrice(o.total)}</span>
                    </p>
                    {/* The same two messages as a pre-order, for this order */}
                    {b.status === "confirmed" && (o.kitchen?.status === "waiting" || o.kitchen?.status === "cooking") && (() => {
                      const waiting = o.kitchen.status === "waiting";
                      const sentAt = waiting ? o.kitchen.in_kitchen_notified_at : o.kitchen.customer_notified_at;
                      const tell = () => (waiting ? tellInKitchen(b, o) : tellCooking(b, o));
                      return sentAt ? (
                        <p className="flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-semibold text-[#128C7E]">
                          <Check size={14} /> {waiting ? "In-the-kitchen" : "Cooking"} message sent · {dubaiClock(sentAt)}
                          <button type="button" onClick={tell} disabled={telling === o.id} className="ml-1 underline hover:text-navy disabled:opacity-50">Send again</button>
                        </p>
                      ) : (
                        <div className="p-2">
                          <button type="button" onClick={tell} disabled={telling === o.id} className="w-full flex items-center justify-center gap-1.5 bg-[#25D366] text-white hover:bg-[#1ebe5b] py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60">
                            {telling === o.id ? <><Spinner size={14} /> Sending...</> : waiting ? <><CookingPot size={14} /> Send: in the kitchen</> : <><Send size={14} /> Send: cooking started</>}
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                ))}
                {b.status === "confirmed" && b.cooking_minutes ? (
                  <p className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-green-800 font-semibold">
                    <ChefHat size={15} className="shrink-0" /> Cooking time {cookingLabel(b.cooking_minutes)}
                  </p>
                ) : null}
                {b.status === "confirmed" && b.customer_note && (
                  <p className="rounded-lg bg-ocean/10 px-3 py-2 text-xs text-navy">
                    <b>Note sent to the customer:</b> {b.customer_note}
                  </p>
                )}
                {b.notes && (
                  <p className="flex items-start gap-2 text-gray-600 bg-gray-50 rounded-lg p-3 mt-1 whitespace-pre-line break-words">
                    <StickyNote size={14} className="text-gray-400 shrink-0 mt-0.5" /> {b.notes}
                  </p>
                )}
                {b.whatsapp_sent_at ? (
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#128C7E] mt-1">
                    <MessageCircle size={12} /> Confirmation sent on WhatsApp
                  </p>
                ) : b.whatsapp_error ? (
                  <p className="flex items-start gap-1.5 text-[11px] text-red-500 mt-1">
                    <MessageCircle size={12} className="shrink-0 mt-0.5" /> WhatsApp not sent: {b.whatsapp_error}
                  </p>
                ) : null}
                <p className="flex items-center gap-1.5 text-[11px] text-gray-400 mt-auto pt-2">
                  <Clock size={11} /> Received {dubaiDateTime(b.created_at)}
                </p>
              </div>

              <div className="p-3 md:p-4 border-t border-gray-100 flex flex-wrap items-center gap-2">
                {/* Fresh catch with fish: the weight taker confirms it after weighing (/weight-taker) */}
                {b.status === "new" && needsWeighing(b.fresh_catch) && <WaitingForWeighing />}
                {b.status !== "confirmed" && b.status !== "completed" && !needsWeighing(b.fresh_catch) && (
                  <button onClick={() => changeStatus(b, "confirmed")} disabled={busy.anyFor(b.id)} className="flex-1 flex items-center justify-center gap-1.5 bg-green-500 hover:bg-green-600 text-white py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-70 disabled:cursor-wait">
                    {busy.is(`${b.id}:confirmed`) ? <><Spinner /> Confirming...</> : <><Check size={15} /> Confirm</>}
                  </button>
                )}
                {b.status === "confirmed" && !b.whatsapp_sent_at && (
                  <button
                    onClick={() => resend(b)}
                    disabled={busy.anyFor(b.id)}
                    title="Send the confirmation from Boat's WhatsApp number"
                    className="flex-1 flex items-center justify-center gap-1.5 bg-[#25D366]/10 text-[#128C7E] hover:bg-[#25D366]/20 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-70 disabled:cursor-wait"
                  >
                    {busy.is(`${b.id}:resend`) ? <><Spinner /> Sending...</> : <><MessageCircle size={15} /> Send WhatsApp</>}
                  </button>
                )}
                {/* In the kitchen, no chef has started yet: tell the guest the pre-order moved on */}
                {b.status === "confirmed" && b.kitchen?.status === "waiting" && (
                  b.kitchen.in_kitchen_notified_at ? (
                    <span className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold text-[#128C7E]">
                      <Check size={14} /> In-the-kitchen message sent · {dubaiClock(b.kitchen.in_kitchen_notified_at)}
                      <button type="button" onClick={() => tellInKitchen(b)} disabled={telling === b.id} className="ml-1 underline hover:text-navy disabled:opacity-50">Send again</button>
                    </span>
                  ) : (
                    <button onClick={() => tellInKitchen(b)} disabled={telling === b.id} className="w-full flex items-center justify-center gap-1.5 bg-[#25D366] text-white hover:bg-[#1ebe5b] py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60">
                      {telling === b.id ? <><Spinner size={14} /> Sending...</> : <><CookingPot size={14} /> Send: in the kitchen</>}
                    </button>
                  )
                )}
                {/* Step 3: the pre-order is being cooked (a chef pressed Start) */}
                {b.status === "confirmed" && b.kitchen && (b.kitchen.status === "cooking" || b.kitchen.status === "done") && (
                  b.kitchen.customer_notified_at ? (
                    <span className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold text-[#128C7E]">
                      <Check size={14} /> Cooking message sent · {dubaiClock(b.kitchen.customer_notified_at)}
                      <button type="button" onClick={() => tellCooking(b)} disabled={telling === b.id} className="ml-1 underline hover:text-navy disabled:opacity-50">Send again</button>
                    </span>
                  ) : (
                    <button onClick={() => tellCooking(b)} disabled={telling === b.id} className="w-full flex items-center justify-center gap-1.5 bg-[#25D366] text-white hover:bg-[#1ebe5b] py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60">
                      {telling === b.id ? <><Spinner size={14} /> Sending...</> : <><Send size={14} /> Send: cooking started</>}
                    </button>
                  )
                )}
                {/* Step 4: the table is ready (with a pre-order, once the kitchen finished it) */}
                {b.status === "confirmed" && (!b.items?.length || b.kitchen?.status === "done") && (
                  b.ready_notified_at ? (
                    <span className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold text-[#128C7E]">
                      <Check size={14} /> Table-ready message sent · {dubaiClock(b.ready_notified_at)}
                      <button type="button" onClick={() => tellReady(b)} disabled={telling === b.id} className="ml-1 underline hover:text-navy disabled:opacity-50">Send again</button>
                    </span>
                  ) : (
                    <button onClick={() => tellReady(b)} disabled={telling === b.id} className="w-full flex items-center justify-center gap-1.5 bg-navy text-white hover:bg-ocean hover:text-navy py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60">
                      {telling === b.id ? <><Spinner size={14} /> Sending...</> : <><CalendarDays size={14} /> Send: table ready</>}
                    </button>
                  )
                )}
                {/* Step 5: the visit is over: thank the guests (after the table-ready message) */}
                {(b.status === "confirmed" || b.status === "completed") && b.ready_notified_at && (
                  b.complete_notified_at ? (
                    <span className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold text-[#128C7E]">
                      <Check size={14} /> Thank-you message sent · {dubaiClock(b.complete_notified_at)}
                      <button type="button" onClick={() => tellComplete(b)} disabled={telling === b.id} className="ml-1 underline hover:text-navy disabled:opacity-50">Send again</button>
                    </span>
                  ) : (
                    <button onClick={() => tellComplete(b)} disabled={telling === b.id} className="w-full flex items-center justify-center gap-1.5 bg-[#25D366] text-white hover:bg-[#1ebe5b] py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60">
                      {telling === b.id ? <><Spinner size={14} /> Sending...</> : <><Heart size={14} /> Send: visit complete</>}
                    </button>
                  )
                )}
                {/* The visit is over: finish it without a message, whether or not the table-ready message
                    went (WhatsApp may have refused it), so the table frees. Asks first */}
                {b.status === "confirmed" && (
                  <button
                    type="button"
                    onClick={() => markCompleted(b)}
                    disabled={busy.anyFor(b.id)}
                    title="End the visit without sending a message: the table becomes free for the next booking"
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold text-gray-500 underline hover:text-navy transition-colors disabled:opacity-50"
                  >
                    {busy.is(`${b.id}:completed`) ? <><Spinner size={12} /> Marking...</> : "Mark completed without a message"}
                  </button>
                )}
                {b.status !== "cancelled" && b.status !== "completed" && (
                  <button onClick={() => changeStatus(b, "cancelled")} disabled={busy.anyFor(b.id)} title="Cancel booking" aria-label={`Cancel booking for ${b.name}`} className="p-2.5 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-70 disabled:cursor-wait">
                    {busy.is(`${b.id}:cancelled`) ? <Spinner size={16} /> : <X size={16} />}
                  </button>
                )}
                {isAdmin && <button onClick={() => remove(b)} title="Delete booking" aria-label={`Delete booking for ${b.name}`} className="p-2.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                  <Trash2 size={16} />
                </button>}
              </div>
            </article>
          ))}
        </div>
      )}

      <Pagination
        page={view.page}
        pageSize={PAGE_SIZE}
        total={total}
        onPage={(p) => show({ ...view, page: p })}
        disabled={!loaded}
        noun={view.status === "all" ? "bookings" : `${statusLabel} bookings`}
        label="Bookings pages"
      />
    </div>
  );
}
