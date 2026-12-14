"use client";

import { memo } from "react";
import { toast } from "@/app/admin/Toaster";
import { formatTime, minGuests, tableIds, tableLabel, TABLE_AREAS, tableStatusLabel, tooBigFor, type Table } from "@/lib/bookings";

// The tables on the booking form (src/app/book/BookingForm.tsx), by area, with their seats.
// Tap to add a table, tap again to take it off: a big group can take several. One reserved,
// occupied or not available (Admin -> Tables), or already booked at this time, is greyed out;
// tapping it says why. A table too big for the group (they would fill less than half of it, e.g.
// 2 guests at 10 seats) is faded and says which group size it is for.
// Its own memoised component: typing a name or phone, or the tables being checked again, leaves
// these buttons alone, so they only redraw when the tables or the choice change.
function TablePicker({
  tables,
  takenIds,
  chosen,
  time,
  guests,
  onToggle,
}: {
  tables: Table[];
  takenIds: string[]; // booked near the chosen date and time
  chosen: string; // the chosen tables, joined ("in-3,in-4")
  time: string; // the chosen time, for the "already booked at" message
  guests: number; // the group size: tables too big for it can't be chosen
  onToggle: (id: string) => void;
}) {
  const chosenIds = tableIds(chosen);
  return (
    <>
      {TABLE_AREAS.filter(({ area }) => tables.some((t) => t.area === area)).map(({ area, label }) => (
        <div key={area}>
          <p className="text-[11px] font-bold uppercase tracking-[2px] text-navy/60 mb-1.5">{label}</p>
          <div className="grid grid-cols-6 min-[420px]:grid-cols-8 sm:grid-cols-10 gap-1.5">
            {tables.filter((t) => t.area === area).map((t) => {
              const closed = t.status !== "available";
              const booked = takenIds.includes(t.id);
              const big = !closed && !booked && tooBigFor(t, guests);
              const off = closed || booked;
              const picked = chosenIds.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={picked}
                  aria-disabled={off || big}
                  aria-label={`${tableLabel(t.id)}${t.seats ? `, ${t.seats} seats` : ""}${closed ? `, ${tableStatusLabel(t.status).toLowerCase()}` : booked ? ", booked" : big ? `, for ${minGuests(t.seats)} or more guests` : ""}`}
                  title={`${tableLabel(t.id)}${t.seats ? ` · ${t.seats} seats` : ""}${closed ? ` · ${tableStatusLabel(t.status)}` : big ? ` · for ${minGuests(t.seats)} to ${t.seats} guests` : ""}`}
                  onClick={() => {
                    if (closed) return toast(`${tableLabel(t.id)} is ${tableStatusLabel(t.status).toLowerCase()} right now. Please choose another table.`, "error");
                    if (booked) return toast(`${tableLabel(t.id)} is already booked at ${formatTime(time)}. Please choose another table or time.`, "error");
                    if (big) return toast(`${tableLabel(t.id)} is for ${minGuests(t.seats)} to ${t.seats} guests. For ${guests} ${guests === 1 ? "guest" : "guests"}, please choose a smaller table.`, "error");
                    onToggle(t.id);
                  }}
                  className={`flex h-11 flex-col items-center justify-center rounded-lg border text-[13px] font-semibold leading-none transition-colors ${
                    picked
                      ? "bg-navy text-white border-navy"
                      : off
                        ? "bg-gray-50 text-navy/30 border-navy/10 cursor-not-allowed line-through"
                        : big
                          ? "bg-gray-50 text-navy/35 border-dashed border-navy/15 cursor-not-allowed"
                          : "bg-white text-navy border-navy/20 hover:border-navy"
                  }`}
                >
                  <span>{t.number}</span>
                  {t.seats ? <span className="mt-0.5 text-[9px] font-normal opacity-70">{t.seats}p</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}

export default memo(TablePicker);
