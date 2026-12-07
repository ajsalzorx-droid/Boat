"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronDown, Phone, User, Users, Utensils } from "lucide-react";
import DishChoiceNote from "@/components/DishChoiceNote";
import type { BookingRow } from "./actions";
import { FreshCatchDetails, FreshCatchTag } from "./FreshCatchTag";
import { useAbortableFetch } from "./use-admin-list";
import Pagination from "./Pagination";
import { formatDate, formatTime, tableLabel, visitDate } from "@/lib/bookings";
import { formatPrice } from "@/lib/offers";
import { SkeletonCards } from "./Skeleton";
import { useDeskArea } from "./desk-role";

// The dashboard's "Table Bookings" tab: upcoming table bookings (new or confirmed), soonest first,
// with who booked, the table, the visit time and the food they pre-ordered. Confirming or
// cancelling is done in Admin -> Bookings (it also sends the WhatsApp confirmation).

const PAGE_SIZE = 8;
const POLL_MS = 15000;

const STATUS_STYLE: Record<string, string> = {
  new: "bg-orange-50 text-orange-700",
  confirmed: "bg-green-50 text-green-700",
};

// query: the dashboard's search box (already debounced there). Searched on the server; a newer
// search or page aborts the request still running (src/app/admin/use-admin-list.ts).
export default function BookingOrders({ query = "" }: { query?: string }) {
  const { base } = useDeskArea(); // /admin or /reception: its own Table Booking page
  // The page is for one search: a new search starts on page 1
  const [paged, setPaged] = useState({ query, page: 0 });
  const page = paged.query === query ? paged.page : 0;
  const url = `/api/admin/upcoming-bookings?${new URLSearchParams({ page: String(page), size: String(PAGE_SIZE), q: query })}`;
  const f = useAbortableFetch<{ bookings: BookingRow[]; total: number }>(url, { pollMs: POLL_MS });
  const rows = f.data?.bookings ?? [];
  const total = f.data?.total ?? 0;

  const goTo = (p: number) => setPaged({ query, page: p });

  // Which cards are open ("View more")
  const [openMore, setOpenMore] = useState<Set<string>>(new Set());
  const toggleMore = (id: string) =>
    setOpenMore((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (f.loading) return <SkeletonCards count={4} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6" label="Loading bookings" />;
  if (rows.length === 0)
    return (
      <div className="h-40 flex flex-col items-center justify-center text-gray-400">
        <CalendarDays size={40} className="mb-4 opacity-20" />
        <p className="font-playfair text-xl italic text-gray-400">{query ? `No upcoming bookings match “${query}”.` : "No upcoming table bookings."}</p>
      </div>
    );

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6">
        {rows.map((b) => {
          const items = b.items ?? [];
          const count = items.reduce((n, i) => n + i.quantity, 0);
          return (
            <article key={b.id} className="bg-gray-50 border border-gray-100 rounded-xl overflow-hidden flex flex-col">
              <div className="p-4 md:p-5 border-b border-gray-100 bg-white flex flex-wrap justify-between items-start gap-x-3 gap-y-2">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="flex items-start gap-1.5 text-lg sm:text-xl font-playfair font-bold text-navy leading-tight break-words">
                    <User size={16} className="shrink-0 mt-1 text-gray-400" aria-hidden />
                    <span className="min-w-0">{b.name}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {b.fresh_catch && <FreshCatchTag />}
                    {b.table && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-navy text-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
                        <Utensils size={11} aria-hidden /> {tableLabel(b.table)}
                      </span>
                    )}
                    <a href={`tel:${b.phone.replace(/[^0-9+]/g, "")}`} className="inline-flex items-center gap-1 rounded-full border border-ocean/40 text-ocean hover:bg-ocean/10 px-2.5 py-1 text-xs font-semibold">
                      <Phone size={12} aria-hidden /> {b.phone}
                    </a>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${STATUS_STYLE[b.status] ?? "bg-gray-100 text-gray-600"}`}>{b.status}</span>
                  {b.items_total ? <div className="text-sm font-bold text-navy mt-1.5 whitespace-nowrap">AED {formatPrice(b.items_total)}</div> : null}
                </div>
              </div>

              <div className="px-4 md:px-5 pt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-navy/80">
                <span className="flex items-center gap-1.5 font-semibold text-navy">
                  <CalendarDays size={14} className="text-gray-400" aria-hidden /> {formatDate(visitDate(b.date, b.time))} · {formatTime(b.time)}
                </span>
                <span className="flex items-center gap-1.5">
                  <Users size={14} className="text-gray-400" aria-hidden /> {b.guests} {b.guests === 1 ? "guest" : "guests"}
                </span>
              </div>

              <div className="p-4 md:p-5 flex-grow flex flex-col gap-3">
                {count === 0 ? (
                  <p className="text-xs text-gray-400 italic">No food pre-ordered.</p>
                ) : (
                  <>
                    {/* "View more": the pre-ordered dishes with their photos */}
                    <button
                      type="button"
                      onClick={() => toggleMore(b.id)}
                      aria-expanded={openMore.has(b.id)}
                      aria-controls={`bmore-${b.id}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-navy/10 bg-white px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider text-navy hover:border-navy/40 transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <Utensils size={14} aria-hidden /> Pre-order · {count} {count === 1 ? "dish" : "dishes"}
                      </span>
                      <span className="flex items-center gap-1">
                        {openMore.has(b.id) ? "View less" : "View more"}
                        <ChevronDown size={15} className={`transition-transform ${openMore.has(b.id) ? "rotate-180" : ""}`} aria-hidden />
                      </span>
                    </button>
                    {openMore.has(b.id) && (
                      <ul id={`bmore-${b.id}`} className="flex flex-col gap-2.5">
                        {items.map((item, idx) => (
                          <li key={idx} className="flex items-center gap-3">
                            <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-navy/5">
                              {item.image ? (
                                // eslint-disable-next-line @next/next/no-img-element -- menu photos come from Cloudinary as they are
                                <img src={item.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                              ) : (
                                <Utensils size={16} className="absolute inset-0 m-auto text-navy/25" aria-hidden />
                              )}
                            </span>
                            <span className="bg-navy text-white min-w-[24px] h-6 px-1 rounded flex items-center justify-center text-xs font-bold shrink-0">{item.quantity}</span>
                            <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-navy/80 break-words">{item.name}</span><DishChoiceNote item={item} className="mt-1" /></span>
                            <span className="text-xs text-gray-500 whitespace-nowrap">AED {formatPrice(Math.round(item.price * item.quantity * 100) / 100)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
                {b.fresh_catch && <FreshCatchDetails fc={b.fresh_catch} />}
                {b.notes && <p className="text-xs text-navy/70 bg-white border border-gray-100 rounded-lg px-3 py-2 break-words">Note: {b.notes}</p>}
              </div>

              <div className="p-4 bg-white border-t border-gray-100">
                <Link
                  href={`${base}/bookings`}
                  className="w-full bg-navy hover:bg-ocean hover:text-navy text-white py-3 rounded-lg flex items-center justify-center gap-2 transition-all font-bold text-xs uppercase tracking-wider no-underline"
                >
                  <CalendarDays size={16} aria-hidden />
                  {b.status === "new" ? "Confirm in Bookings" : "Open in Bookings"}
                </Link>
              </div>
            </article>
          );
        })}
      </div>
      <div className="mt-6 md:mt-8">
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPage={goTo} noun="bookings" label="Booking pages" />
      </div>
    </>
  );
}
