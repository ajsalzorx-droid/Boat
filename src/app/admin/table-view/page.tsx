"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Clock, Users } from "lucide-react";
import TablePicker, { dayLabel } from "@/app/tables/TablePicker";
import { STATUS_STYLE } from "@/app/tables/table-status-style";
import { TABLE_AREAS, formatTime, tableLabel, type ShownTableStatus, type TableArea } from "@/lib/bookings";
import Spinner from "@/components/Spinner";
import { setBookingStatus } from "../actions";
import { actionFailed, confirmDialog } from "../client-helpers";
import { toast } from "../Toaster";
import { useBusy } from "../use-busy";
import { useDeskArea } from "../desk-role";
import { SkeletonCards } from "../Skeleton";
import { useAbortableFetch } from "../use-admin-list";

// Table Booking -> View tables (admin and reception): which tables are free and which are booked, at
// the date and time chosen, like Our Tables on the website. It opens at the time it is now and moves
// on with the clock; staff also see who booked a table, and under a free table its next bookings that
// day (a table booked for 4 PM is free at 1 PM, but must be known to be booked). Kept current: a new booking, or a visit
// marked completed, shows without reloading.
// A table whose guests are in stays Occupied, however long they sit, until the desk presses "Clear
// table" when they leave (it marks their booking completed): then it is free, here and on the website.
const POLL_MS = 8_000;
const KEY: ShownTableStatus[] = ["available", "booked", "reserved", "occupied", "unavailable"];

type Holder = { id: string; name: string; time: string; guests: number; tables: string; here: boolean };
type ViewTable = { id: string; area: TableArea; number: number; seats: number | null; shown: ShownTableStatus; bookings: Holder[]; later: Holder[] };
// time: the half hour in the picker; clock: the exact time the tables are shown for
type Data = { date: string; time: string; clock: string; now: number; slots: string[]; noTable: number; laterCount: number; tables: ViewTable[] };

export default function TableViewPage() {
  const { base } = useDeskArea();
  // null = right now
  const [chosen, setChosen] = useState<{ date: string; time: string } | null>(null);
  const f = useAbortableFetch<Data>(`/api/admin/table-view${chosen ? `?${new URLSearchParams(chosen)}` : ""}`, { pollMs: POLL_MS });
  const d = f.data;
  const free = d?.tables.filter((t) => t.shown === "available").length ?? 0;
  const busy = useBusy();
  const clearTable = async (b: Holder) => {
    const ok = await confirmDialog({
      title: "Have the guests left?",
      text: `${b.name} · ${tableLabel(b.tables)} · ${formatTime(b.time)}\n\nThe table is free for the next guest and the booking moves to Completed. This can't be undone. No message is sent.`,
      confirmText: "Yes, clear table",
      cancelText: "No, go back",
    });
    if (!ok) return;
    const res = await busy.run(b.id, () => setBookingStatus(b.id, "completed"));
    if (!res || actionFailed(res)) return;
    toast(`${tableLabel(b.tables)} cleared`);
    f.reload();
  };
  // The choice shows at once, before its tables have come
  const date = chosen?.date ?? d?.date ?? "";
  const time = chosen?.time ?? d?.time ?? "";

  return (
    <div className="space-y-6 text-navy">
      <div>
        <Link href={`${base}/bookings`} className="mb-3 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-navy">
          <ArrowLeft size={14} aria-hidden /> Table Booking
        </Link>
        <h1 className="text-2xl md:text-3xl font-playfair font-bold leading-tight">Our Tables</h1>
        <p className="mt-1 text-sm md:text-base text-gray-500" aria-live="polite">
          {!d || f.changing ? "Checking which tables are free…" : `${free} of ${d.tables.length} tables are free · ${dayLabel(d.date, d.now)}, ${formatTime(d.clock)}${chosen ? "" : " (now)"}${d.laterCount ? ` · ${d.laterCount} ${d.laterCount === 1 ? "booking" : "bookings"} later that day` : ""}`}
        </p>
      </div>

      {!d ? (
        <SkeletonCards />
      ) : (
        <>
          <div className="flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex-1">
              <TablePicker
                date={date}
                time={time}
                slots={d.slots}
                onDate={(v) => setChosen(v ? { date: v, time } : null)}
                onTime={(v) => setChosen({ date, time: v })}
                now={d.now}
              />
            </div>
            {chosen && (
              <button onClick={() => setChosen(null)} className="flex items-center justify-center gap-1.5 rounded-lg bg-navy px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-ocean hover:text-navy">
                <Clock size={14} aria-hidden /> Now
              </button>
            )}
          </div>

          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-600" aria-label="Table status">
            {KEY.filter((s) => s === "available" || s === "booked" || d.tables.some((t) => t.shown === s)).map((s) => (
              <li key={s} className="flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${STATUS_STYLE[s].dot}`} aria-hidden /> {STATUS_STYLE[s].label}
              </li>
            ))}
          </ul>

          {d.noTable > 0 && (
            <p role="note" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
              {d.noTable === 1 ? "1 booking around this time has" : `${d.noTable} bookings around this time have`} no table chosen yet: keep a free table for {d.noTable === 1 ? "it" : "them"}.
            </p>
          )}

          <div className={f.changing ? "opacity-50 transition-opacity" : "transition-opacity"} aria-busy={f.changing}>
            {d.tables.length === 0 && <p className="rounded-xl border border-gray-100 bg-white p-10 text-center text-gray-500">No tables yet.</p>}
            {TABLE_AREAS.filter((a) => d.tables.some((t) => t.area === a.area)).map((a) => {
              const inArea = d.tables.filter((t) => t.area === a.area);
              return (
                <section key={a.area} aria-labelledby={`view-${a.area}`} className="mb-8">
                  <h2 id={`view-${a.area}`} className="mb-3 flex items-baseline gap-3 font-playfair text-xl font-bold">
                    {a.label}
                    <span className="font-jost text-[13px] font-normal text-gray-500">
                      {inArea.filter((t) => t.shown === "available").length} free of {inArea.length}
                    </span>
                  </h2>
                  <ul className="grid grid-cols-2 gap-2.5 min-[480px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                    {inArea.map((t) => (
                      <li key={t.id} className={`flex min-w-0 flex-col items-center rounded-xl border px-2 py-3 text-center ${STATUS_STYLE[t.shown].card}`}>
                        <span className="text-[10px] font-bold uppercase tracking-[1.5px] text-navy/45">Table</span>
                        <span className="font-playfair text-2xl font-bold leading-tight">{t.number}</span>
                        <span className="mt-1 flex items-center gap-1 text-[11px] text-navy/60">
                          <Users size={11} aria-hidden /> {t.seats ? `${t.seats} seats` : "Any size"}
                        </span>
                        <span className="mt-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-[1px]">
                          <span className={`h-2 w-2 rounded-full ${STATUS_STYLE[t.shown].dot}`} aria-hidden /> {STATUS_STYLE[t.shown].label}
                        </span>
                        {t.bookings.map((b) => (
                          <span key={b.id} title={`${b.name}, ${b.guests} guests`} className="mt-1.5 w-full text-[11px] leading-snug text-navy/75">
                            <span className="block font-semibold">{formatTime(b.time)}</span>
                            <span className="block truncate">{b.name}</span>
                            {b.here && (
                              <button
                                onClick={() => clearTable(b)}
                                disabled={busy.anyFor(b.id)}
                                aria-label={`Clear ${tableLabel(b.tables)}: ${b.name} has left`}
                                className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg bg-navy px-1.5 py-2 text-[10px] font-bold uppercase tracking-wide text-white transition-colors hover:bg-ocean hover:text-navy disabled:cursor-wait disabled:opacity-70"
                              >
                                {busy.anyFor(b.id) ? <><Spinner size={12} /> Clearing...</> : <><Check size={12} aria-hidden /> Clear table</>}
                              </button>
                            )}
                          </span>
                        ))}
                        {t.later.length > 0 && (
                          <span className="mt-1.5 w-full rounded-lg bg-amber-50 px-1.5 py-1 text-[11px] leading-snug text-amber-900">
                            <span className="block text-[9px] font-bold uppercase tracking-[1px]">Booked later</span>
                            {t.later.slice(0, 3).map((b) => (
                              <span key={b.id} title={`${b.name}, ${b.guests} guests`} className="block truncate">
                                <b>{formatTime(b.time)}</b> {b.name}
                              </span>
                            ))}
                            {t.later.length > 3 && <span className="block">+{t.later.length - 3} more</span>}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
