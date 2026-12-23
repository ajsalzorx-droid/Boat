"use client";

import { CalendarDays, Clock } from "lucide-react";
import { dubaiNow, slotLabel } from "@/lib/bookings";

// The date and time chosen on Our Tables. A table is booked for a date and a time, not for a whole
// day, so the page always shows the tables as they are at one moment: pick another time and the
// same table may well be free. The dates offered are today and the days after it, in Dubai.
export const DAYS_AHEAD = 30;

export function dubaiDates(now = Date.now(), days = DAYS_AHEAD) {
  const out: string[] = [];
  const first = dubaiNow(now).date;
  const start = new Date(`${first}T00:00:00.000Z`).getTime();
  for (let i = 0; i < days; i++) out.push(new Date(start + i * 86_400_000).toISOString().slice(0, 10));
  return out;
}

// "2026-12-03" -> "Wed 3 Dec" (today and tomorrow say so)
export function dayLabel(date: string, now = Date.now()) {
  const dates = dubaiDates(now, 2);
  if (date === dates[0]) return "Today";
  if (date === dates[1]) return "Tomorrow";
  const d = new Date(`${date}T00:00:00.000Z`);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export default function TablePicker({
  date,
  time,
  dates,
  slots,
  onDate,
  onTime,
  now,
}: {
  date: string;
  time: string;
  dates: string[];
  slots: string[];
  onDate: (v: string) => void;
  onTime: (v: string) => void;
  now: number;
}) {
  const field = "w-full appearance-none rounded-xl border border-navy/15 bg-white px-3 py-2.5 pl-9 text-[15px] font-medium text-navy focus:border-navy focus:outline-none";
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white/70 p-4 sm:flex-row sm:items-end">
      <div className="flex-1">
        <label htmlFor="tables-date" className="mb-1.5 block text-[10px] font-bold uppercase tracking-[2px] text-ocean">
          Date
        </label>
        <div className="relative">
          <CalendarDays size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy/40" aria-hidden />
          <select id="tables-date" value={date} onChange={(e) => onDate(e.target.value)} className={field}>
            {dates.map((d) => (
              <option key={d} value={d}>
                {dayLabel(d, now)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex-1">
        <label htmlFor="tables-time" className="mb-1.5 block text-[10px] font-bold uppercase tracking-[2px] text-ocean">
          Time
        </label>
        <div className="relative">
          <Clock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy/40" aria-hidden />
          <select id="tables-time" value={time} onChange={(e) => onTime(e.target.value)} className={field} disabled={!slots.length}>
            {slots.length === 0 && <option value="">No times left today</option>}
            {slots.map((s) => (
              <option key={s} value={s}>
                {slotLabel(s)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
