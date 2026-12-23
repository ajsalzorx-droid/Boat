"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, LayoutDashboard, LogOut, PanelLeft, ShoppingBag, Truck, UtensilsCrossed, X, type LucideIcon } from "lucide-react";
import { logout } from "../admin/login/actions";
import Toaster, { toast } from "../admin/Toaster";
import { newOrderCounts, type AdminEvent } from "../admin/actions";
import NotificationBell, { eventText } from "../admin/NotificationBell";
import { ADMIN_UPDATE_EVENT } from "../admin/use-admin-list";
import { DeskAreaContext, type DeskArea } from "../admin/desk-role";
import DubaiNow from "@/components/DubaiNow";
import LiveDot from "@/components/LiveDot";
import { useLive } from "@/lib/use-live";

// The reception desk (/reception): what a reception login sees, and nothing else. It reuses the
// admin's own pages (dashboard live feed, Table Booking, Delivery) with their WhatsApp message
// buttons; revenue, deleting and clearing orders are hidden (and refused on the server).

type NavItem = { name: string; href: string; icon: LucideIcon };
const NAV: NavItem[] = [
  { name: "Dashboard", href: "/reception", icon: LayoutDashboard },
  { name: "Table Booking", href: "/reception/bookings", icon: CalendarDays },
  { name: "Delivery", href: "/reception/deliveries", icon: Truck },
  { name: "Take Away", href: "/reception/take-away", icon: ShoppingBag }, // fresh catch take aways
  { name: "Table Order", href: "/reception/table-order", icon: UtensilsCrossed }, // order for guests at a table
];
const AREA: DeskArea = { role: "reception", base: "/reception" };

const POLL_MS = 5_000;
const POLL_LIVE_MS = 30_000; // with live updates on: only a fallback

// The notifications link to admin pages: here they open the desk's own page instead
const deskHref = (href: string) =>
  href.startsWith("/admin/bookings")
    ? "/reception/bookings"
    : href.startsWith("/admin/deliveries")
      ? "/reception/deliveries"
      : href.startsWith("/admin/take-away")
        ? "/reception/take-away"
        : "/reception";

// A short two-note chime with each new notice (browsers allow it only after a click on the page)
function chime() {
  try {
    const ctx = new AudioContext();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.15, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch {}
}

export default function ReceptionLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // New bookings and deliveries waiting for confirmation (red counts), and the notifications
  const [waiting, setWaiting] = useState({ bookings: 0, deliveries: 0, takeaways: 0 });
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const told = useRef<Set<string> | null>(null);
  const onLogin = pathname === "/reception/login";
  const checkNow = useRef<() => void>(() => {});
  const live = useLive(["orders"], () => {
    checkNow.current();
    window.dispatchEvent(new Event(ADMIN_UPDATE_EVENT));
  }, !onLogin);
  useEffect(() => {
    if (onLogin) return;
    let stopped = false;
    const check = async () => {
      if (document.hidden) return;
      const res = await newOrderCounts().catch(() => null);
      if (stopped || !res?.ok || !res.data) return;
      const d = res.data;
      setWaiting({ bookings: d.bookings, deliveries: d.deliveries, takeaways: d.takeaways });
      setEvents(d.events.map((e) => ({ ...e, href: deskHref(e.href) })));
      const before = told.current;
      told.current = new Set(d.events.map((e) => e.key));
      if (!before) return; // the first check: what is there already is not news
      const fresh = d.events.filter((e) => !before.has(e.key)).reverse();
      if (!fresh.length) return;
      for (const e of fresh.slice(-3)) toast(eventText(e));
      if (fresh.length > 3) toast(`and ${fresh.length - 3} more: see the bell`);
      chime();
      window.dispatchEvent(new Event(ADMIN_UPDATE_EVENT));
    };
    checkNow.current = check;
    check();
    const timer = setInterval(check, live ? POLL_LIVE_MS : POLL_MS);
    const onVisible = () => !document.hidden && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [onLogin, pathname, live]);
  const badgeFor: Record<string, number> = { "/reception/bookings": waiting.bookings, "/reception/deliveries": waiting.deliveries, "/reception/take-away": waiting.takeaways };
  const waitingTotal = waiting.bookings + waiting.deliveries + waiting.takeaways;

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logout("reception").catch((e) => console.error("Logout error:", e));
    window.location.replace("/reception/login");
  };

  const closeSidebar = () => setIsSidebarOpen(false);

  // The sign-in page has no sidebar
  if (onLogin) return <>{children}</>;

  return (
    <DeskAreaContext.Provider value={AREA}>
      <div className="flex h-dvh bg-gray-50 text-navy font-sans">
        {isSidebarOpen && <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={closeSidebar} aria-hidden="true" />}

        <aside
          className={`fixed inset-y-0 left-0 z-50 w-64 bg-navy text-white flex flex-col shrink-0 transition-transform duration-300 ease-out md:static md:z-auto md:translate-x-0 ${
            isSidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="h-20 shrink-0 flex items-center justify-between px-8 border-b border-white/10">
            <span className="font-playfair text-xl font-bold tracking-widest uppercase whitespace-nowrap">Reception</span>
            <button onClick={closeSidebar} className="md:hidden -mr-2 p-2 text-white/60 hover:text-white" aria-label="Close menu">
              <X size={22} />
            </button>
          </div>

          <nav className="admin-scroll flex-1 min-h-0 overflow-y-auto py-6 px-4 flex flex-col gap-1">
            {NAV.map((item) => {
              const isActive = pathname === item.href;
              const Icon = item.icon;
              const badge = badgeFor[item.href];
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={closeSidebar}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${isActive ? "bg-ocean/20 text-ocean font-semibold" : "text-white/60 hover:bg-white/5 hover:text-white"}`}
                >
                  <Icon size={20} />
                  <span className="text-sm tracking-wide">{item.name}</span>
                  {badge ? (
                    <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center" aria-label={`${badge} new`}>
                      {badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="shrink-0 p-4 border-t border-white/10">
            <button
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-white/60 hover:bg-red-500/10 hover:text-red-300 transition-colors disabled:opacity-50 text-left"
            >
              <LogOut size={20} />
              <span className="text-sm tracking-wide">{isLoggingOut ? "Logging out..." : "Log Out"}</span>
            </button>
          </div>
        </aside>

        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <div className="md:hidden h-14 shrink-0 flex items-center gap-3 px-4 bg-navy text-white">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="p-2 -ml-2 text-white/80 hover:text-white"
              aria-label={waitingTotal ? `Open menu, ${waitingTotal} new bookings or deliveries` : "Open menu"}
              aria-expanded={isSidebarOpen}
            >
              <span className="relative block">
                <PanelLeft size={22} />
                {waitingTotal > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-navy">
                    {waitingTotal}
                  </span>
                )}
              </span>
            </button>
            <span className="font-playfair text-lg font-bold tracking-widest uppercase whitespace-nowrap">Reception</span>
            <span className="ml-auto">
              <LiveDot live={live} dark />
            <NotificationBell events={events} dark />
            </span>
          </div>

          <div className="hidden md:flex h-14 shrink-0 items-center justify-end gap-3 border-b border-gray-100 bg-white px-8">
            <DubaiNow />
            <LiveDot live={live} />
            <NotificationBell events={events} />
          </div>

          <div data-lenis-prevent className="admin-scroll flex-1 overflow-y-auto overscroll-contain p-4 md:p-8">
            {children}
          </div>
        </main>
        <Toaster />
      </div>
    </DeskAreaContext.Provider>
  );
}
