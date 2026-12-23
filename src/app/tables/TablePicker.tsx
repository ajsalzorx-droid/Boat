"use client";

import { CalendarDays, Clock } from "lucide-react";
import { BOOK_DAYS_AHEAD, addDays, dubaiNow, slotLabel } from "@/lib/bookings";

// The date and time chosen on Our Tables. A table is booked for a date and a time, not for a whole
// day, so the page always shows the tables as they are at one moment: pick another time and the
// same table may well be free.
//
// The date is the browser's own calendar (input type="date"), the same control and the same range
// as the booking form's Date, so a visitor meets one way of picking a day on both pages.

// "2026-12-03" -> "Wed 3 Dec"; today and tomorrow say so
export function dayLabel(date: string, now = Date.now()) {
  const today = dubaiNow(now).date;
  if (date === today) return "Today";
  if (date === addDays(today, 1)) return "Tomorrow";
  const d = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export default function TablePicker({
  date,
  time,
  slots,
  onDate,
  onTime,
  now,
}: {
  date: string;
  time: string;
  slots: string[];
  onDate: (v: string) => void;
  onTime: (v: string) => void;
  now: number;
}) {
  const today = dubaiNow(now).date;
  const field =
    "w-full appearance-none rounded-xl border border-navy/15 bg-white px-3 py-2.5 pl-9 text-[15px] font-medium text-navy focus:border-navy focus:outline-none";
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white/70 p-4 sm:flex-row sm:items-end">
      <div className="flex-1">
        <label htmlFor="tables-date" className="mb-1.5 block text-[10px] font-bold uppercase tracking-[2px] text-ocean">
          Date
        </label>
        <div className="relative">
          <CalendarDays size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy/40" aria-hidden />
          <input
            id="tables-date"
            type="date"
            value={date}
            min={today}
            max={addDays(today, BOOK_DAYS_AHEAD)}
            onChange={(e) => onDate(e.target.value)}
            className={field}
          />
        </div>
        <p className="mt-1.5 text-[11px] text-navy/50">{date ? dayLabel(date, now) : "Pick a day"}</p>
      </div>
      <div className="flex-1">
        <label htmlFor="tables-time" className="mb-1.5 block text-[10px] font-bold uppercase tracking-[2px] text-ocean">
          Time
        </label>
        <div className="relative">
          <Clock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy/40" aria-hidden />
          <select id="tables-time" value={time} onChange={(e) => onTime(e.target.value)} className={field} disabled={!slots.length}>
            {slots.length === 0 && <option value="">{date ? "No times left that day" : "Pick a date first"}</option>}
            {slots.map((s) => (
              <option key={s} value={s}>
                {slotLabel(s)}
              </option>
            ))}
          </select>
        </div>
        <p className="mt-1.5 text-[11px] text-navy/50">Every half hour, while we are open</p>
      </div>
    </div>
  );
}
