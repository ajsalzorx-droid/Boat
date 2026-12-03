"use client";

import Link, { useLinkStatus } from "next/link";
import { Users } from "lucide-react";
import { TABLE_AREAS, TABLE_STATUSES, type Table, type TableStatus } from "@/lib/bookings";
import { useLiveTables } from "@/lib/use-live-tables";

// Our Tables, live: starts with the tables the page was built with, then checks every few seconds
// (src/lib/use-live-tables.ts), so a status changed in Admin -> Tables shows here within seconds.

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

const STATUS_STYLE: Record<TableStatus, { card: string; dot: string }> = {
  available: { card: "border-green-200 bg-white", dot: "bg-green-500" },
  reserved: { card: "border-amber-200 bg-amber-50/60", dot: "bg-amber-500" },
  occupied: { card: "border-red-200 bg-red-50/60", dot: "bg-red-500" },
  unavailable: { card: "border-gray-200 bg-gray-100/70", dot: "bg-gray-400" },
};

export default function TablesLive({ initial }: { initial: Table[] }) {
  const tables = useLiveTables(initial);
  const free = tables.filter((t) => t.status === "available").length;

  return (
      <main className="min-h-dvh bg-[#F7F3EA] px-4 sm:px-6 pt-[124px] pb-16 md:pt-[175px] text-navy">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <span className="mb-3 block text-[9px] font-bold uppercase tracking-[4px] text-ocean">Waterfront Market, Deira</span>
              <h1 className="font-playfair text-4xl md:text-5xl font-bold">Our Tables</h1>
              <p className="mt-2 text-[15px] text-navy/60">
                {free} of {tables.length} tables are free right now. Tap a free table to book it.
              </p>
            </div>
          </div>

          {/* What the colours mean */}
          <ul className="mb-8 flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-navy/70" aria-label="Table status">
            {TABLE_STATUSES.map((s) => (
              <li key={s.value} className="flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${STATUS_STYLE[s.value].dot}`} aria-hidden /> {s.label}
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
                      {inArea.filter((t) => t.status === "available").length} free of {inArea.length}
                    </span>
                  </h2>
                  <ul className="grid grid-cols-3 gap-2.5 min-[480px]:grid-cols-4 sm:grid-cols-6 lg:grid-cols-8">
                    {inArea.map((t) => {
                      const status = TABLE_STATUSES.find((s) => s.value === t.status)!;
                      const free = t.status === "available";
                      const inner = (
                        <>
                          <span className="text-[10px] font-bold uppercase tracking-[1.5px] text-navy/45">Table</span>
                          <span className="font-playfair text-2xl font-bold leading-tight">{t.number}</span>
                          <span className="mt-1 flex items-center gap-1 text-[11px] text-navy/60">
                            <Users size={11} aria-hidden /> {t.seats ? `${t.seats} seats` : "Any size"}
                          </span>
                          <span className="mt-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-[1px]">
                            <span className={`h-2 w-2 rounded-full ${STATUS_STYLE[t.status].dot}`} aria-hidden /> {status.label}
                          </span>
                        </>
                      );
                      const box = `flex h-full flex-col items-center rounded-xl border px-2 py-3 text-center ${STATUS_STYLE[t.status].card}`;
                      return (
                        <li key={t.id}>
                          {/* A free table opens the booking form with it chosen; the others can't be booked now */}
                          {free ? (
                            <Link
                              href={`/book?table=${encodeURIComponent(t.id)}`}
                              aria-label={`Book ${a.label} table ${t.number}${t.seats ? `, ${t.seats} seats` : ""}`}
                              prefetch={false}
                              className={`${box} relative text-navy no-underline transition-all hover:-translate-y-0.5 hover:border-navy hover:shadow-md focus-visible:outline-2 focus-visible:outline-navy`}
                            >
                              {inner}
                              <OpeningOverlay />
                            </Link>
                          ) : (
                            <div className={`${box} cursor-not-allowed`} aria-label={`${a.label} table ${t.number}: ${status.label.toLowerCase()}`}>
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
