"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { dubaiClock } from "@/lib/deliveries";

// The current time in Dubai, ticking: the clock every time on the admin and kitchen screens uses
// (src/lib/deliveries.ts), so staff anywhere read the same times. Shown after the page loads only
// (the server's time would be stale by then).
export default function DubaiNow({ className = "" }: { className?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  if (!now) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-semibold text-gray-600 ${className}`} title="All times are in Dubai time">
      <Clock size={12} aria-hidden /> Dubai {dubaiClock(now)}
    </span>
  );
}
