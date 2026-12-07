"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { CalendarDays, Info, MapPin, Waves, X } from "lucide-react";
import type { DailyCatchItem } from "@/lib/menu-data";
import { whatsapp } from "@/lib/whatsapp";
import { formatPrice } from "@/lib/offers";

// A fish from today's catch (Admin -> Daily Catch), over the page: photo, where it is from, price,
// description, then "Book a table" or "Ask on WhatsApp" (the catch changes daily, so staff confirm
// it). The item is the one the page loaded, so nothing is fetched. Esc, the X or a click outside closes it.
export default function CatchDetail({ item, onClose }: { item: DailyCatchItem | null; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isOpen = item !== null;

  // showModal keeps the keyboard inside and gives it back to the card on close; the page behind does not scroll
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
      aria-labelledby="catch-detail-title"
      data-lenis-prevent
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // the dark area around the card
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-4xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl bg-white p-0 text-navy shadow-2xl backdrop:bg-ink/75 backdrop:backdrop-blur-sm"
    >
      {item && (
        <motion.div
          key={item.id}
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

          {/* Photo, filling its side */}
          <div className="relative aspect-[4/3] md:aspect-auto md:min-h-[460px] overflow-hidden bg-navy/5">
            {item.image_url ? (
              <img src={item.image_url} alt={item.name} className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-navy/20">
                <Waves size={56} strokeWidth={1.25} aria-hidden />
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-col p-6 sm:p-8 md:p-10">
            <span className="mb-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-ocean/15 px-3 py-1.5 pr-10 text-[9px] font-bold uppercase tracking-[2px] text-navy md:pr-3">
              <Waves size={12} aria-hidden /> Today&rsquo;s catch
            </span>
            <h2 id="catch-detail-title" className="font-playfair text-3xl md:text-4xl font-bold leading-tight mb-3">
              {item.name}
            </h2>
            {item.origin && (
              <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[3px] text-ocean">
                <MapPin size={13} aria-hidden /> {item.origin}
              </p>
            )}
            <p className="mb-2 font-jost text-2xl font-medium text-ocean">AED {formatPrice(Number(item.price) || 0)}</p>

            <div className="my-5 h-[1px] w-12 bg-ocean/40" />

            {item.description && <p className="mb-6 text-[15px] font-light italic leading-relaxed text-navy/75">&ldquo;{item.description}&rdquo;</p>}
            <p className="mb-5 text-[13px] leading-relaxed text-navy/55">
              Our selection changes every morning with what the market brings in, so availability can change through the day.
            </p>
            {/* Kindly worded: the cleaning charge is added to the fish price */}
            <p className="mb-8 flex items-start gap-2.5 rounded-xl border border-ocean/25 bg-ocean/5 px-4 py-3 text-[13px] leading-relaxed text-navy/75">
              <Info size={16} className="mt-0.5 shrink-0 text-ocean" aria-hidden />
              <span>
                <b className="font-semibold text-navy">A gentle note:</b> to serve your fish fresh and ready to enjoy, our team carefully cleans and prepares it for you. A small cleaning charge is added to the price, and we will happily share the details when we confirm your order. Thank you for understanding.
              </span>
            </p>

            <div className="mt-auto flex flex-col gap-3 lg:flex-row">
              <Link
                href={`/fresh-catch?fish=${encodeURIComponent(item.name)}`}
                className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-navy px-4 py-4 font-jost text-[11px] font-bold uppercase tracking-[2px] text-cream no-underline transition-colors hover:bg-ocean hover:text-navy"
              >
                <CalendarDays size={16} aria-hidden /> Book
              </Link>
              <a
                href={whatsapp(`Hello, is the ${item.name}${item.origin ? ` (${item.origin})` : ""} from today's catch available?`)}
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
