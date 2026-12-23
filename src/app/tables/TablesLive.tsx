"use client";

import { useEffect, useMemo, useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { Users } from "lucide-react";
import { TABLE_AREAS, dubaiNow, formatTime, shownTableStatus, timeSlots, type ShownTableStatus, type Table } from "@/lib/bookings";
import { useLiveTables } from "@/lib/use-live-tables";
import { takenTables } from "@/app/book/actions";
import TablePicker, { dayLabel, dubaiDates } from "./TablePicker";

// Our Tables, live: starts with the tables the page was built with, then checks every few seconds
// (src/lib/use-live-tables.ts), so a status changed in Admin -> Tables shows here within seconds.
//
// A table is booked for a date and a TIME, never for a whole day: a booking at 4 PM holds its table
// around 4 PM only (TABLE_HOLD_MIN), so the same table can be booked again at 5 PM. The page is
// therefore always read at one moment — the date and time at the top — and the tables booked then
// come from the server (takenTables). Change the time and the same table may be free.

// Shown over a table while its booking form is opening (the tap, then the page loads)
function OpeningOverlay() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-white/80 backdrop-blur-[1px]">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-navy/20 border-t-navy" aria-hidden />
      <span className="text-[10px] font-bold uppercase tracking-[1.5px] text-navy/70">Opening…</span>
    </span>
  );
}

// What a table is at the chosen moment: free, booked by someone then, or taken out of use by the
// restaurant itself (a status set by hand in Admin -> Tables, which holds at every time)
type Shown = ShownTableStatus;

const STATUS_STYLE: Record<Shown, { card: string; dot: string; label: string }> = {
  available: { card: "border-green-200 bg-white", dot: "bg-green-500", label: "Free" },
  booked: { card: "border-amber-200 bg-amber-50/60", dot: "bg-amber-500", label: "Booked" },
  reserved: { card: "border-amber-200 bg-amber-50/60", dot: "bg-amber-500", label: "Reserved" },
  occupied: { card: "border-red-200 bg-red-50/60", dot: "bg-red-500", label: "Occupied" },
  unavailable: { card: "border-gray-200 bg-gray-100/70", dot: "bg-gray-400", label: "Not available" },
};
// The three a visitor can meet at a chosen time, for the colour key
const KEY: Shown[] = ["available", "booked", "unavailable"];

export default function TablesLive({ initial, hours }: { initial: Table[]; hours: { opens: string; closes: string } }) {
  const tables = useLiveTables(initial);
  // Dubai's today depends on the visitor's clock: worked out after the page loads, so the server
  // and the browser never disagree on the first paint
  const [now, setNow] = useState<number | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [taken, setTaken] = useState<string[]>([]);
  // The date and time the tables in `taken` were read for: while it is behind the chosen one, the
  // page is still checking. Kept as one value so the two can never disagree.
  const [readFor, setReadFor] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => {
      const at = Date.now();
      const today = dubaiNow(at).date;
      setNow(at);
      setDate(today);
      setTime(timeSlots(hours.opens, hours.closes, today, at)[0] ?? "");
    }, 0);
    return () => clearTimeout(t);
  }, [hours.opens, hours.closes]);

  const dates = useMemo(() => (now === null ? [] : dubaiDates(now)), [now]);
  const slots = useMemo(() => (now === null || !date ? [] : timeSlots(hours.opens, hours.closes, date, now)), [now, date, hours.opens, hours.closes]);

  // The chosen time is gone from the list (the day changed, or it has passed): the first one left
  const at = slots.includes(time) ? time : slots[0] ?? "";

  // Which tables are booked at this exact date and time
  const want = date && at ? `${date} ${at}` : "";
  useEffect(() => {
    if (!want) return;
    let stopped = false;
    const [d, t] = want.split(" ");
    takenTables(d, t).then((ids) => {
      if (stopped) return;
      setTaken(ids);
      setReadFor(want);
    });
    return () => {
      stopped = true;
    };
  }, [want]);
  const loading = now !== null && want !== readFor;

  // A table the restaurant has taken out of use stays out at every time; otherwise it is booked at
  // this moment, or free
  const shownStatus = (t: Table): Shown => shownTableStatus(t.status, t.id, taken);
  const free = tables.filter((t) => shownStatus(t) === "available").length;
  // "today at 7:30 PM", "on Fri 25 Dec at 7:30 PM"
  const day = now !== null && date ? dayLabel(date, now) : "";
  const when = now !== null && date && at ? `${day === "Today" || day === "Tomorrow" ? day.toLowerCase() : `on ${day}`} at ${formatTime(at)}` : "right now";

  return (
    <main className="min-h-dvh bg-[#F7F3EA] px-8 md:px-20 pt-[124px] pb-16 md:pt-[175px] text-navy">
      <div>
        <div className="mb-6">
          <span className="mb-3 block text-[9px] font-bold uppercase tracking-[4px] text-ocean">Waterfront Market, Deira</span>
          <h1 className="font-playfair text-4xl md:text-5xl font-bold">Our Tables</h1>
          <p className="mt-2 text-[15px] text-navy/60">
            {loading && now !== null ? "Checking which tables are free…" : `${free} of ${tables.length} tables are free ${when}. Tap a free table to book it.`}
          </p>
        </div>

        {/* Pick the date and time: the tables below are shown as they are at that moment */}
        {now !== null && (
          <div className="mb-6 max-w-xl">
            <TablePicker date={date} time={at} dates={dates} slots={slots} onDate={setDate} onTime={setTime} now={now} />
          </div>
        )}

        {/* What the colours mean */}
        <ul className="mb-8 flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-navy/70" aria-label="Table status">
          {KEY.map((s) => (
            <li key={s} className="flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-full ${STATUS_STYLE[s].dot}`} aria-hidden /> {STATUS_STYLE[s].label}
            </li>
          ))}
        </ul>

        {tables.length === 0 ? (
          <p className="rounded-2xl bg-white p-10 text-center text-navy/50">Our tables will be listed here soon.</p>
        ) : (
          TABLE_AREAS.filter((a) => tables.some((t) => t.area === a.area)).map((a) => {
            const inArea = tables.filter((t) => t.area === a.area);
            return (
              <section key={a.area} aria-labelledby={`area-${a.area}`} className="mb-10">
                <h2 id={`area-${a.area}`} className="mb-4 flex items-baseline gap-3 font-playfair text-2xl font-bold">
                  {a.label}
                  <span className="font-jost text-[13px] font-normal text-navy/50">
                    {inArea.filter((t) => shownStatus(t) === "available").length} free of {inArea.length}
                  </span>
                </h2>
                <ul className="grid grid-cols-3 gap-2.5 min-[480px]:grid-cols-4 sm:grid-cols-6 lg:grid-cols-8">
                  {inArea.map((t) => {
                    const shown = shownStatus(t);
                    const style = STATUS_STYLE[shown];
                    const free = shown === "available";
                    const inner = (
                      <>
                        <span className="text-[10px] font-bold uppercase tracking-[1.5px] text-navy/45">Table</span>
                        <span className="font-playfair text-2xl font-bold leading-tight">{t.number}</span>
                        <span className="mt-1 flex items-center gap-1 text-[11px] text-navy/60">
                          <Users size={11} aria-hidden /> {t.seats ? `${t.seats} seats` : "Any size"}
                        </span>
                        <span className="mt-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-[1px]">
                          <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden /> {style.label}
                        </span>
                      </>
                    );
                    const box = `flex h-full flex-col items-center rounded-xl border px-2 py-3 text-center ${style.card}`;
                    return (
                      <li key={t.id}>
                        {/* A free table opens the booking form with it, and this date and time, chosen */}
                        {free ? (
                          <Link
                            href={`/book?table=${encodeURIComponent(t.id)}${date ? `&date=${date}` : ""}${at ? `&time=${encodeURIComponent(at)}` : ""}`}
                            aria-label={`Book ${a.label} table ${t.number}${t.seats ? `, ${t.seats} seats` : ""} ${when}`}
                            prefetch={false}
                            className={`${box} relative text-navy no-underline transition-all hover:-translate-y-0.5 hover:border-navy hover:shadow-md focus-visible:outline-2 focus-visible:outline-navy`}
                          >
                            {inner}
                            <OpeningOverlay />
                          </Link>
                        ) : (
                          <div className={`${box} cursor-not-allowed`} aria-label={`${a.label} table ${t.number}: ${style.label.toLowerCase()} ${when}`}>
                            {inner}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </main>
  );
}
