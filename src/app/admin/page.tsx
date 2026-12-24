"use client";

import { useState } from "react";
import Link from "next/link";
import { cancelOrder as cancelOrderAction, completeOrder as completeOrderAction, clearPendingOrders, deleteOrder as deleteOrderAction, moveToKitchen, notifyCookingStarted, type OrderFilter, type OrderSourceInfo } from "./actions";
import { FreshCatchDetails, FreshCatchTag } from "./FreshCatchTag";
import SearchBox from "./SearchBox";
import { useAbortableFetch, useDebouncedSearch } from "./use-admin-list";
import { tableLabel } from "@/lib/bookings";
import type { KitchenInfo, KitchenItem } from "@/lib/kitchen";
import { actionFailed, confirmDialog, confirmWithCookingTime, cancelWithReason } from "./client-helpers";
import { toast } from "./Toaster";
import Pagination from "./Pagination";
import BookingOrders from "./BookingOrders";
import LocationMap from "./LocationMap";
import { ChefHat, MapPin, Truck, Utensils, DollarSign, Clock, Check, AlertCircle, RefreshCw, User, Users, Phone, Mail, ChevronDown, Trash2, X, CalendarDays, Flame, Send, CookingPot, MessageSquare, StickyNote } from "lucide-react";
import DishChoiceNote from "@/components/DishChoiceNote";
import { motion, AnimatePresence } from "framer-motion";
import { cookingLabel, dubaiClock, dubaiDateTime } from "@/lib/deliveries";
import { SkeletonCards } from "./Skeleton";
import { useDeskArea } from "./desk-role";
import { useBusy } from "./use-busy";
import Spinner from "@/components/Spinner";


// Orders per page (2 rows of 4 on wide screens)
const ORDERS_PAGE_SIZE = 8;
// Dishes shown on a short card before "View more"
const COMPACT_ITEMS = 2;

// true = the live feed shows the website orders (All / Pending / Completed / Cancelled, with
// Complete, Cancel and Delete on each order) next to the table bookings; false = bookings only
const MENU_ORDERS_FEED = true;

// The tabs: orders by status, and the upcoming table bookings (with their pre-ordered food)
type Tab = OrderFilter | "bookings";
// short: the label on phones, where the tabs are a 2-column grid
const FILTERS: { value: Tab; label: string; short?: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "all", label: "All" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const LIST_TITLE: Record<Tab, string> = { all: "All Orders", pending: "Active Orders", completed: "Completed Orders", cancelled: "Cancelled Orders", delivery: "Delivery Orders", bookings: "Table Bookings" };
const EMPTY_TEXT: Record<OrderFilter, string> = {
  all: "No orders yet.",
  pending: "No active orders right now.",
  completed: "No completed orders yet.",
  cancelled: "No cancelled orders.",
  delivery: "No delivery orders yet.",
};

// How often the live feed checks for new orders
const ORDER_POLL_MS = 5000;

type OrdersData = {
  orders: Order[];
  total: number;
  counts: { all: number; pending: number; completed: number; cancelled: number; delivery: number };
  bookings: number;
  revenue: number;
  orderCount?: number; // orders only (the "All" count adds the booking requests)
};

interface Order {
  id: string;
  table: string;
  name?: string | null; // who ordered (orders from before this have none)
  phone?: string | null;
  items: KitchenItem[]; // with the dish photo, when the menu has one
  total: number;
  timestamp: string;
  kitchen?: KitchenInfo | null; // once moved to the kitchen: waiting, cooking (by whom), done
  status: 'pending' | 'completed' | 'cancelled';
  source?: 'booking' | 'delivery' | null; // a confirmed booking's pre-order, or a delivery
  booking_date?: string | null;
  booking_time?: string | null;
  location?: string | null; // delivery: the address
  location_map?: string | null; // delivery: a map pin from the customer's phone
  cooking_minutes?: number | null; // set when confirmed
  ready_at?: string | null; // delivery: when it is ready
  cook_at?: string | null; // booking pre-order: when to start cooking
  completed_at?: string | null;
  cancel_reason?: string | null;
  origin?: OrderSourceInfo | null; // the booking or delivery it came from
  request?: "new" | "confirmed"; // not an order: an upcoming table booking ("All" tab)
}

export default function AdminDashboard() {
  // The reception desk (/reception) uses this page too, without revenue, deleting or clearing
  const desk = useDeskArea();
  const isAdmin = desk.role === "admin";
  const base = desk.base; // /admin or /reception: its own Bookings page
  // Which orders and which page (0-based) are shown
  const [view, setView] = useState<{ filter: Tab; page: number }>({ filter: MENU_ORDERS_FEED ? "pending" : "bookings", page: 0 });
  // Refresh on the bookings feed: a new key reloads it
  const [bookingsKey, setBookingsKey] = useState(0);
  // Search on the server (name, phone, table, address, dish, order number), for the orders and the
  // Table Bookings tab: debounced, and an older request is aborted when a newer one starts
  // (src/app/admin/use-admin-list.ts). A new search starts on page 1.
  const s = useDebouncedSearch(() => setView((v) => ({ ...v, page: 0 })));
  const onBookings = view.filter === "bookings"; // that tab lists itself (BookingOrders): only the totals here
  const url = `/api/admin/orders?${new URLSearchParams({
    page: String(onBookings ? 0 : view.page),
    size: String(ORDERS_PAGE_SIZE),
    filter: onBookings ? "pending" : view.filter,
    q: onBookings ? "" : s.query,
  })}`;
  // Live feed: checks for new orders every few seconds (and right away when the tab is shown again)
  const f = useAbortableFetch<OrdersData>(url, {
    pollMs: ORDER_POLL_MS,
    // This page has emptied (e.g. orders completed): go to the last page that still has orders
    onData: ({ orders, total }) => {
      if (!onBookings && orders.length === 0 && total > 0 && view.page > 0) {
        setView((v) => ({ ...v, page: Math.ceil(total / ORDERS_PAGE_SIZE) - 1 }));
        return false;
      }
    },
  });
  const orders = f.data?.orders ?? [];
  const listTotal = f.data?.total ?? 0;
  const counts = { ...(f.data?.counts ?? { all: 0, pending: 0, completed: 0, cancelled: 0, delivery: 0 }), bookings: f.data?.bookings ?? 0 };
  const stats = { totalOrders: f.data?.orderCount ?? counts.all, revenue: f.data?.revenue ?? 0, pendingOrdersCount: counts.pending };
  // Loaded once; another tab shows its last rows only until its own arrive
  const loaded = !f.loading && !f.changing;
  const loadData = f.reload;

  const show = (filter: Tab, page: number) => setView({ filter, page });

  // Complete and Cancel: a spinner on the button while the server works
  const busy = useBusy();
  const completeOrder = async (order: Order) => {
    const ok = await confirmDialog({
      title: "Complete this order?",
      text: `${order.name ? `${order.name}'s order` : "This order"} moves to Completed and counts in the revenue. This can't be undone.`,
      confirmText: "Yes, complete",
      cancelText: "No, go back",
    });
    if (!ok) return;
    const res = await busy.run(`${order.id}:complete`, () => completeOrderAction(order.id));
    if (!res || actionFailed(res)) return;
    toast("Order marked as completed");
    loadData();
  };

  // Which cards are open ("View more")
  const [openMore, setOpenMore] = useState<Set<string>>(new Set());
  const toggleMore = (id: string) =>
    setOpenMore((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // "Move to kitchen": the kitchen screen shows it, waiting for a chef
  const [sending, setSending] = useState<string | null>(null);
  const sendToKitchen = async (order: Order) => {
    setSending(order.id);
    const res = await moveToKitchen(order.id);
    setSending(null);
    if (actionFailed(res)) return;
    toast(`${order.name ? `${order.name}'s order` : "The order"} is in the kitchen`);
    loadData();
  };

  // "Tell the customer": WhatsApp that the chef has started (only once the kitchen pressed Start)
  const tellCustomer = async (order: Order) => {
    // The time it will take (from the list) and a short note go in the message
    const picked = await confirmWithCookingTime({
      title: `Tell ${order.name || "the customer"} cooking has started?`,
      text: `${order.name || "The customer"} (${order.phone}) gets a WhatsApp message that the chef has started preparing their order, with the time below.`,
      confirmText: "Send WhatsApp",
      timeLabel: "Ready in",
      withNote: true,
      confirmColor: "#25D366",
    });
    if (!picked) return;
    setSending(order.id);
    const res = await notifyCookingStarted(order.id, picked.minutes, picked.note);
    setSending(null);
    if (actionFailed(res)) return;
    toast("Message sent on WhatsApp");
    loadData();
  };

  const deleteOrder = async (order: Order) => {
    const ok = await confirmDialog({
      title: "Delete this order?",
      text: `${order.name ? `${order.name}'s order` : "This order"} (AED ${order.total}) will be removed for good and no longer counted in revenue. This can't be undone.`,
      confirmText: "Yes, delete",
      danger: true,
    });
    if (!ok) return;
    if (actionFailed(await deleteOrderAction(order.id))) return;
    toast("Order deleted");
    loadData();
  };

  const cancelOrder = async (order: Order) => {
    // An optional reason: it goes in the WhatsApp message the customer gets (when they gave a number)
    const reason = await cancelWithReason({
      title: "Cancel this order?",
      text: `${order.name ? `${order.name}'s order` : "This order"} (AED ${order.total}) will leave the kitchen screen and won't count in revenue.${order.source === "delivery" ? " It is cancelled on the Delivery / Take Away page too." : order.source === "booking" ? " Their table booking is cancelled too, unless they have already ordered at the table." : ""}${order.phone ? " The customer gets a WhatsApp message." : ""}`,
      confirmText: "Yes, cancel order",
    });
    if (reason === null) return;
    const res = await busy.run(`${order.id}:cancel`, () => cancelOrderAction(order.id, reason));
    if (!res || actionFailed(res)) return;
    const wa = res.ok ? res.data : undefined;
    toast("Order cancelled");
    if (wa?.whatsapp === "sent") toast(`${order.name || "The customer"} was told on WhatsApp`);
    else if (wa?.whatsapp === "failed") toast(`Cancelled, but the WhatsApp message was not sent: ${wa.error}`, "error");
    loadData();
  };

  const clearAll = async () => {
    const ok = await confirmDialog({
      title: "Clear all pending orders?",
      text: "Pending table orders will be removed from the list. Orders of deliveries, take aways and bookings stay: cancel those one by one, so the customer is told.",
      confirmText: "Yes, clear all",
      danger: true,
    });
    if (ok) {
      const res = await clearPendingOrders();
      if (actionFailed(res)) return;
      const kept = res.ok ? res.data?.kept ?? 0 : 0;
      toast(kept ? `Pending table orders cleared. ${kept} delivery or booking ${kept === 1 ? "order" : "orders"} left: cancel them one by one` : "Pending orders cleared");
      show(view.filter, 0);
    }
  };


  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">Overview</h1>
        <p className="text-sm md:text-base text-gray-500">{isAdmin ? "Welcome to your restaurant dashboard." : "Table orders, bookings and deliveries for the reception desk."}</p>
      </div>

      <div className={`grid grid-cols-1 gap-4 md:gap-6 ${isAdmin ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {isAdmin && <div className="bg-white p-4 md:p-6 rounded-xl shadow-sm border border-gray-100 flex items-center gap-4">
          <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center">
            <DollarSign size={24} />
          </div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Revenue <span className="text-gray-400 font-normal">(completed orders)</span></p>
            <p className="text-2xl font-bold text-navy">AED {stats.revenue}</p>
          </div>
        </div>}

        <div className="bg-white p-4 md:p-6 rounded-xl shadow-sm border border-gray-100 flex items-center gap-4">
          <div className="w-12 h-12 bg-green-50 text-green-600 rounded-full flex items-center justify-center">
            <Utensils size={24} />
          </div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Total Orders</p>
            <p className="text-2xl font-bold text-navy">{stats.totalOrders}</p>
          </div>
        </div>

        <div className="bg-white p-4 md:p-6 rounded-xl shadow-sm border border-gray-100 flex items-center gap-4">
          <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-full flex items-center justify-center">
            <Clock size={24} />
          </div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Pending Orders</p>
            <p className="text-2xl font-bold text-navy">{stats.pendingOrdersCount}</p>
          </div>
        </div>
      </div>

      {/* Live Order Feed */}
      <div className="mt-6 md:mt-12 bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-8">
        <div className="flex flex-col items-start gap-4 md:flex-row md:justify-between md:items-center mb-6 md:mb-8 border-b border-gray-100 pb-4 md:pb-6">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse"></div>
              <h2 className="text-[10px] tracking-[4px] uppercase font-bold text-red-500 whitespace-nowrap">Live Feed</h2>
            </div>
            <h3 className="text-xl md:text-2xl font-playfair font-bold text-navy whitespace-nowrap">{LIST_TITLE[view.filter]}</h3>
          </div>

          <div className="grid grid-cols-2 md:flex items-center gap-2 sm:gap-3 md:gap-4 w-full md:w-auto">
            <button
              onClick={() => {
                loadData();
                if (view.filter === "bookings") setBookingsKey((k) => k + 1);
              }}
              className="min-w-0 flex items-center justify-center gap-2 whitespace-nowrap bg-gray-50 hover:bg-gray-100 text-gray-600 px-3 md:px-4 py-2.5 md:py-2 rounded-lg transition-all"
            >
              <RefreshCw size={16} className="shrink-0" />
              <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wide sm:tracking-wider">Refresh</span>
            </button>
            {MENU_ORDERS_FEED && isAdmin && <button
              onClick={clearAll}
              className="min-w-0 flex items-center justify-center gap-2 whitespace-nowrap bg-red-50 text-red-600 hover:bg-red-100 px-3 md:px-4 py-2.5 md:py-2 rounded-lg transition-all"
            >
              <AlertCircle size={16} className="shrink-0" />
              <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wide sm:tracking-wider truncate">Clear Pending</span>
            </button>}
          </div>
        </div>

        {/* Filter: which orders from the database are listed */}
        {MENU_ORDERS_FEED && <div role="tablist" aria-label="Show orders" className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1 p-1 mb-6 md:mb-8 bg-gray-100 rounded-xl sm:rounded-lg w-full sm:w-fit">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              role="tab"
              aria-selected={view.filter === f.value}
              onClick={() => show(f.value, 0)}
              // Phones: label left, count right, so the two columns line up
              className={`min-w-0 flex items-center justify-between sm:justify-center gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg sm:rounded-md text-[11px] sm:text-xs font-bold uppercase tracking-wide sm:tracking-wider whitespace-nowrap transition-all ${
                view.filter === f.value ? "bg-white text-navy shadow-sm" : "text-gray-500 hover:text-navy"
              }`}
            >
              {f.short ? (
                <>
                  <span className="truncate sm:hidden">{f.short}</span>
                  <span className="hidden sm:inline">{f.label}</span>
                </>
              ) : (
                <span className="truncate">{f.label}</span>
              )}
              <span className={`shrink-0 min-w-6 text-center px-1.5 py-0.5 rounded-full text-[10px] ${view.filter === f.value ? "bg-navy text-white" : "bg-gray-200 text-gray-600"}`}>
                {counts[f.value]}
              </span>
            </button>
          ))}
        </div>}

        {/* All: what the total is made of (each opens its own tab) */}
        {MENU_ORDERS_FEED && view.filter === "all" && (
          <div className="-mt-3 md:-mt-5 mb-6 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold uppercase tracking-wider text-gray-400 mr-1">In All</span>
            {[
              { tab: "pending" as Tab, label: "Pending", n: counts.pending, tone: "bg-orange-50 text-orange-700 border-orange-200", icon: <Clock size={12} aria-hidden /> },
              { tab: "completed" as Tab, label: "Completed", n: counts.completed, tone: "bg-green-50 text-green-700 border-green-200", icon: <Check size={12} aria-hidden /> },
              { tab: "cancelled" as Tab, label: "Cancelled", n: counts.cancelled, tone: "bg-red-50 text-red-700 border-red-200", icon: <X size={12} aria-hidden /> },
              { tab: "bookings" as Tab, label: "Booking requests", n: Math.max(0, counts.all - (f.data?.orderCount ?? counts.all)), tone: "bg-amber-50 text-amber-800 border-amber-200", icon: <CalendarDays size={12} aria-hidden /> },
            ].filter((c) => c.tab !== "bookings" || c.n > 0).map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => show(c.tab, 0)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold hover:shadow-sm transition-shadow ${c.tone}`}
              >
                {c.icon} {c.label} <b className="font-bold">{c.n}</b>
              </button>
            ))}
          </div>
        )}

        {/* Search: the orders, or the bookings on the Table Bookings tab */}
        <div className="mb-6">
          <SearchBox
            value={s.search}
            onChange={s.setSearch}
            onEnter={s.searchNow}
            onClear={s.clearSearch}
            busy={s.typing || (!onBookings && f.pending)}
            placeholder={onBookings ? "Search name, phone, table or dish" : "Search name, phone, table, dish or order no."}
            label={onBookings ? "Search table bookings" : "Search orders"}
          />
        </div>

        {view.filter === "bookings" ? (
          <BookingOrders key={bookingsKey} query={s.query} />
        ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6">
          <AnimatePresence mode="popLayout">
            {!loaded ? (
              <SkeletonCards key="loading" count={4} className="contents" label="Loading orders" />
            ) : orders.length === 0 ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="col-span-full h-40 flex flex-col items-center justify-center text-gray-400"
              >
                <Utensils size={40} className="mb-4 opacity-20" />
                <p className="font-playfair text-xl italic text-gray-400">{s.query ? `No orders match “${s.query}”.` : EMPTY_TEXT[view.filter]}</p>
              </motion.div>
            ) : (
              orders.map((order) => {
                const count = order.items.reduce((n, i) => n + i.quantity, 0);
                const o = order.origin;
                const delivery = order.source === "delivery";
                // Short card: the first dishes; "View more" shows the rest, the map, email and details
                const open = openMore.has(order.id);
                const items = open ? order.items : order.items.slice(0, COMPACT_ITEMS);
                const hiddenDishes = order.items.length - items.length;
                const more = order.items.length > COMPACT_ITEMS || !!o?.email || !!(delivery && order.location_map) || hasExtras(order);
                const k = order.kitchen && order.kitchen.status !== "cancelled" ? order.kitchen : null;
                const chip = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide";
                return (
                <motion.div
                  key={order.id}
                  layout
                  initial={{ opacity: 0, y: 20, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
                  className={`bg-white border rounded-xl shadow-sm overflow-hidden flex flex-col ${k?.status === "done" && order.status === "pending" ? "border-green-300 ring-1 ring-green-200" : "border-gray-100"}`}
                >
                  {/* Who and how much, then where / how, then when (Dubai time) */}
                  <div className="px-4 pt-4 pb-3 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 flex items-center gap-1.5 text-lg font-playfair font-bold text-navy leading-tight">
                        <User size={15} className="shrink-0 text-gray-400" aria-hidden />
                        <span className="min-w-0 break-words">{order.name || <span className="text-gray-400 font-normal italic text-base">No name given</span>}</span>
                      </p>
                      <p className="shrink-0 text-base font-bold text-navy whitespace-nowrap leading-tight">AED {order.total}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {order.source === "booking" && (
                        <span className={`${chip} bg-amber-100 text-amber-800`}>
                          <CalendarDays size={11} aria-hidden /> Booking {order.booking_date}{order.booking_time ? `, ${order.booking_time}` : ""}
                        </span>
                      )}
                      {delivery && order.table !== "Takeaway" && (
                        <span className={`${chip} bg-emerald-600 text-white`}>
                          <Truck size={11} aria-hidden /> Delivery
                        </span>
                      )}
                      {order.table && order.table !== "Takeaway" && !delivery && (
                        <span className={`${chip} bg-navy text-white`}>
                          <Utensils size={11} aria-hidden /> {tableLabel(order.table)}
                        </span>
                      )}
                      {order.table === "Takeaway" && <span className={`${chip} border border-gray-200 text-gray-600`}>Take away</span>}
                      {o?.fresh_catch && <FreshCatchTag />}
                      {o?.guests ? (
                        <span className={`${chip} border border-gray-200 text-gray-600`}>
                          <Users size={11} aria-hidden /> {o.guests} {o.guests === 1 ? "guest" : "guests"}
                        </span>
                      ) : null}
                      {order.cooking_minutes ? (
                        <span className={`${chip} bg-green-100 text-green-800`}>
                          <ChefHat size={11} aria-hidden /> {cookingLabel(order.cooking_minutes)}
                          {order.ready_at ? ` · ready ${dubaiClock(order.ready_at)}` : order.cook_at ? ` · start ${dubaiClock(order.cook_at)}` : ""}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} aria-hidden /> {dubaiDateTime(order.timestamp)}
                        <span className="text-gray-300">·</span> #{order.id.slice(0, 8)}
                      </span>
                      {order.phone ? (
                        <a href={`tel:${order.phone.replace(/[^0-9+]/g, "")}`} className="inline-flex items-center gap-1 font-semibold text-ocean hover:underline">
                          <Phone size={12} aria-hidden /> {order.phone}
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-gray-400"><Phone size={12} aria-hidden /> No number</span>
                      )}
                    </div>
                    {delivery && order.location && (
                      <p className="flex items-start gap-1.5 text-[12px] text-gray-600">
                        <MapPin size={13} className="shrink-0 mt-0.5 text-emerald-600" aria-hidden />
                        <span className="min-w-0 break-words">{order.location}</span>
                      </p>
                    )}
                    {open && o?.email && (
                      <a href={`mailto:${o.email}`} className="flex items-center gap-1.5 text-[12px] text-ocean hover:underline min-w-0">
                        <Mail size={13} className="shrink-0" aria-hidden /> <span className="min-w-0 break-all">{o.email}</span>
                      </a>
                    )}
                  </div>

                  {/* The dishes, with what the customer chose (spice level, ingredients left out) */}
                  <div className="px-4 pb-3">
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-400">
                      {count} {count === 1 ? "item" : "items"}
                    </p>
                    <ul className="rounded-lg border border-gray-100 bg-gray-50/70 divide-y divide-gray-100">
                      {items.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2.5 px-3 py-2">
                          <span className="mt-px bg-navy text-white min-w-[22px] h-[22px] px-1 rounded flex items-center justify-center text-[11px] font-bold shrink-0">{item.quantity}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-medium text-navy leading-snug break-words">{item.name}</span>
                            <DishChoiceNote item={item} className="mt-1" />
                          </span>
                        </li>
                      ))}
                    </ul>
                    {open && delivery && order.location_map && (
                      <div className="mt-2 flex flex-col gap-1.5">
                        <LocationMap url={order.location_map} label={`${order.name || "Customer"}'s location`} />
                        <a href={order.location_map} target="_blank" rel="noopener noreferrer" className="text-[11px] font-bold text-ocean hover:underline">Open map</a>
                      </div>
                    )}
                    {open && <OrderExtras order={order} />}
                    {more && (
                      <button
                        type="button"
                        onClick={() => toggleMore(order.id)}
                        aria-expanded={open}
                        className="mt-2 w-full flex items-center justify-center gap-1 rounded-lg border border-gray-200 py-1.5 text-[11px] font-bold uppercase tracking-wide text-ocean hover:border-ocean hover:text-navy transition-colors"
                      >
                        {open ? "View less" : hiddenDishes > 0 ? `View more · +${hiddenDishes} ${hiddenDishes === 1 ? "dish" : "dishes"}` : "View more"}
                        <ChevronDown size={13} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
                      </button>
                    )}
                  </div>

                  {/* Where it stands and what to do next */}
                  <div className="mt-auto border-t border-gray-100 bg-gray-50/60 p-3 flex flex-col gap-2">
                    {order.request ? (
                      // A table booking, not an order yet: confirming is done in Bookings
                      <Link
                        href={`${base}/bookings`}
                        className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-navy text-white hover:bg-ocean hover:text-navy py-2.5 text-[11px] font-bold uppercase tracking-wide transition-colors no-underline"
                      >
                        <CalendarDays size={15} aria-hidden /> {order.request === "new" ? "New booking · confirm in Bookings" : "Confirmed · open in Bookings"}
                      </Link>
                    ) : (
                      <>
                        <KitchenStatus order={order} />
                        {order.status === "pending" && k && order.phone && (
                          <TellCustomer order={order} busy={sending === order.id} onTell={() => tellCustomer(order)} />
                        )}
                        <OrderActions
                          order={order}
                          busy={sending === order.id || busy.anyFor(order.id)}
                          doing={sending === order.id ? "move" : busy.is(`${order.id}:complete`) ? "complete" : busy.is(`${order.id}:cancel`) ? "cancel" : null}
                          onMove={() => sendToKitchen(order)}
                          onComplete={() => completeOrder(order)}
                          onCancel={() => cancelOrder(order)}
                          onDelete={isAdmin ? () => deleteOrder(order) : undefined}
                        />
                      </>
                    )}
                  </div>
                </motion.div>
                );
              })
            )}
          </AnimatePresence>
        </div>

        <div className="mt-6 md:mt-8">
          <Pagination
            page={view.page}
            pageSize={ORDERS_PAGE_SIZE}
            total={listTotal}
            onPage={(p) => show(view.filter, p)}
            noun={view.filter === "all" ? "orders" : `${view.filter} orders`}
            label="Orders pages"
            alwaysNav
          />
        </div>
        </>
        )}
      </div>
    </div>
  );
}

// Whether OrderExtras has anything to show (the card's "View more" button)
function hasExtras(order: Order) {
  const o = order.origin;
  return !!(o?.notes || o?.customer_note || o?.fresh_catch || order.cancel_reason || o?.cancel_reason || order.completed_at || order.kitchen || o?.created_at);
}

// Everything else known about the order: the customer's notes, the note sent to them, the fresh
// catch, why it was cancelled, when it was completed and its kitchen history. Times in Dubai.
function OrderExtras({ order }: { order: Order }) {
  const o = order.origin;
  const k = order.kitchen;
  const reason = order.cancel_reason || o?.cancel_reason;
  const line = "flex items-start gap-1.5 text-[12px] leading-snug";
  const history = k
    ? [
        `Sent ${dubaiClock(k.sent_at)}`,
        k.started_at && `started ${dubaiClock(k.started_at)}${k.chef ? ` by ${k.chef}` : ""}`,
        k.completed_at && `done ${dubaiClock(k.completed_at)}`,
        k.customer_notified_at && `customer told ${dubaiClock(k.customer_notified_at)}`,
        k.ready_notified_at && `"ready" sent ${dubaiClock(k.ready_notified_at)}`,
      ].filter(Boolean).join(" · ")
    : null;
  if (!hasExtras(order)) return null;
  return (
    <div className="mt-3 flex flex-col gap-2">
      {o?.fresh_catch && <FreshCatchDetails fc={o.fresh_catch} />}
      {o?.notes && (
        <p className={`${line} rounded-lg border border-gray-100 bg-white px-3 py-2 text-navy/80`}>
          <StickyNote size={13} className="shrink-0 mt-0.5 text-gray-400" aria-hidden />
          <span className="min-w-0 break-words"><b className="font-semibold">Customer note:</b> {o.notes}</span>
        </p>
      )}
      {o?.customer_note && (
        <p className={`${line} rounded-lg border border-gray-100 bg-white px-3 py-2 text-navy/80`}>
          <MessageSquare size={13} className="shrink-0 mt-0.5 text-gray-400" aria-hidden />
          <span className="min-w-0 break-words"><b className="font-semibold">Note to customer:</b> {o.customer_note}</span>
        </p>
      )}
      {order.status === "cancelled" && (
        <p className={`${line} rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-red-700`}>
          <X size={13} className="shrink-0 mt-0.5" aria-hidden />
          <span className="min-w-0 break-words"><b className="font-semibold">Cancel reason:</b> {reason || "none given"}</span>
        </p>
      )}
      {order.status === "completed" && order.completed_at && (
        <p className={`${line} text-green-700`}>
          <Check size={13} className="shrink-0 mt-0.5" aria-hidden /> Completed {dubaiDateTime(order.completed_at)}
        </p>
      )}
      {o?.created_at && (
        <p className={`${line} text-gray-500`}>
          <CalendarDays size={13} className="shrink-0 mt-0.5" aria-hidden /> {order.source === "delivery" ? "Ordered" : "Booked"} {dubaiDateTime(o.created_at)}
        </p>
      )}
      {history && (
        <p className={`${line} text-gray-500`}>
          <ChefHat size={13} className="shrink-0 mt-0.5" aria-hidden />
          <span className="min-w-0 break-words">Kitchen: {history}{k?.status === "cancelled" ? " · cancelled" : ""}</span>
        </p>
      )}
    </div>
  );
}

// What the kitchen is doing with the order, in one line: waiting for a chef, cooking (by whom,
// since when), or ready. Times in Dubai.
function KitchenStatus({ order }: { order: Order }) {
  const k = order.kitchen && order.kitchen.status !== "cancelled" ? order.kitchen : null;
  if (order.status !== "pending") return null;
  if (!k)
    return (
      <p className="flex items-center gap-1.5 text-[11px] text-gray-500">
        <CookingPot size={13} aria-hidden /> Not in the kitchen yet
      </p>
    );
  const look =
    k.status === "waiting"
      ? { tone: "bg-amber-50 text-amber-800 border-amber-200", icon: <Clock size={13} aria-hidden />, text: "Waiting for a chef", time: `sent ${dubaiClock(k.sent_at)}` }
      : k.status === "cooking"
        ? { tone: "bg-orange-50 text-orange-800 border-orange-200", icon: <Flame size={13} aria-hidden />, text: `Cooking · ${k.chef ?? "chef"}`, time: k.started_at ? `since ${dubaiClock(k.started_at)}` : "" }
        : { tone: "bg-green-50 text-green-800 border-green-200", icon: <Check size={13} aria-hidden />, text: `Ready · ${k.chef ?? "kitchen"}`, time: k.completed_at ? `done ${dubaiClock(k.completed_at)}` : "" };
  const all = `Sent ${dubaiClock(k.sent_at)}${k.started_at ? ` · started ${dubaiClock(k.started_at)}` : ""}${k.completed_at ? ` · done ${dubaiClock(k.completed_at)}` : ""}`;
  return (
    <div className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[11px] ${look.tone}`} title={all}>
      <span className="flex min-w-0 items-center gap-1.5 font-bold uppercase tracking-wide">
        {look.icon} <span className="truncate">{look.text}</span>
      </span>
      {look.time && <span className="shrink-0 opacity-80">{look.time}</span>}
    </div>
  );
}

// "Tell customer": WhatsApp that the chef has started; shows once a chef has pressed Start
function TellCustomer({ order, busy, onTell }: { order: Order; busy: boolean; onTell: () => void }) {
  const k = order.kitchen!;
  const started = k.status === "cooking" || k.status === "done";
  if (k.customer_notified_at)
    return (
      <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-[11px] font-semibold text-[#128C7E]">
        <Check size={13} aria-hidden /> Customer told on WhatsApp · {dubaiClock(k.customer_notified_at)}
        <button type="button" onClick={onTell} disabled={busy} className="underline hover:text-navy disabled:opacity-50">Send again</button>
      </p>
    );
  if (!started) return null;
  return (
    <button
      onClick={onTell}
      disabled={busy}
      className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#25D366]/10 text-[#128C7E] hover:bg-[#25D366]/20 py-2 text-[11px] font-bold uppercase tracking-wide transition-colors disabled:opacity-60"
    >
      {busy ? <><Spinner size={13} /> Sending...</> : <><Send size={13} aria-hidden /> Tell customer: cooking started</>}
    </button>
  );
}

// The buttons. A pending order: "Move to kitchen" first; while the kitchen has it, only Cancel;
// "Complete Order" once a chef has pressed Complete on the kitchen screen.
function OrderActions({
  order,
  busy,
  doing,
  onMove,
  onComplete,
  onCancel,
  onDelete,
}: {
  order: Order;
  busy: boolean;
  doing: "move" | "complete" | "cancel" | null; // which button shows the spinner
  onMove: () => void;
  onComplete: () => void;
  onCancel: () => void;
  onDelete?: () => void; // none on the reception desk
}) {
  const btn = "flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-[11px] font-bold uppercase tracking-wide transition-colors disabled:opacity-60";
  const iconBtn = `${btn} shrink-0 px-3 border border-red-200 text-red-600 hover:bg-red-50`;
  const who = order.name ? `${order.name}'s` : "this";
  if (order.status !== "pending")
    return (
      <div className="flex gap-2">
        <div className={`${btn} flex-1 ${order.status === "completed" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
          {order.status === "completed" ? <Check size={15} aria-hidden /> : <X size={15} aria-hidden />}
          {order.status === "completed" ? "Completed" : "Cancelled"}
        </div>
        {onDelete && <button onClick={onDelete} aria-label={`Delete ${who} order`} title="Delete order" className={iconBtn}>
          <Trash2 size={14} aria-hidden />
        </button>}
      </div>
    );
  const k = order.kitchen && order.kitchen.status !== "cancelled" ? order.kitchen : null;
  const cancel = (
    <button onClick={onCancel} disabled={busy} aria-label={`Cancel ${who} order`} title="Cancel order" className={iconBtn}>
      {doing === "cancel" ? <Spinner size={14} /> : <X size={14} aria-hidden />} <span className="hidden min-[400px]:inline">{doing === "cancel" ? "Cancelling..." : "Cancel"}</span>
    </button>
  );
  if (!k)
    return (
      <div className="flex gap-2">
        <button onClick={onMove} disabled={busy} className={`${btn} flex-1 bg-ocean text-navy hover:bg-navy hover:text-white`}>
          {doing === "move" ? <><Spinner /> Moving...</> : <><CookingPot size={15} aria-hidden /> Move to kitchen</>}
        </button>
        {cancel}
      </div>
    );
  if (k.status === "done")
    return (
      <div className="flex gap-2">
        <button onClick={onComplete} disabled={busy} className={`${btn} flex-1 bg-green-500 text-white shadow-sm hover:bg-green-600`}>
          {doing === "complete" ? <><Spinner /> Completing...</> : <><Check size={15} aria-hidden /> Complete Order</>}
        </button>
        {cancel}
      </div>
    );
  return (
    <div className="flex items-center gap-2">
      <p className="flex-1 text-[11px] leading-snug text-gray-500">Complete Order shows when the chef finishes.</p>
      {cancel}
    </div>
  );
}
