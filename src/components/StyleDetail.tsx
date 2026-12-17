"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import { Asterisk, CalendarDays, ChefHat, X } from "lucide-react";
import { whatsapp } from "@/lib/whatsapp";

// charge: "AED 25/kg", "" = none; cuisine: Indian or Arabic (the order form starts with it); ingredients: a short note
export type CookingStyle = { title: string; description: string; image: string; alt?: string; charge?: string; cuisine?: string; ingredients?: string };

// A preparation style (Fried, Grilled, Tawa...) from the Your Fish page, over the page: photo,
// name, caption, then "Book" (the fresh catch order form) or "Ask on WhatsApp". Esc, the X or a
// click outside closes it.
// note: the table charge note (SEO Studio -> Your Fish -> Preparation Styles), as on the printed menu
export default function StyleDetail({ style, note, onClose }: { style: CookingStyle | null; note?: { title: string; text: string }; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isOpen = style !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;
    dialog.showModal();
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
      if (dialog.open) dialog.close();
    };
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="style-detail-title"
      data-lenis-prevent
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-4xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl bg-white p-0 text-navy shadow-2xl backdrop:bg-ink/75 backdrop:backdrop-blur-sm"
    >
      {style && (
        <motion.div
          key={style.title}
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="relative grid md:grid-cols-2"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-navy shadow-md transition-colors hover:bg-navy hover:text-cream"
          >
            <X size={20} aria-hidden />
          </button>

          <div className="relative aspect-[4/3] md:aspect-auto md:min-h-[420px] overflow-hidden bg-navy/5">
            {style.image && <Image src={style.image} alt={style.alt || style.title} fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover" />}
          </div>

          <div className="flex min-w-0 flex-col p-6 sm:p-8 md:p-10">
            <span className="mb-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-ocean/15 px-3 py-1.5 pr-10 text-[9px] font-bold uppercase tracking-[2px] text-navy md:pr-3">
              <ChefHat size={12} aria-hidden /> {style.cuisine ? `${style.cuisine} style` : "Preparation style"}
            </span>
            <h2 id="style-detail-title" className="font-playfair text-3xl md:text-4xl font-bold leading-tight mb-3">
              {style.title}
            </h2>
            {style.charge && (
              <p className="mb-2 font-jost text-2xl font-medium text-ocean">
                {style.charge} <span className="text-[12px] font-semibold uppercase tracking-[2px] text-navy/50">processing charge</span>
              </p>
            )}

            <div className="my-5 h-[1px] w-12 bg-ocean/40" />

            {style.description && <p className="mb-6 text-[15px] font-light italic leading-relaxed text-navy/75">&ldquo;{style.description}&rdquo;</p>}
            {style.ingredients && (
              <p className="mb-6 text-[13px] leading-relaxed text-navy/70">
                <span className="mr-2 text-[10px] font-bold uppercase tracking-[2px] text-navy/50">Ingredients</span>
                {style.ingredients}
              </p>
            )}
            <p className="mb-6 text-[13px] leading-relaxed text-navy/55">
              Choose your fish from today&rsquo;s catch and tell us you would like it prepared {style.title} style. Our chefs will prepare it just the way you love it.
            </p>
            {note?.text && (
              <div role="note" className="mb-8 flex gap-2.5 rounded-xl border border-ocean/30 bg-ocean/10 px-4 py-3 text-navy">
                <Asterisk size={18} className="mt-0.5 shrink-0" aria-hidden />
                <div className="min-w-0">
                  {note.title && <p className="font-playfair text-[15px] font-bold italic leading-snug">{note.title}</p>}
                  <p className="mt-0.5 text-[13px] italic leading-relaxed text-navy/80">{note.text}</p>
                </div>
              </div>
            )}

            <div className="mt-auto flex flex-col gap-3 lg:flex-row">
              <Link
                href={`/fresh-catch?${new URLSearchParams({ cooking: style.title, ...(style.cuisine && { style: style.cuisine }) })}`} // the order adds this style's charges
                className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-navy px-4 py-4 font-jost text-[11px] font-bold uppercase tracking-[2px] text-cream no-underline transition-colors hover:bg-ocean hover:text-navy"
              >
                <CalendarDays size={16} aria-hidden /> Book
              </Link>
              <a
                href={whatsapp(`Hello, I would like my fish prepared ${style.title} style. Could you help me?`)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#25D366] px-4 py-4 font-jost text-[11px] font-bold uppercase tracking-[2px] text-[#128C7E] no-underline transition-colors hover:bg-[#25D366] hover:text-white"
              >
                Ask on WhatsApp
              </a>
            </div>
          </div>
        </motion.div>
      )}
    </dialog>
  );
}
