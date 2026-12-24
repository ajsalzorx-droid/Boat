import { Scale, Waves } from "lucide-react";
import { choiceText } from "@/lib/dish-options";
import { dubaiDateTime } from "@/lib/deliveries";
import { cleaningLabel, kgLabel, needsWeighing, processingFor, type FreshCatchInfo } from "@/lib/fresh-catch";

// The "Fresh Catch" tag on a booking or delivery card that came from the fresh catch order form
// (/fresh-catch, src/lib/fresh-catch.ts)
export function FreshCatchTag() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-ocean/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-navy whitespace-nowrap">
      <Waves size={11} aria-hidden /> Fresh Catch
    </span>
  );
}

// Not confirmed yet: the weight taker weighs the fish and confirms it (/weight-taker). Shown in
// place of Confirm on the admin and reception cards
export function WaitingForWeighing() {
  return (
    <span
      title="The weight taker confirms this order after weighing the fish"
      className="flex-1 flex items-center justify-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-100 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider"
    >
      <Scale size={15} aria-hidden /> Awaiting weight
    </span>
  );
}

// What the customer chose: each fish (weight, cleaned or unclean, style, spice, ingredients left
// out), the cooking style and its charges, and their note. Orders from before several
// fish could be ordered have one fish, without fish. Once weighed: the weight on the scale (and the
// weight ordered, when different), and who weighed it.
export function FreshCatchDetails({ fc }: { fc: FreshCatchInfo }) {
  const choices = choiceText(fc);
  return (
    <div className="rounded-lg border border-ocean/25 bg-ocean/5 px-3 py-2.5 text-sm">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <FreshCatchTag />
        {fc.fish?.length ? (
          <span className="font-semibold text-navy">{fc.fish.length === 1 ? "1 fish" : `${fc.fish.length} fish`}</span>
        ) : (
          <>
            <span className="font-semibold text-navy">{fc.name}</span>
            {fc.kg ? <span className="font-semibold text-navy">· {kgLabel(fc.kg)}</span> : null}
            <span className="text-navy/70">· {fc.style} style</span>
          </>
        )}
        {fc.cooking && <span className="text-navy/70">· {fc.cooking}</span>}
      </div>
      {fc.fish?.length ? (
        <ul className="mb-1 flex flex-col gap-1">
          {fc.fish.map((f, i) => {
            const extra = choiceText(f);
            return (
              <li key={i} className="text-xs text-navy/80">
                <span className="font-semibold text-navy">{f.name}</span> · {kgLabel(f.kg)}
                {f.ordered_kg && f.ordered_kg !== f.kg ? <span className="text-navy/60"> (ordered {kgLabel(f.ordered_kg)})</span> : null} ·{" "}
                <span className={f.cleaning === "unclean" ? "font-semibold text-offer" : ""}>{cleaningLabel(f.cleaning)}</span>
                {f.cleaning_charge ? ` (+AED ${f.cleaning_charge} cleaning)` : ""}
                {f.processing_per_kg ? ` (+AED ${processingFor(f.processing_per_kg, f.kg, f.processing_min)} processing, AED ${f.processing_per_kg}/kg${f.processing_min ? `, min ${f.processing_min}` : ""})` : ""} · {f.style} style
                {f.discount ? <span className="text-offer"> · {f.discount}% offer</span> : null}
                {extra && <span className="text-navy/60"> · {extra}</span>}
                <span className="text-navy/60"> · AED {f.price}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          {fc.discount ? <p className="text-xs text-offer">{fc.discount}% offer on the fish</p> : null}
          {choices && <p className="text-xs text-navy/70">{choices}</p>}
        </>
      )}
      {fc.charge ? <p className="text-xs text-navy/70">Includes AED {fc.charge} processing charge{fc.fish && fc.fish.length > 1 ? " (once for the order)" : ""}</p> : null}
      {fc.style_charges?.map((c) => (
        <p key={c.style} className="text-xs text-navy/70">Includes AED {c.charge} {c.style} style charge{fc.fish && fc.fish.length > 1 ? " (once for the order)" : ""}</p>
      ))}
      {fc.table_charge ? <p className="text-xs text-navy/70">Includes AED {fc.table_charge} table charge</p> : null}
      {fc.note && <p className="mt-1 text-xs text-navy/80 break-words">Note: {fc.note}</p>}
      {fc.weighed_at ? (
        <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-emerald-700">
          <Scale size={12} aria-hidden /> Weighed {dubaiDateTime(fc.weighed_at)}
          {fc.weighed_by ? ` by ${fc.weighed_by}` : ""}
        </p>
      ) : needsWeighing(fc) ? (
        <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-emerald-700">
          <Scale size={12} aria-hidden /> Waiting for the weight taker
        </p>
      ) : null}
    </div>
  );
}
