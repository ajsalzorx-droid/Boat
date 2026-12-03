// The loading screen shown while a page's content is on its way (used by loading.tsx in /menu and
// /cart). Next.js shows it straight away when a link to the page is tapped, then swaps in the page.
// It is server-rendered and lightweight: no data, no client JavaScript.
// admin: only over the admin dashboard's content (src/app/admin/layout.tsx), so the sidebar
// (w-64 from md) and the top bar (h-14) stay in view and can still be used
const PLACE = {
  page: "fixed inset-0 z-[90]",
  admin: "fixed top-14 bottom-0 left-0 right-0 md:left-64 z-[45]",
};

export default function PageLoader({ label = "Loading", place = "page" }: { label?: string; place?: keyof typeof PLACE }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`${PLACE[place]} flex flex-col items-center justify-center gap-6 bg-navy text-cream`}
    >
      <div className="relative h-24 w-24">
        {/* A ring turning around the logo */}
        <span className="absolute inset-0 rounded-full border-2 border-cream/15 border-t-ocean animate-spin" />
        {/* eslint-disable-next-line @next/next/no-img-element -- a small static logo, shown before the page */}
        <img src="/logo.webp" alt="" className="absolute inset-3 h-[72px] w-[72px] object-contain animate-pulse" />
      </div>
      <p className="font-jost text-[10px] font-bold uppercase tracking-[4px] text-cream/70">
        {label}
        <span className="inline-block w-4 text-left loader-dots" />
      </p>
    </div>
  );
}
