// Shimmer placeholders while an admin list loads: grey blocks shaped like what is coming, with a
// light sweep across them (.shimmer in globals.css; still for people who turn motion off).
// Screen readers hear one "Loading <what>" instead of the blocks.

const bar = "shimmer rounded";

// Rows for a table that is loading: cols cells each, the first one an image square when withImage
export function SkeletonRows({ rows = 6, cols, withImage = false, label = "Loading" }: { rows?: number; cols: number; withImage?: boolean; label?: string }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} className="border-b border-gray-50" aria-hidden={r > 0 || undefined}>
          {Array.from({ length: cols }, (_, c) => (
            <td key={c} className="p-4">
              {r === 0 && c === 0 && <span className="sr-only" role="status">{label}</span>}
              {withImage && c === 0 ? (
                <div className={`${bar} h-10 w-10 rounded-lg`} />
              ) : (
                <div className={`${bar} h-3.5 ${c === cols - 1 ? "ml-auto w-16" : c === (withImage ? 1 : 0) ? "w-3/4 max-w-[220px]" : "w-1/2 max-w-[120px]"}`} />
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

// One order / booking style card: a header, a few dish lines, a button row
export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-hidden className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="p-4 md:p-5 border-b border-gray-100 flex items-start justify-between gap-3">
        <div className="flex-1 space-y-2">
          <div className={`${bar} h-4 w-2/3`} />
          <div className={`${bar} h-3 w-1/3`} />
        </div>
        <div className={`${bar} h-6 w-16 rounded-full`} />
      </div>
      <div className="p-4 md:p-5 space-y-3">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className={`${bar} h-10 w-10 shrink-0 rounded-lg`} />
            <div className={`${bar} h-3.5 flex-1`} style={{ maxWidth: `${80 - i * 12}%` }} />
          </div>
        ))}
      </div>
      <div className="p-4 border-t border-gray-100">
        <div className={`${bar} h-10 w-full rounded-lg`} />
      </div>
    </div>
  );
}

// A grid of cards; pass the same grid classes the loaded list uses, so nothing jumps
export function SkeletonCards({ count = 6, className = "", label = "Loading", lines }: { count?: number; className?: string; label?: string; lines?: number }) {
  return (
    <div className={className} aria-busy="true">
      <span className="sr-only" role="status">{label}</span>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} lines={lines} />
      ))}
    </div>
  );
}

// Plain list rows (a name and a short line), e.g. chefs, delivery apps
export function SkeletonList({ rows = 4, as: Tag = "div", label = "Loading" }: { rows?: number; as?: "div" | "li"; label?: string }) {
  return (
    <>
      {Array.from({ length: rows }, (_, i) => (
        <Tag key={i} className="flex items-center gap-3 p-4">
          {i === 0 && <span className="sr-only" role="status">{label}</span>}
          <div aria-hidden className={`${bar} h-9 w-9 shrink-0 rounded-full`} />
          <div aria-hidden className="flex-1 space-y-2">
            <div className={`${bar} h-3.5 w-1/2 max-w-[200px]`} />
            <div className={`${bar} h-3 w-1/3 max-w-[140px]`} />
          </div>
          <div aria-hidden className={`${bar} h-8 w-20 rounded-lg`} />
        </Tag>
      ))}
    </>
  );
}
