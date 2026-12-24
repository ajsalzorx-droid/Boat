"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Menu as MenuIcon, CookingPot, Percent, PartyPopper, CalendarDays, Armchair, ChefHat, UsersRound, Gamepad2, Bike, Truck, LogOut, PanelLeft, X, ArrowLeft, ChevronDown, BookOpen, UtensilsCrossed, Flame, Package, SlidersHorizontal, Tags, KeyRound, Waves, ConciergeBell, Scale, ShoppingBag, type LucideIcon } from "lucide-react";
import { logout } from "./login/actions";
import Toaster, { toast } from "./Toaster";
import { newOrderCounts, type AdminEvent } from "./actions";
import NotificationBell, { eventText } from "./NotificationBell";
import { ADMIN_UPDATE_EVENT } from "./use-admin-list";
import { reloadIfStale } from "./client-helpers";
import DubaiNow from "@/components/DubaiNow";
import LiveDot from "@/components/LiveDot";
import { useLive } from "@/lib/use-live";

type NavItem = { name: string; href: string; icon: LucideIcon };
type NavGroup = { title: string; icon: LucideIcon; items: NavItem[] };

const DASHBOARD: NavItem = { name: "Dashboard", href: "/admin", icon: LayoutDashboard };

// Sidebar categories (each a dropdown)
const NAV_GROUPS: NavGroup[] = [
  {
    title: "Menu & Content",
    icon: BookOpen,
    items: [
      { name: "Menu", href: "/admin/menu", icon: MenuIcon },
      { name: "Categories", href: "/admin/menu-categories", icon: Tags },
      { name: "Fresh Catch", href: "/admin/daily-catch", icon: CookingPot }, // the cooking styles
      { name: "Fish", href: "/admin/fish", icon: Waves },
      { name: "Offers", href: "/admin/offers", icon: Percent },
      { name: "Events", href: "/admin/events", icon: PartyPopper },
    ],
  },
  {
    title: "Dine-in",
    icon: UtensilsCrossed,
    items: [
      { name: "Table Booking", href: "/admin/bookings", icon: CalendarDays },
      // The desk takes an order for guests already at a table
      { name: "Table Order", href: "/admin/table-order", icon: UtensilsCrossed },
      { name: "Add Table", href: "/admin/tables", icon: Armchair },
    ],
  },
  {
    title: "Kitchen",
    icon: Flame,
    items: [
      // The kitchen screen (its own full-screen page: the chefs' live orders, src/lib/kitchen.ts)
      { name: "Kitchen Screen", href: "/kitchen", icon: ChefHat },
      { name: "Chefs", href: "/admin/chefs", icon: UsersRound },
      // The usernames and passwords the kitchen tablet signs in with (/kitchen/login)
      { name: "Kitchen Logins", href: "/admin/kitchen-logins", icon: KeyRound },
    ],
  },
  {
    title: "Reception",
    icon: ConciergeBell,
    items: [
      // The reception desk (its own page: table orders, bookings, deliveries and their messages)
      { name: "Reception Desk", href: "/reception", icon: ConciergeBell },
      // The usernames and passwords the reception signs in with (/reception/login)
      { name: "Reception Logins", href: "/admin/reception-logins", icon: KeyRound },
    ],
  },
  {
    title: "Weight Taker",
    icon: Scale,
    items: [
      // The weight taker screen (its own page: fresh catch orders to weigh, then confirm)
      { name: "Weight Taker Screen", href: "/weight-taker", icon: Scale },
      // The usernames and passwords the weight takers sign in with (/weight-taker/login)
      { name: "Weight Taker Logins", href: "/admin/weight-taker-logins", icon: KeyRound },
    ],
  },
  {
    title: "Delivery",
    icon: Package,
    items: [
      { name: "Orders", href: "/admin/deliveries", icon: Truck },
      { name: "Delivery Apps", href: "/admin/delivery", icon: Bike },
    ],
  },
  {
    // Fresh catch take aways (/fresh-catch -> Take Away), with the weight taker's status
    title: "Take Away",
    icon: ShoppingBag,
    items: [
      { name: "Take Away Orders", href: "/admin/take-away", icon: ShoppingBag },
    ],
  },
  {
    title: "More",
    icon: SlidersHorizontal,
    items: [{ name: "Game Claims", href: "/admin/game-claims", icon: Gamepad2 }],
  },
];

const groupOf = (path: string) => NAV_GROUPS.find((g) => g.items.some((i) => i.href === path))?.title ?? null;

// How often the sidebar's counts and the notifications are checked
const BADGE_POLL_MS = 5_000;
const BADGE_POLL_LIVE_MS = 30_000; // with live updates on: only a fallback

// A short two-note chime with the kitchen's notices (no sound file to load). Browsers allow it only
// after the admin has clicked somewhere on the page; until then the notice shows without sound.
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

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Mobile only: the sidebar is a slide-in drawer; on desktop it is always visible
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Opened before a new deploy: any admin action called with the old build's id fails with
  // "Server Action ... was not found". Whichever page it came from, reload once to get the new build.
  useEffect(() => {
    const onRejection = (e: PromiseRejectionEvent) => {
      if (reloadIfStale(e.reason)) e.preventDefault();
    };
    window.addEventListener("unhandledrejection", onRejection);
    return () => window.removeEventListener("unhandledrejection", onRejection);
  }, []);

  // Sidebar categories that are open. The one holding the current page opens by itself.
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(groupOf(pathname) ? [groupOf(pathname)!] : []));
  useEffect(() => {
    const g = groupOf(pathname);
    if (g) setOpenGroups((prev) => (prev.has(g) ? prev : new Set(prev).add(g)));
  }, [pathname]);

  // New table bookings and deliveries (not confirmed yet): red counts on the sidebar, like the cart.
  // Checked every few seconds, with the notifications: each new one (a booking, a delivery, a menu
  // order, a chef starting or completing an order) pops up with a chime, goes in the bell's list,
  // and the page on screen reloads its list at once (ADMIN_UPDATE_EVENT).
  const [waiting, setWaiting] = useState({ bookings: 0, deliveries: 0, takeaways: 0 });
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const told = useRef<Set<string> | null>(null); // the events already on screen (null = first check)
  const onLogin = pathname === "/admin/login";
  // Live updates (src/lib/use-live.ts): a booking, delivery, order, kitchen step or game claim is
  // pushed at once; the timed check below stays as the fallback, slower while live is connected
  const checkNow = useRef<() => void>(() => {});
  const live = useLive(["orders"], () => {
    checkNow.current();
    window.dispatchEvent(new Event(ADMIN_UPDATE_EVENT)); // a status changed: the list on screen reloads too
  }, !onLogin);
  useEffect(() => {
    if (onLogin) return;
    let stopped = false;
    // In another tab too: the chime is what calls the staff back to this one
    const check = async () => {
      const res = await newOrderCounts().catch(() => null);
      if (stopped || !res?.ok || !res.data) return;
      const d = res.data;
      setWaiting({ bookings: d.bookings, deliveries: d.deliveries, takeaways: d.takeaways });
      setEvents(d.events);
      const before = told.current;
      told.current = new Set(d.events.map((e) => e.key));
      if (!before) return; // the first check: what is there already is not news
      const fresh = d.events.filter((e) => !before.has(e.key)).reverse(); // oldest first
      if (!fresh.length) return;
      for (const e of fresh.slice(-3)) toast(eventText(e));
      if (fresh.length > 3) toast(`and ${fresh.length - 3} more: see the bell`);
      chime();
      window.dispatchEvent(new Event(ADMIN_UPDATE_EVENT));
    };
    checkNow.current = check;
    check();
    const timer = setInterval(check, live ? BADGE_POLL_LIVE_MS : BADGE_POLL_MS);
    const onVisible = () => !document.hidden && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [onLogin, pathname, live]); // a page change checks at once (e.g. after confirming one)
  const badgeFor: Record<string, number> = { "/admin/bookings": waiting.bookings, "/admin/deliveries": waiting.deliveries, "/admin/take-away": waiting.takeaways };
  const waitingTotal = waiting.bookings + waiting.deliveries + waiting.takeaways;

  // Deletes this browser's session cookie (other devices, e.g. the kitchen tablet, stay logged in)
  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logout("admin").catch((e) => console.error("Logout error:", e));
    // Full page load so no admin data stays in memory; the proxy now sees no token
    window.location.replace("/admin/login");
  };

  // If it's the login page, don't show the sidebar
  if (pathname === '/admin/login') {
    return <>{children}</>;
  }

  const closeSidebar = () => setIsSidebarOpen(false);
  const toggleGroup = (title: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });

  const renderLink = (item: NavItem, nested: boolean) => {
    const isActive = pathname === item.href;
    const Icon = item.icon;
    return (
      <Link
        key={item.name}
        href={item.href}
        onClick={closeSidebar}
        className={`flex items-center gap-3 rounded-lg transition-colors ${nested ? "pl-4 pr-3 py-2.5" : "px-4 py-3"} ${
          isActive
            ? "bg-ocean/20 text-ocean font-semibold"
            : "text-white/60 hover:bg-white/5 hover:text-white"
        }`}
      >
        <Icon size={nested ? 18 : 20} />
        <span className="text-sm tracking-wide whitespace-nowrap">{item.name}</span>
        {badgeFor[item.href] ? (
          <span
            className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center"
            aria-label={`${badgeFor[item.href]} new`}
            title={`${badgeFor[item.href]} new, waiting for confirmation`}
          >
            {badgeFor[item.href]}
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <div className="flex h-dvh bg-gray-50 text-navy font-sans">
      {/* Mobile backdrop */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={closeSidebar}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-navy text-white flex flex-col shrink-0 transition-transform duration-300 ease-out md:static md:z-auto md:translate-x-0 ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-20 shrink-0 flex items-center justify-between px-8 border-b border-white/10">
          <span className="font-playfair text-xl font-bold tracking-widest uppercase whitespace-nowrap">Boat Admin</span>
          <button
            onClick={closeSidebar}
            className="md:hidden -mr-2 p-2 text-white/60 hover:text-white"
            aria-label="Close menu"
          >
            <X size={22} />
          </button>
        </div>

        {/* On a short screen the menu scrolls here, so the page itself never grows past the screen */}
        <nav className="admin-scroll flex-1 min-h-0 overflow-y-auto py-6 px-4 flex flex-col gap-1">
          {renderLink(DASHBOARD, false)}
          {NAV_GROUPS.map((group) => {
            const isOpen = openGroups.has(group.title);
            const hasActive = group.items.some((i) => i.href === pathname);
            const groupBadge = group.items.reduce((n, i) => n + (badgeFor[i.href] ?? 0), 0);
            const GroupIcon = group.icon;
            const panelId = `nav-group-${group.title.toLowerCase().replace(/\W+/g, "-")}`;
            return (
              <div key={group.title}>
                <button
                  type="button"
                  onClick={() => toggleGroup(group.title)}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors text-left ${
                    hasActive && !isOpen ? "text-ocean" : "text-white/80 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <GroupIcon size={20} />
                  <span className="text-sm tracking-wide font-medium">{group.title}</span>
                  {/* Collapsed: the waiting counts inside still show on the group */}
                  {!isOpen && groupBadge > 0 && (
                    <span
                      className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center"
                      aria-label={`${groupBadge} new`}
                    >
                      {groupBadge}
                    </span>
                  )}
                  <ChevronDown
                    size={16}
                    className={`${!isOpen && groupBadge > 0 ? "" : "ml-auto"} shrink-0 text-white/40 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                  />
                </button>
                {/* grid-rows trick: animates the height open/closed without measuring */}
                <div
                  id={panelId}
                  className={`grid transition-[grid-template-rows] duration-200 ease-out ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
                >
                  <div className="overflow-hidden" inert={!isOpen}>
                    <div className="ml-4 mt-1 mb-2 border-l border-white/10 flex flex-col gap-1">
                      {group.items.map((item) => renderLink(item, true))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 p-4 border-t border-white/10 flex flex-col gap-1">
          <Link
            href="/"
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-white/60 hover:bg-white/5 hover:text-white transition-colors"
          >
            <ArrowLeft size={20} />
            <span className="text-sm tracking-wide">Back to Site</span>
          </Link>
          <button
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-white/60 hover:bg-red-500/10 hover:text-red-300 transition-colors disabled:opacity-50 text-left"
          >
            <LogOut size={20} />
            <span className="text-sm tracking-wide">{isLoggingOut ? "Logging out..." : "Log Out"}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile top bar */}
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
          <span className="font-playfair text-lg font-bold tracking-widest uppercase whitespace-nowrap">Boat Admin</span>
          <span className="ml-auto">
            <LiveDot live={live} dark />
            <NotificationBell events={events} dark />
          </span>
        </div>

        {/* Desktop top bar: the Dubai clock every time here is on, and the notifications */}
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
  );
}
