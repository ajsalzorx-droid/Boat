"use client";

// The small "Live" mark on a staff screen's top bar. Live means the update stream is really
// delivering (src/lib/use-live.ts): new orders and edits land on screen by themselves. Offline
// means it is not, and the screen is falling back to its timed check, so things take a few seconds
// longer. Showing it is the point: without it, a stream that silently stops looks like a frozen page.
export default function LiveDot({ live, dark = false }: { live: boolean; dark?: boolean }) {
  const label = live ? "Live" : "Offline";
  const title = live
    ? "New orders and changes arrive on their own"
    : "The live stream is not coming through: this screen is checking every few seconds instead";
  return (
    <span
      title={title}
      aria-label={`Live updates: ${label}`}
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${
        live
          ? dark ? "text-emerald-300" : "bg-emerald-50 text-emerald-700"
          : dark ? "text-amber-300" : "bg-amber-50 text-amber-700"
      }`}
    >
      <span className={`relative flex h-2 w-2`}>
        {live && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${live ? "bg-emerald-500" : "bg-amber-500"}`} />
      </span>
      {label}
    </span>
  );
}
