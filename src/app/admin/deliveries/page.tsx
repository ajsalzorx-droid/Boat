"use client";

import { FreshCatchDetails, FreshCatchTag, WaitingForWeighing } from "../FreshCatchTag";
import { needsWeighing } from "@/lib/fresh-catch";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { deleteDelivery, deliveryToKitchen, notifyDeliveryComplete, notifyDeliveryCooking, notifyDeliveryInKitchen, notifyDeliveryOnTheWay, resendDeliveryConfirmation, setDeliveryStatus, type DeliveryRow, type DeliveryStatusFilter } from "../actions";
import { actionFailed, confirmDialog, confirmWithCookingTime, cancelWithReason, saved } from "../client-helpers";
import LocationMap, { pinOf } from "../LocationMap";
import { RESTAURANT_PIN } from "@/lib/address-lookup";
import { toast } from "../Toaster";
import Pagination from "../Pagination";
import SearchBox from "../SearchBox";
import OpenConfirmedFromLink from "../OpenConfirmedFromLink";
import { useAbortableFetch, useDebouncedSearch } from "../use-admin-list";
import { Check, ChefHat, ChevronDown, Clock, CookingPot, Flame, Heart, MapPin, MessageCircle, Phone, RefreshCw, Send, ShoppingBag, Trash2, Truck, Users, UtensilsCrossed, X } from "lucide-react";
import DishChoiceNote from "@/components/DishChoiceNote";
import { formatPrice } from "@/lib/offers";
import { cookingLabel, dubaiClock, dubaiDateTime, isTakeaway, type DeliveryStatus } from "@/lib/deliveries";
import { SkeletonCards } from "../Skeleton";
import { useDeskArea } from "../desk-role";
import { useBusy } from "../use-busy";
import Spinner from "@/components/Spinner";

// Admin -> Delivery: delivery orders from the website (a dish's "Add to order" -> Delivery).
// Admin -> Take Away (/admin/take-away, /reception/take-away) is this same page for the take aways:
// the cart's (/cart -> Take Away) and the fresh catch ones (with the weight taker's status).
// Confirm asks for the cooking time, sends the food to the kitchen screen (src/lib/kitchen.ts) and the customer a WhatsApp
// confirmation from Boat's number (with the cooking time and when it is ready).

// Deliveries per page (3 rows of 3 on wide screens)
const PAGE_SIZE = 9;
// New deliveries show up without reloading
const POLL_MS = 8_000; // the fallback when the live stream is not coming through

const STATUSES: { value: DeliveryStatusFilter; label: string }[] = [
  { value: "new", label: "New" },
  { value: "all", label: "All" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" }, // the "delivered" message was sent
  { value: "cancelled", label: "Cancelled" },
];

const STATUS_STYLE: Record<DeliveryStatus, string> = {
  new: "bg-orange-100 text-orange-700",
  confirmed: "bg-green-100 text-green-700",
  cancelled: "bg-gray-200 text-gray-600",
};

type View = { status: DeliveryStatusFilter; page: number };

// The badge on the card: new / cancelled, or once confirmed what the kitchen is doing
function statusOf(d: DeliveryRow) {
  if (d.status !== "confirmed") return { label: d.status === "new" ? "New" : "Cancelled", style: STATUS_STYLE[d.status] };
  if (d.complete_notified_at) return { label: "Completed", style: "bg-emerald-600 text-white" };
  const k = d.kitchen && d.kitchen.status !== "cancelled" ? d.kitchen.status : null;
  if (k === "waiting") return { label: "In kitchen", style: "bg-amber-100 text-amber-800" };
  if (k === "cooking") return { label: "Cooking", style: "bg-orange-100 text-orange-800" };
  if (k === "done") return { label: "Ready", style: "bg-emerald-600 text-white" };
  return { label: "Confirmed", style: STATUS_STYLE.confirmed };
}

const when = (d: string) => dubaiDateTime(d); // Dubai time, like every time here

type Data = { deliveries: DeliveryRow[]; total: number; counts: Record<DeliveryStatusFilter, number>; whatsappApi: boolean };

export default function AdminDeliveriesPage() {
  // The reception desk (/reception/deliveries) uses this page too, without Delete
  const isAdmin = useDeskArea().role === "admin";
  // On /admin/take-away and /reception/take-away: the fresh catch take aways instead of the deliveries
  const takeaway = usePathname().endsWith("/take-away");
  const kind = takeaway ? "takeaway" : "delivery";
  const plural = takeaway ? "take away orders" : "deliveries";
  const [view, setView] = useState<View>({ status: "new", page: 0 });
  // Search on the server (name, phone, address, dish): debounced, and an older request is
  // aborted when a newer one starts (src/app/admin/use-admin-list.ts). A new search starts on page 1.
  const s = useDebouncedSearch(() => setView((v) => ({ ...v, page: 0 })));
  const url = `/api/admin/deliveries?${new URLSearchParams({ page: String(view.page), size: String(PAGE_SIZE), status: view.status, q: s.query, kind })}`;
  const f = useAbortableFetch<Data>(url, {
    pollMs: POLL_MS, // new deliveries show up without reloading
    // This page has emptied (e.g. deliveries confirmed): go to the last page that still has some
    onData: ({ deliveries, total }) => {
      if (deliveries.length === 0 && total > 0 && view.page > 0) {
        setView((v) => ({ ...v, page: Math.ceil(total / PAGE_SIZE) - 1 }));
        return false;
      }
    },
  });
  const rows = f.data?.deliveries ?? [];
  const total = f.data?.total ?? 0;
  const counts = f.data?.counts ?? { all: 0, new: 0, confirmed: 0, completed: 0, cancelled: 0 };
  // true = the WhatsApp API is set up: Confirm sends the message from the restaurant's number
  const whatsappApi = f.data?.whatsappApi ?? false;
  const loaded = !f.loading;
  const load = f.reload;
  const [notice, setNotice] = useState<string | null>(null);

  const show = (next: View) => setView(next);
  const openConfirmed = () => {
    s.clearSearch();
    show({ status: "confirmed", page: 0 });
  };
  // Confirm, Cancel and Send to kitchen: a spinner on the button while the server works
  const busy = useBusy();

  const confirm = async (d: DeliveryRow) => {
    // No cooking time here: the time goes with "Send: cooking started", once a chef has started
    const picked = await confirmWithCookingTime({
      title: `Confirm ${d.name}'s ${isTakeaway(d) ? "take away" : "delivery"}?`,
      text: `It goes to the kitchen screen, and ${d.name} gets the confirmation on WhatsApp.`,
      confirmText: "Confirm order",
      withTime: false,
      withNote: true,
    });
    if (!picked) return;
    const res = await busy.run(`${d.id}:confirm`, () => setDeliveryStatus(d.id, "confirmed", undefined, picked.note));
    if (!res || actionFailed(res)) return;
    const wa = res.ok ? res.data : undefined;
    toast(`${isTakeaway(d) ? "Take away" : "Delivery"} for ${d.name} confirmed`);
    if (wa?.whatsapp === "sent") setNotice(`Confirmed. WhatsApp message sent to ${d.name} (${d.phone}) from Boat's number.`);
    if (wa?.whatsapp === "failed") toast(`${isTakeaway(d) ? "Take away" : "Delivery"} confirmed, but the WhatsApp message was not sent: ${wa.error}`, "error");
    load();
  };

  const cancel = async (d: DeliveryRow) => {
    // An optional reason: it goes in the cancellation message the customer gets on WhatsApp
    const reason = await cancelWithReason({ title: `Cancel this ${isTakeaway(d) ? "take away" : "delivery"}?`, text: `The ${isTakeaway(d) ? "take away" : "delivery"} for ${d.name} will be cancelled, and ${d.name} gets a WhatsApp message.` });
    if (reason === null) return;
    const res = await busy.run(`${d.id}:cancel`, () => setDeliveryStatus(d.id, "cancelled", undefined, reason));
    if (!res || actionFailed(res)) return;
    const wa = res.ok ? res.data : undefined;
    toast(`${isTakeaway(d) ? "Take away" : "Delivery"} for ${d.name} cancelled`);
    if (wa?.whatsapp === "sent") toast(`${d.name} was told on WhatsApp`);
    else if (wa?.whatsapp === "failed") toast(`Cancelled, but the WhatsApp message was not sent: ${wa.error}`, "error");
    load();
  };

  // "Send WhatsApp" on a confirmed order whose confirmation did not go: tries again from Boat's number
  const resend = async (d: DeliveryRow) => {
    const res = await busy.run(`${d.id}:resend`, () => resendDeliveryConfirmation(d.id));
    if (!res || actionFailed(res)) return;
    const wa = res.ok ? res.data : undefined;
    if (wa?.whatsapp === "sent") setNotice(`WhatsApp message sent to ${d.name} (${d.phone}) from Boat's number.`);
    else toast(`WhatsApp message not sent: ${wa?.error ?? "please try again"}`, "error");
    load();
  };

  // "Send: cooking started" (after a chef pressed Start): the time it will take and a short note,
  // both in the customer's WhatsApp message
  const [telling, setTelling] = useState<string | null>(null);

  // "Send: in the kitchen" (the order has reached the kitchen, before a chef presses Start): the
  // guest hears that it moved on, with a short note. This is the step right after the weight taker
  // confirms a weighed fresh catch.
  const tellInKitchen = async (d: DeliveryRow) => {
    const picked = await confirmWithCookingTime({
      title: `Tell ${d.name} the order is in the kitchen?`,
      text: `${d.name} (${d.phone}) gets a WhatsApp message that the order is confirmed and has gone to our kitchen, and that we will tell them when the cooking starts.`,
      confirmText: "Send WhatsApp",
      withNote: true,
      withTime: false,
      confirmColor: "#25D366",
    });
    if (!picked) return;
    setTelling(d.id);
    const res = await notifyDeliveryInKitchen(d.id, picked.note);
    setTelling(null);
    if (actionFailed(res)) return;
    toast(`WhatsApp sent to ${d.name}: the order is in the kitchen`);
    load();
  };
  const tellCooking = async (d: DeliveryRow) => {
    const picked = await confirmWithCookingTime({
      title: `Tell ${d.name} cooking has started?`,
      text: `${d.name} (${d.phone}) gets a WhatsApp message that our chef has started preparing the order, with the time below.`,
      confirmText: "Send WhatsApp",
      timeLabel: "Ready in",
      withNote: true,
      confirmColor: "#25D366",
    });
    if (!picked) return;
    setTelling(d.id);
    const res = await notifyDeliveryCooking(d.id, picked.minutes, picked.note);
    setTelling(null);
    if (actionFailed(res)) return;
    toast(`WhatsApp sent to ${d.name}: ready in ${cookingLabel(picked.minutes)}`);
    load();
  };

  // "Send: on its way" (the kitchen has finished it): the route from the restaurant on Google's map,
  // with the drive's time in today's traffic, then when it arrives and a short note go in the message
  const tellOnTheWay = async (d: DeliveryRow) => {
    const pin = pinOf(d.location_map);
    const from = `${RESTAURANT_PIN.lat},${RESTAURANT_PIN.lng}`;
    const to = pin ? `${pin.lat},${pin.lng}` : d.location;
    const picked = await confirmWithCookingTime({
      title: `Tell ${d.name} it's on its way?`,
      text: `The drive from the restaurant${pin ? " to their pin" : ` to "${d.location}"`}: check its time in today's traffic, then choose when it arrives.`,
      confirmText: "Send WhatsApp",
      timeLabel: "Arrives in",
      withNote: true,
      confirmColor: "#25D366",
      defaultMinutes: 30,
      route: {
        embedUrl: `https://www.google.com/maps?saddr=${encodeURIComponent(from)}&daddr=${encodeURIComponent(to)}&output=embed`,
        directionsUrl: `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}&travelmode=driving`,
      },
    });
    if (!picked) return;
    setTelling(d.id);
    const res = await notifyDeliveryOnTheWay(d.id, picked.minutes, picked.note);
    setTelling(null);
    if (actionFailed(res)) return;
    toast(`WhatsApp sent to ${d.name}: arriving in about ${cookingLabel(picked.minutes)}`);
    load();
  };

  // "Send: ready to collect": the same step for a take away. The customer comes for it, so
  // no route and no arrival time, only a short note
  const tellReadyToCollect = async (d: DeliveryRow) => {
    const picked = await confirmWithCookingTime({
      title: `Tell ${d.name} it's ready to collect?`,
      text: `${d.name} (${d.phone}) gets a WhatsApp message that the order is ready to collect at the restaurant.`,
      confirmText: "Send WhatsApp",
      withTime: false,
      withNote: true,
      confirmColor: "#25D366",
    });
    if (!picked) return;
    setTelling(d.id);
    const res = await notifyDeliveryOnTheWay(d.id, 0, picked.note);
    setTelling(null);
    if (actionFailed(res)) return;
    toast(`WhatsApp sent to ${d.name}: ready to collect`);
    load();
  };

  // The last step, once it has arrived (or was collected): a thank-you with the Google review link and a short note
  const tellDelivered = async (d: DeliveryRow) => {
    const picked = await confirmWithCookingTime({
      title: `Thank ${d.name} for their order?`,
      text: `${d.name} (${d.phone}) gets a WhatsApp message ${isTakeaway(d) ? "thanking them for collecting the order" : "that the order has been delivered, thanking them"}, with the link to leave a Google review.`,
      confirmText: "Send WhatsApp",
      withTime: false,
      withNote: true,
      confirmColor: "#25D366",
    });
    if (!picked) return;
    setTelling(d.id);
    const res = await notifyDeliveryComplete(d.id, picked.note);
    setTelling(null);
    if (actionFailed(res)) return;
    toast(`WhatsApp sent to ${d.name}: ${isTakeaway(d) ? "collected" : "delivered"}`);
    load();
  };

  // Which cards show their dishes ("Show dishes")
  const [openDishes, setOpenDishes] = useState<Set<string>>(new Set());
  const toggleDishes = (id: string) =>
    setOpenDishes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // A confirmed delivery not on the kitchen screen (confirmed before it took confirmed food itself)
  const toKitchen = async (d: DeliveryRow) => {
    const res = await busy.run(`${d.id}:kitchen`, () => deliveryToKitchen(d.id));
    if (!res || actionFailed(res)) return;
    toast(`${d.name}'s delivery is in the kitchen`);
    load();
  };

  const remove = async (d: DeliveryRow) => {
    const ok = await confirmDialog({ title: "Delete this delivery?", text: `The delivery for ${d.name} will be deleted. This cannot be undone.`, confirmText: "Yes, delete", danger: true });
    if (!ok) return;
    // Gone at once; back if refused
    f.mutate((data) => ({ ...data, deliveries: data.deliveries.filter((x) => x.id !== d.id), total: Math.max(0, data.total - 1) }));
    if (actionFailed(await saved(deleteDelivery(d.id)))) return load();
    toast("Delivery deleted");
    load();
  };

  const statusLabel = STATUSES.find((s) => s.value === view.status)!.label.toLowerCase();

  return (
    <div className="space-y-6">
      <OpenConfirmedFromLink onOpen={openConfirmed} />
      <div className="flex flex-col items-start md:flex-row md:justify-between md:items-center gap-3">
        <div className="min-w-0 w-full md:w-auto">
          <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">{takeaway ? "Take Away" : "Delivery"}</h1>
          <p className="text-sm md:text-base text-gray-500">
            {takeaway
              ? "Take away orders from the website, collected at the restaurant. A Fresh Catch take away is weighed by the weight taker first; confirm an order to send it to the kitchen."
              : "Delivery orders from the website. Confirm one to set its cooking time and send it to the kitchen."}
          </p>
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
        placeholder="Search name, phone, address or dish"
        label={`Search ${plural}`}
      />

      <div aria-label={takeaway ? "Take away status" : "Delivery status"} className="flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <button
            key={s.value}
            aria-pressed={view.status === s.value}
            onClick={() => show({ status: s.value, page: 0 })}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider border transition-all ${
              view.status === s.value ? "bg-navy text-white border-navy" : "bg-white text-gray-500 border-gray-200 hover:text-navy"
            }`}
          >
            {s.label}
            <span className={`min-w-5 px-1.5 rounded-full text-[10px] ${view.status === s.value ? "bg-white/20" : "bg-gray-100"}`}>{counts[s.value]}</span>
          </button>
        ))}
      </div>

      {loaded && !whatsappApi && (
        <div role="note" className="flex items-start gap-3 bg-amber-50 border border-amber-200 text-amber-900 p-3.5 rounded-xl text-sm">
          <MessageCircle size={18} className="shrink-0 mt-0.5" />
          <span>
            Delivery messages can&rsquo;t be sent from Boat&rsquo;s WhatsApp number: the WhatsApp API (Wati) is not set up on this server. You can still confirm deliveries and use &ldquo;Send WhatsApp&rdquo; once it is.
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
        <SkeletonCards count={6} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-6" label={`Loading ${plural}`} />
      ) : rows.length === 0 ? (
        <div className="p-10 text-center bg-white rounded-xl border border-gray-100">
          <Truck size={40} className="mx-auto mb-3 text-gray-300" />
          <p className="font-playfair text-xl italic text-gray-400">
            {s.query ? `No ${view.status === "all" ? "" : `${statusLabel} `}${plural} match “${s.query}”.` : `No ${view.status === "all" ? "" : `${statusLabel} `}${plural}.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-6">
          {rows.map((d) => (
            <article key={d.id} className={`bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden flex flex-col ${d.status === "cancelled" ? "opacity-60" : ""}`}>
              {/* At a glance: total, who, status. "View more" opens the address, map, dishes and messages */}
              <div className="px-4 pt-4 pb-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider mb-1 text-emerald-700">
                    <Truck size={13} /> {isTakeaway(d) ? "Take Away" : "Delivery"}
                  </span>
                  {d.fresh_catch && <span className="ml-2 align-top"><FreshCatchTag /></span>}
                  <p className="font-playfair text-xl font-bold text-navy leading-tight">AED {formatPrice(d.items_total)}</p>
                  <p className="text-xs font-semibold text-navy/60 mt-0.5">
                    {d.items.reduce((n, i) => n + i.quantity, 0)} {d.items.reduce((n, i) => n + i.quantity, 0) === 1 ? "dish" : "dishes"} · {when(d.created_at)}
                  </p>
                </div>
                {(() => {
                  const st = statusOf(d);
                  return <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 whitespace-nowrap ${st.style}`}>{st.label}</span>;
                })()}
              </div>

              <div className="px-4 pb-4 flex flex-col gap-2.5 text-sm flex-grow">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="flex items-center gap-1.5 text-navy font-semibold min-w-0"><Users size={14} className="text-gray-400 shrink-0" /> {d.name}</span>
                  <a href={`tel:${d.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-1.5 text-ocean font-medium hover:text-navy">
                    <Phone size={13} className="shrink-0" /> {d.phone}
                  </a>
                </div>
                {d.fresh_catch && <FreshCatchDetails fc={d.fresh_catch} />}

                {/* Status in one line: the cooking time, and what the kitchen is doing */}
                {d.status === "confirmed" && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {d.cooking_minutes ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-1 text-[11px] font-semibold text-green-800">
                        <ChefHat size={12} aria-hidden /> {cookingLabel(d.cooking_minutes)}
                        {d.ready_at && <span className="font-normal">· ready {dubaiClock(d.ready_at)}</span>}
                      </span>
                    ) : null}
                    <KitchenState d={d} sending={busy.is(`${d.id}:kitchen`)} onSend={() => toKitchen(d)} />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => toggleDishes(d.id)}
                  aria-expanded={openDishes.has(d.id)}
                  aria-controls={`more-${d.id}`}
                  className="flex items-center justify-center gap-1 rounded-lg border border-navy/10 bg-gray-50 py-2 text-[11px] font-bold uppercase tracking-wider text-navy hover:border-navy/40 transition-colors"
                >
                  {openDishes.has(d.id) ? "View less" : "View more"}
                  <ChevronDown size={14} className={`transition-transform ${openDishes.has(d.id) ? "rotate-180" : ""}`} aria-hidden />
                </button>

                {openDishes.has(d.id) && (
                  <div id={`more-${d.id}`} className="flex flex-col gap-2.5">
                    <p className="flex items-start gap-2 text-gray-700 break-words">
                      <MapPin size={14} className="shrink-0 mt-0.5 text-emerald-600" />
                      <span className="min-w-0">
                        {d.location}
                        {d.location_map && (
                          <a href={d.location_map} target="_blank" rel="noopener noreferrer" className="ml-2 whitespace-nowrap text-xs font-bold text-ocean hover:underline">
                            Open map
                          </a>
                        )}
                      </span>
                    </p>
                    <LocationMap url={d.location_map} label={`${d.name}'s location`} />

                    {/* The dishes, with their photos */}
                    <div className="rounded-lg border border-gray-100 overflow-hidden">
                      <p className="flex items-center gap-2 px-3 py-2 bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                        <UtensilsCrossed size={13} className="shrink-0" /> Dishes
                      </p>
                      <ul className="divide-y divide-gray-50">
                        {d.items.map((item, i) => (
                          <li key={i} className="flex items-center gap-2.5 px-3 py-2">
                            <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-navy/5">
                              {item.image ? (
                                // eslint-disable-next-line @next/next/no-img-element -- menu photos come from Cloudinary as they are
                                <img src={item.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                              ) : (
                                <UtensilsCrossed size={15} className="absolute inset-0 m-auto text-navy/25" aria-hidden />
                              )}
                            </span>
                            <span className="bg-navy text-white min-w-[22px] h-[22px] rounded flex items-center justify-center text-[11px] font-bold shrink-0">{item.quantity}</span>
                            <span className="flex-1 min-w-0"><span className="block text-navy/80">{item.name}</span><DishChoiceNote item={item} className="mt-1" /></span>
                            <span className="text-gray-500 whitespace-nowrap">AED {formatPrice(Math.round(item.price * item.quantity * 100) / 100)}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="flex justify-between px-3 py-2 bg-gray-50 font-bold text-navy">
                        <span>Total</span>
                        <span>AED {formatPrice(d.items_total)}</span>
                      </p>
                    </div>

                    {d.kitchen && d.kitchen.status !== "cancelled" && (
                      <p className="text-[11px] text-gray-500">
                        Kitchen: sent {dubaiClock(d.kitchen.sent_at)}
                        {d.kitchen.started_at ? ` · started ${dubaiClock(d.kitchen.started_at)}` : ""}
                        {d.kitchen.completed_at ? ` · done ${dubaiClock(d.kitchen.completed_at)}` : ""}
                      </p>
                    )}
                    {d.customer_note && (
                      <p className="rounded-lg bg-ocean/10 px-3 py-2 text-xs text-navy">
                        <b>Note sent to the customer:</b> {d.customer_note}
                      </p>
                    )}
                    {d.whatsapp_sent_at ? (
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#128C7E]">
                        <MessageCircle size={12} /> Confirmation sent on WhatsApp
                      </p>
                    ) : null}
                    <p className="flex items-center gap-1.5 text-[11px] text-gray-400">
                      <Clock size={11} /> Received {when(d.created_at)}
                      {d.received_sent_at && <span className="text-[#128C7E]">· order-received WhatsApp sent</span>}
                    </p>
                  </div>
                )}

                {/* A failed confirmation message stays in sight */}
                {!d.whatsapp_sent_at && d.whatsapp_error ? (
                  <p className="flex items-start gap-1.5 text-[11px] text-red-500">
                    <MessageCircle size={12} className="shrink-0 mt-0.5" /> WhatsApp not sent: {d.whatsapp_error}
                  </p>
                ) : null}
              </div>

              <div className="p-3 md:p-4 border-t border-gray-100 flex flex-wrap items-center gap-2">
                {/* Fresh catch with fish: the weight taker confirms it after weighing (/weight-taker) */}
                {d.status === "new" && needsWeighing(d.fresh_catch) && <WaitingForWeighing />}
                {d.status !== "confirmed" && !needsWeighing(d.fresh_catch) && (
                  <button onClick={() => confirm(d)} disabled={busy.anyFor(d.id)} className="flex-1 flex items-center justify-center gap-1.5 bg-green-500 hover:bg-green-600 text-white py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-70 disabled:cursor-wait">
                    {busy.is(`${d.id}:confirm`) ? <><Spinner /> Confirming...</> : <><Check size={15} /> Confirm</>}
                  </button>
                )}
                {/* The confirmation did not go: try again */}
                {d.status === "confirmed" && !d.whatsapp_sent_at && !d.complete_notified_at && (
                  <button
                    onClick={() => resend(d)}
                    disabled={busy.anyFor(d.id)}
                    title="Send the confirmation from Boat's WhatsApp number"
                    className="w-full flex items-center justify-center gap-1.5 bg-[#25D366]/10 text-[#128C7E] hover:bg-[#25D366]/20 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-70 disabled:cursor-wait"
                  >
                    {busy.is(`${d.id}:resend`) ? <><Spinner /> Sending...</> : <><MessageCircle size={15} /> Send WhatsApp</>}
                  </button>
                )}
                {/* In the kitchen, no chef has started yet: tell the customer it moved on */}
                {d.status === "confirmed" && d.kitchen?.status === "waiting" && (
                  d.kitchen.in_kitchen_notified_at ? (
                    <span className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-semibold text-[#128C7E]">
                      <Check size={14} /> Sent · {dubaiClock(d.kitchen.in_kitchen_notified_at)}
                      <button type="button" onClick={() => tellInKitchen(d)} disabled={telling === d.id} className="ml-1 underline hover:text-navy disabled:opacity-50">
                        {telling === d.id ? "Sending..." : "Send again"}
                      </button>
                    </span>
                  ) : (
                    <button
                      onClick={() => tellInKitchen(d)}
                      disabled={telling === d.id}
                      title="Send the customer a WhatsApp message that the order has gone to the kitchen"
                      className="flex-1 min-w-0 flex items-center justify-center gap-1.5 whitespace-nowrap bg-[#25D366] text-white hover:bg-[#1ebe5b] px-3 py-2.5 rounded-lg text-[11px] sm:text-xs font-bold uppercase tracking-wide transition-colors disabled:opacity-60"
                    >
                      {telling === d.id ? <Spinner size={14} /> : <CookingPot size={14} className="shrink-0" />} <span className="truncate">{telling === d.id ? "Sending..." : "Send: in the kitchen"}</span>
                    </button>
                  )
                )}
                {/* Once a chef pressed Start: tell the customer, with the time it takes and a short note */}
                {d.status === "confirmed" && d.kitchen && (d.kitchen.status === "cooking" || d.kitchen.status === "done") && (
                  d.kitchen.customer_notified_at ? (
                    <span className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-semibold text-[#128C7E]">
                      <Check size={14} /> Sent · {dubaiClock(d.kitchen.customer_notified_at)}
                      <button type="button" onClick={() => tellCooking(d)} disabled={telling === d.id} className="ml-1 underline hover:text-navy disabled:opacity-50">
                        {telling === d.id ? "Sending..." : "Send again"}
                      </button>
                    </span>
                  ) : (
                    <button
                      onClick={() => tellCooking(d)}
                      disabled={telling === d.id}
                      title="Send the customer a WhatsApp message that the chef has started"
                      className="flex-1 min-w-0 flex items-center justify-center gap-1.5 whitespace-nowrap bg-[#25D366] text-white hover:bg-[#1ebe5b] px-3 py-2.5 rounded-lg text-[11px] sm:text-xs font-bold uppercase tracking-wide transition-colors disabled:opacity-60"
                    >
                      {telling === d.id ? <Spinner size={14} /> : <Send size={14} className="shrink-0" />} <span className="truncate">{telling === d.id ? "Sending..." : "Send: cooking started"}</span>
                    </button>
                  )
                )}
                {/* Ready (the kitchen finished it): tell the customer it's on its way, with when it arrives */}
                {d.status === "confirmed" && d.kitchen?.status === "done" && (
                  d.kitchen.ready_notified_at ? (
                    <span className="w-full flex items-center justify-center gap-1.5 py-2 text-[11px] font-semibold text-[#128C7E]">
                      {isTakeaway(d) ? <ShoppingBag size={14} /> : <Truck size={14} />} {isTakeaway(d) ? "Ready-to-collect sent" : "On-its-way sent"} · {dubaiClock(d.kitchen.ready_notified_at)}
                      <button type="button" onClick={() => (isTakeaway(d) ? tellReadyToCollect(d) : tellOnTheWay(d))} disabled={telling === d.id} className="ml-1 underline hover:text-navy disabled:opacity-50">
                        {telling === d.id ? "Sending..." : "Send again"}
                      </button>
                    </span>
                  ) : (
                    <button
                      onClick={() => (isTakeaway(d) ? tellReadyToCollect(d) : tellOnTheWay(d))}
                      disabled={telling === d.id}
                      title={isTakeaway(d) ? "Tell the customer the order is ready to collect at the restaurant" : "Tell the customer the order is ready and on its way, with when it arrives"}
                      className="w-full flex items-center justify-center gap-1.5 bg-navy text-white hover:bg-ocean hover:text-navy py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60"
                    >
                      {telling === d.id ? <><Spinner size={14} /> Sending...</> : isTakeaway(d) ? <><ShoppingBag size={14} /> Send: ready to collect</> : <><Truck size={14} /> Send: on its way</>}
                    </button>
                  )
                )}
                {/* Delivered (after the on-its-way message): thank the customer */}
                {d.status === "confirmed" && d.kitchen?.ready_notified_at && (
                  d.complete_notified_at ? (
                    <span className="w-full flex items-center justify-center gap-1.5 py-2 text-[11px] font-semibold text-[#128C7E]">
                      <Check size={14} /> Thank-you message sent · {dubaiClock(d.complete_notified_at)}
                      <button type="button" onClick={() => tellDelivered(d)} disabled={telling === d.id} className="ml-1 underline hover:text-navy disabled:opacity-50">
                        {telling === d.id ? "Sending..." : "Send again"}
                      </button>
                    </span>
                  ) : (
                    <button
                      onClick={() => tellDelivered(d)}
                      disabled={telling === d.id}
                      title={isTakeaway(d) ? "The customer has collected it: thank them" : "Tell the customer the order was delivered, and thank them"}
                      className="w-full flex items-center justify-center gap-1.5 bg-[#25D366] text-white hover:bg-[#1ebe5b] py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60"
                    >
                      {telling === d.id ? <><Spinner size={14} /> Sending...</> : <><Heart size={14} /> {isTakeaway(d) ? "Send: collected" : "Send: delivered"}</>}
                    </button>
                  )
                )}
                {d.status !== "cancelled" && !d.complete_notified_at && (
                  <button onClick={() => cancel(d)} disabled={busy.anyFor(d.id)} title="Cancel delivery" aria-label={`Cancel delivery for ${d.name}`} className="p-2.5 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-70 disabled:cursor-wait">
                    {busy.is(`${d.id}:cancel`) ? <Spinner size={16} /> : <X size={16} />}
                  </button>
                )}
                {isAdmin && <button onClick={() => remove(d)} title="Delete delivery" aria-label={`Delete delivery for ${d.name}`} className="p-2.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors">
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
        noun={view.status === "all" ? "deliveries" : `${statusLabel} deliveries`}
        label="Delivery pages"
      />
    </div>
  );
}

// On the kitchen screen: waiting for a chef, cooking (by whom), done. A confirmed delivery that
// isn't there yet gets "Send to kitchen".
function KitchenState({ d, sending, onSend }: { d: DeliveryRow; sending: boolean; onSend: () => void }) {
  const k = d.kitchen && d.kitchen.status !== "cancelled" ? d.kitchen : null;
  if (!k)
    return (
      <button
        type="button"
        onClick={onSend}
        disabled={sending}
        className="inline-flex items-center gap-1 rounded-full bg-ocean px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-navy hover:bg-navy hover:text-white transition-colors disabled:opacity-70 disabled:cursor-wait"
      >
        {sending ? <><Spinner size={12} /> Sending...</> : <><CookingPot size={12} aria-hidden /> Send to kitchen</>}
      </button>
    );
  const tone = k.status === "waiting" ? "bg-amber-50 text-amber-800" : k.status === "cooking" ? "bg-orange-50 text-orange-800" : "bg-green-50 text-green-800";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone}`}>
      {k.status === "waiting" ? <Clock size={12} aria-hidden /> : k.status === "cooking" ? <Flame size={12} aria-hidden /> : <Check size={12} aria-hidden />}
      {k.status === "waiting" ? "Waiting for a chef" : k.status === "cooking" ? `Cooking · ${k.chef ?? "chef"}` : `Done · ${k.chef ?? "kitchen"}`}
    </span>
  );
}
