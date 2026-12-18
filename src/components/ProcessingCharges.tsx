"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import { ARABIC, INDIAN, PREPARATION_TIME_NOTE, SPECIAL_SAUCE, type ChargeGroup } from "@/lib/preparation-charges";

// "Preparation Charges" on the Your Fish page (/your-fish): the preparation charges card, like the
// printed price list (Arabic | Indian and Our Special Sauce), each with per kg and minimum in AED.
// Prices: src/lib/preparation-charges.ts. Esc, the X or a click outside closes it.
// note: the table charge note (SEO Studio -> Your Fish -> Preparation Styles), as on the printed card

const NAVY = "#14324A";

function Group({ group, headingId }: { group: ChargeGroup; headingId?: string }) {
  return (
    <section aria-labelledby={headingId}>
      <div className="flex items-end justify-between gap-3">
        <h3 id={headingId} className="font-playfair text-[22px] sm:text-[24px] font-bold uppercase tracking-[1px] leading-none border-b-2 pb-1" style={{ borderColor: NAVY }}>
          {group.title}
        </h3>
        {/* The column heads: Kg and Min., both in AED */}
        <div className="w-[92px] shrink-0 text-center">
          <div className="grid grid-cols-2 font-playfair italic font-bold text-[15px]">
            <span>Kg</span>
            <span>Min.</span>
          </div>
          <span className="mt-1 inline-block border px-2.5 text-[10px] font-bold tracking-[1px] leading-[18px]" style={{ borderColor: NAVY }}>
            AED
          </span>
        </div>
      </div>
      <table className="mt-3 w-full border-collapse">
        <caption className="sr-only">{group.title}: price per kg and minimum price, in AED</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Style</th>
            <th scope="col">Per kg (AED)</th>
            <th scope="col">Minimum (AED)</th>
          </tr>
        </thead>
        <tbody>
          {group.rows.map((r) => (
            <tr key={r.name} className="align-bottom">
              <th scope="row" className={`text-left font-normal pr-2 ${r.gapBefore ? "pt-5" : "pt-1.5"}`}>
                <span className="flex items-end gap-2">
                  <span className="font-playfair italic text-[15px] leading-tight">{r.name}</span>
                  {/* the line from the name to the price, as printed */}
                  <span aria-hidden className="mb-[5px] h-px flex-1 min-w-4" style={{ background: `${NAVY}55` }} />
                </span>
                {r.note && <span className="block font-playfair italic text-[10.5px] leading-snug opacity-75">({r.note})</span>}
              </th>
              <td className={`w-[46px] text-center font-playfair font-semibold text-[15px] tabular-nums ${r.gapBefore ? "pt-5" : "pt-1.5"}`}>{r.kg}</td>
              <td className={`w-[46px] text-center font-playfair font-semibold text-[15px] tabular-nums border-l border-dashed ${r.gapBefore ? "pt-5" : "pt-1.5"}`} style={{ borderColor: `${NAVY}66` }}>
                {r.min}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function ProcessingCharges({ open, note, onClose }: { open: boolean; note?: { title: string; text: string }; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    dialog.showModal();
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
      if (dialog.open) dialog.close();
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="processing-charges-title"
      data-lenis-prevent
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-4xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain charges-scroll bg-transparent p-0 backdrop:bg-ink/75 backdrop:backdrop-blur-sm"
    >
      {open && (
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          // The printed card: light teal, a dark frame
          className="relative border-[10px] sm:border-[14px] bg-[#A6D9DA] px-5 py-7 sm:px-10 sm:py-10"
          style={{ borderColor: NAVY, color: NAVY }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-full bg-white/60 transition-colors hover:bg-[#14324A] hover:text-white"
          >
            <X size={20} aria-hidden />
          </button>

          <h2 id="processing-charges-title" className="text-center font-playfair font-bold uppercase leading-none mb-8 sm:mb-10 pr-8 sm:pr-0">
            <span className="text-[24px] sm:text-[34px] tracking-[1px]">Preparation </span>
            <span className="text-[30px] sm:text-[46px] tracking-[1px]">Charges</span>
          </h2>

          <div className="grid gap-10 md:grid-cols-2 md:gap-0">
            <div className="md:pr-8 md:border-r" style={{ borderColor: NAVY }}>
              <Group group={ARABIC} headingId="charges-arabic" />
            </div>
            <div className="md:pl-8 flex flex-col gap-10">
              <Group group={INDIAN} headingId="charges-indian" />
              <Group group={SPECIAL_SAUCE} headingId="charges-sauce" />

              <div className="font-playfair italic text-[13px] leading-snug">
                {note?.text && (
                  <div className="pb-3 mb-3 border-b" style={{ borderColor: NAVY }}>
                    <span aria-hidden className="block text-[18px] font-bold not-italic leading-none mb-1">✻</span>
                    {note.title && <p className="font-semibold">{note.title}</p>}
                    <p>{note.text}</p>
                  </div>
                )}
                <p>{PREPARATION_TIME_NOTE}</p>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </dialog>
  );
}
