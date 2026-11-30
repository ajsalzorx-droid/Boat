"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Waves } from "lucide-react";
import Link from "next/link";
import { useSection } from "@/context/ContentContext";
import type { DailyCatchItem } from "@/lib/menu-data";
import { Heading, StyledHeading } from "./ContentText";
import CatchDetail from "./CatchDetail";

// A Cloudinary photo cut to the card's shape (3:4, the interesting part kept) at a size that stays
// sharp on big screens, in the best format for the browser. Other addresses are used unchanged.
const cardPhoto = (url: string) =>
  url.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)/, "$1c_fill,ar_3:4,g_auto,w_800,f_auto,q_auto/");

// `items` = available catch, loaded on the server (src/lib/menu-data.ts) so it is in the HTML.
// A click on a fish (or Enter on its name) opens its details (CatchDetail).
export default function DailyCatch({ items: dailyCatch }: { items: DailyCatchItem[] }) {
  const c = useSection("daily_catch");
  const [viewing, setViewing] = useState<DailyCatchItem | null>(null);

  return (
    <section className="bg-cream py-32 px-8 md:px-20 overflow-hidden">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-12 md:mb-20 gap-8">
        <motion.div
          initial={{ opacity: 0, x: -30 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8 }}
        >
          <span className="inline-flex items-center gap-3 text-[10px] tracking-[5px] uppercase text-ocean font-bold mb-6">
            <Waves size={16} /> {c.fields.eyebrow}
          </span>
          <StyledHeading as="h2" choice={c.fields.title_style} className="font-playfair text-[clamp(32px,5vw,72px)] font-bold text-navy leading-none">
            <Heading c={c} emClassName="italic text-ocean" />
          </StyledHeading>
        </motion.div>
        
        <motion.div
          initial={{ opacity: 0, x: 30 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8 }}
          className="max-w-md text-left md:text-right"
        >
          <p className="text-[16px] leading-relaxed text-navy/85 font-light mb-8">
            {c.fields.body}
          </p>
          <Link href="/menu" className="group hidden md:inline-flex items-center gap-3 text-[10px] tracking-[3px] uppercase text-navy font-bold transition-colors hover:text-ocean">
            {c.fields.cta} <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
          </Link>
        </motion.div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-8 md:gap-12">
        {dailyCatch.map((item, i) => (
          <motion.article
            key={item.id ?? i}
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: i * 0.1 }}
            onClick={() => setViewing(item)}
            className={`group cursor-pointer ${i >= 4 ? "hidden md:block" : ""}`}
          >
            {/* Rounded; the photo is pinned to all four edges and cropped to fill (cover), so it
                fills the card on every browser whatever its own shape. isolate: the corners stay
                round while the photo zooms on hover (Safari) */}
            <div className="relative isolate aspect-[3/4] overflow-hidden mb-4 md:mb-8 rounded-2xl md:rounded-3xl bg-navy/5 shadow-sm">
              {item.image_url ? (
                <img src={cardPhoto(item.image_url)} alt={item.name} loading="lazy" decoding="async" className="absolute inset-0 block w-full h-full object-cover object-center transition-transform duration-1000 group-hover:scale-110" />
              ) : (
                // A fish saved without a photo: a plain tile instead of an empty src
                <div role="img" aria-label={item.name} className="absolute inset-0 flex items-center justify-center text-navy/20">
                  <Waves size={40} strokeWidth={1.25} />
                </div>
              )}
              <div className="absolute inset-0 bg-navy/10 group-hover:bg-navy/0 transition-colors duration-500"></div>
              <div className="absolute top-2 left-2 md:top-6 md:left-6 bg-white/90 backdrop-blur-md px-2.5 py-1 md:px-4 md:py-2 rounded-full">
                <span className="text-[8px] tracking-[2px] uppercase text-navy font-bold">AED {item.price}</span>
              </div>
            </div>
            <div className="flex flex-col items-center text-center px-1 md:px-4">
              <span className="text-[8px] md:text-[9px] tracking-[2px] md:tracking-[4px] uppercase text-ocean font-bold mb-2 md:mb-3">{item.origin}</span>
              <StyledHeading as="h3" choice={c.fields.catch_style} className="font-playfair text-base md:text-2xl font-bold text-navy mb-2 md:mb-4 leading-tight md:leading-normal">
                {/* the keyboard way to the details (a click anywhere on the card works too) */}
                <button type="button" className="cursor-pointer transition-colors hover:text-ocean group-hover:text-ocean focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-navy">
                  {item.name}
                </button>
              </StyledHeading>
              <p className="text-[12px] md:text-[14px] leading-relaxed text-navy/80 font-light italic line-clamp-2 md:line-clamp-none">&ldquo;{item.description}&rdquo;</p>
            </div>
          </motion.article>
        ))}
      </div>

      <CatchDetail item={viewing} onClose={() => setViewing(null)} />

      {/* Mobile only: button after the images (desktop keeps the link in the header) */}
      <div className="mt-12 flex justify-center md:hidden">
        <Link href="/menu" className="group inline-flex items-center gap-3 bg-navy text-cream rounded-lg px-8 py-4 text-[10px] whitespace-nowrap tracking-[3px] uppercase font-bold transition-colors hover:bg-ocean hover:text-navy">
          {c.fields.cta} <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
        </Link>
      </div>
    </section>
  );
}
