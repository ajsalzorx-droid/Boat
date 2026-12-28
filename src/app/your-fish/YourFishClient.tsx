"use client";

import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { motion } from "framer-motion";
import Link from "next/link";
import Image from "next/image";
import { useSection } from "@/context/ContentContext";
import { Heading, StyledHeading } from "@/components/ContentText";
import StyleDetail, { type CookingStyle } from "@/components/StyleDetail";
import ProcessingCharges from "@/components/ProcessingCharges";
import { useState } from "react";
import { scrollPageTo } from "@/components/SmoothScroll";
import { whatsapp } from "@/lib/whatsapp";
import type { CookingStyleItem } from "@/lib/menu-data";

// Preparation styles shown before "Show More"
const STYLES_FIRST = 4;

// A style's processing charge as typed in the content ("25", "AED 25") -> "AED 25/kg"; "" when none
const chargeOf = (v: string | undefined) => {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  return n > 0 ? `AED ${Number.isInteger(n) ? n : n.toFixed(2)}/kg` : "";
};

// ─── Data ────────────────────────────────────────────────────────────────────
// Text, photos and lists come from the SEO Studio; the icons stay fixed by position.

const featureIcons = [
  {
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M12 22C6.48 22 2 17.52 2 12S6.48 2 12 2s10 4.48 10 10-4.48 10-10 10z" />
        <path d="M8 12l3 3 5-5" />
      </svg>
    ),
  },
  {
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M12 2l2 7h7l-5.5 4 2 7L12 16l-5.5 4 2-7L3 9h7z" />
      </svg>
    ),
  },
  {
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
        <path d="M9 22V12h6v10" />
      </svg>
    ),
  },
];

// ─── Animation helpers ────────────────────────────────────────────────────────
const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 28 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.75, delay, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
});

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function YourFishClient({ cookingStyles }: { cookingStyles: CookingStyleItem[] }) {
  const heroSection = useSection("fish_hero");
  const hero = heroSection.fields;
  const how = useSection("fish_steps");
  const story = useSection("fish_story");
  const stylesSection = useSection("fish_styles");
  // Admin -> Fresh Catch -> Cooking Styles; the older Preparation Styles list (SEO Studio) only while none are added
  const styles: Record<string, string>[] = cookingStyles.length
    ? cookingStyles.map((c) => ({ title: c.name, description: c.description ?? "", image: c.image_url, alt: `${c.name} fish prepared at Boat Seafood Restaurant, Dubai`, charge: c.charge == null ? "" : String(c.charge), cuisine: c.cuisine ?? "", ingredients: c.ingredients ?? "" }))
    : stylesSection.items;
  const [showAllStyles, setShowAllStyles] = useState(false);
  const [viewingStyle, setViewingStyle] = useState<CookingStyle | null>(null);
  const [showCharges, setShowCharges] = useState(false); // the Preparation Charges card

  const steps = how.items.map((step, i) => ({
    title: step.title,
    description: step.description,
    image: step.image,
    alt: step.alt,
    number: String(i + 1).padStart(2, "0"),
  }));
  const features = [story.fields.feature1, story.fields.feature2, story.fields.feature3].map((label, i) => ({
    label,
    icon: featureIcons[i].icon,
  }));

  return (
    <>
      <Navbar />
      <main className="bg-[#F7F3EA] overflow-x-hidden">

        {/* ══════════════════════════════════════════════════════════
            1. HERO
        ══════════════════════════════════════════════════════════ */}
        <section className="relative min-h-screen flex items-center">
          {/* From lg: cream left, photo right. Below lg the hero's right half would be a tall,
              narrow slot — the photo is wide, so a cover crop there can hold the fish or the
              fishmonger but never both. Phones and tablets get the photo whole instead, as a band
              above the text (further down). */}
          <div className="absolute inset-0 hidden lg:grid lg:grid-cols-2">
            <div className="bg-[#F7F3EA]" />
            <div className="relative overflow-hidden">
              <Image
                src={hero.image}
                alt={hero.image_alt}
                fill
                // 30% keeps the fish and the fishmonger in frame and off the cream blend
                className="object-cover object-[30%_center]"
                priority
                // The crop is driven by the hero's height, not its width (a wide photo in a tall
                // box), so this asks for about viewport-height x 1.4 of image: ~1280px. Below lg
                // the element is display:none but still loads, so ask for the smallest file there.
                sizes="(min-width: 1024px) 1280px, 1px"
              />
              {/* left-edge blend */}
              <div className="absolute inset-y-0 left-0 w-32 bg-gradient-to-r from-[#F7F3EA] to-transparent" />
            </div>
          </div>

          {/* Content */}
          {/* At lg the hero splits in two but half a 1024 screen is narrower than this column, so
              the text is held in until xl, where it fits the cream half again */}
          <div className="relative z-10 w-full px-8 md:px-20 lg:px-14 xl:px-20 pt-40 pb-28">
            {/* Below lg: the whole photo, full width, above the text — the fishmonger and his
                catch both in frame, which no crop of a tall slot can manage */}
            {/* The photo, heading and intro are visible from the first paint (they only slide up), as on
                the homepage: hidden until JavaScript ran, they showed seconds later on a phone */}
            <motion.div
              initial={{ y: 16 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.8 }}
              className="lg:hidden -mx-8 md:-mx-20 -mt-20 mb-11 overflow-hidden"
            >
              <Image
                src={hero.image}
                alt={hero.image_alt}
                width={1847}
                height={1310}
                priority
                className="w-full h-auto"
                // Hidden from lg, where the background photo above takes over
                sizes="(min-width: 1024px) 1px, 100vw"
              />
            </motion.div>

            <div className="max-w-[580px] lg:max-w-[430px] xl:max-w-[580px]">
              {/* Eyebrow */}
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.7 }}
                className="flex items-center gap-3 mb-7"
              >
                <span className="w-10 h-[1.5px] bg-[#C89B4B]" />
                <span className="font-jost text-[10px] tracking-[5px] uppercase text-[#C89B4B] font-semibold">
                  {hero.eyebrow}
                </span>
              </motion.div>

              {/* Headline */}
              <motion.div initial={{ y: 24 }} animate={{ y: 0 }} transition={{ duration: 0.85, delay: 0.1 }}>
                <StyledHeading
                  as="h1"
                  choice={heroSection.fields.title_style}
                  className="font-playfair text-[clamp(27px,5vw,66px)] font-semibold text-[#0E2A47] leading-[1.1] mb-7"
                >
                  <Heading c={heroSection} emClassName="text-[#C89B4B] not-italic font-normal" />
                </StyledHeading>
              </motion.div>

              {/* Body */}
              <motion.p
                initial={{ y: 18 }}
                animate={{ y: 0 }}
                transition={{ duration: 0.75, delay: 0.25 }}
                className="font-jost text-[15px] text-[#0E2A47]/65 leading-[1.8] font-light mb-10 max-w-[480px]"
              >
                {hero.body}
              </motion.p>

              {/* CTA buttons */}
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.38 }}
                className="flex flex-wrap gap-4 mb-12"
              >
                {/* Talk to Us: a WhatsApp chat with the restaurant (number from .env.local, src/lib/whatsapp.ts) */}
                <a
                  href={whatsapp("Hi Boat Seafood, I'd like to bring my fish for you to prepare.")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-flex items-center gap-2.5 bg-[#0E2A47] text-white font-jost text-[11px] font-semibold tracking-[3px] uppercase px-9 py-4 max-md:whitespace-nowrap max-md:px-6 rounded-lg transition-all duration-300 hover:bg-[#C89B4B] hover:shadow-lg hover:shadow-[#C89B4B]/25 hover:-translate-y-0.5"
                >
                  Talk to Us
                  <svg className="w-4 h-4 transition-transform group-hover:translate-x-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
                </a>
                <a
                  href="#styles"
                  className="inline-flex items-center gap-2 border-2 border-[#0E2A47]/20 text-[#0E2A47] font-jost text-[11px] font-semibold tracking-[3px] uppercase px-9 py-4 max-md:whitespace-nowrap max-md:px-6 rounded-lg transition-all duration-300 hover:border-[#C89B4B] hover:text-[#C89B4B] hover:-translate-y-0.5"
                >
                  {hero.cta2}
                </a>
              </motion.div>

              {/* Trust pills */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.7, delay: 0.55 }}
                className="flex flex-wrap gap-3"
              >
                {[hero.pill1, hero.pill2, hero.pill3].filter(Boolean).map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-2 bg-white/70 backdrop-blur-sm border border-[#C89B4B]/20 text-[#0E2A47]/70 font-jost text-[11px] tracking-[1px] px-4 py-2 rounded-full"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C89B4B]" />
                    {t}
                  </span>
                ))}
              </motion.div>
            </div>

            {/* Floating badge — right side (desktop only) */}
            <motion.div
              initial={{ opacity: 0, scale: 0.85, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.6 }}
              className="hidden lg:block absolute right-24 bottom-24 z-20"
            >
              <div className="bg-[#0E2A47] text-white rounded-2xl px-7 py-5 shadow-2xl shadow-[#0E2A47]/30 max-w-[220px] text-center border border-[#C89B4B]/20">
                <div className="w-10 h-10 rounded-full bg-[#C89B4B]/15 border border-[#C89B4B]/30 flex items-center justify-center mx-auto mb-3">
                  <svg className="w-5 h-5 text-[#C89B4B]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" />
                    <path d="M8 12l3 3 5-5" />
                  </svg>
                </div>
                <p className="font-playfair text-sm font-medium text-white leading-snug">
                  {hero.badge}
                </p>
              </div>
            </motion.div>
          </div>
        </section>


        {/* ══════════════════════════════════════════════════════════
            PREPARATION STYLES: how the chefs can cook the catch (Fried, Grilled, Tawa...),
            edited in Admin -> Content -> Your Fish -> Preparation Styles
        ══════════════════════════════════════════════════════════ */}
        <section id="styles" className="bg-[#F7F3EA] py-28 px-8 md:px-20">
          <div>
            <motion.div {...fadeUp()} className="text-center mb-20">
              <div className="flex items-center justify-center gap-4 mb-5">
                <span className="w-14 h-[1px] bg-[#C89B4B]/50" />
                <span className="font-cormorant italic text-[#C89B4B] text-2xl tracking-wide">
                  {stylesSection.fields.eyebrow}
                </span>
                <span className="w-14 h-[1px] bg-[#C89B4B]/50" />
              </div>
              <StyledHeading as="h2" choice={stylesSection.fields.title_style} className="font-playfair text-[clamp(22px,4vw,50px)] font-semibold text-[#0E2A47] mb-5">
                {stylesSection.fields.title}
              </StyledHeading>
              <p className="font-jost text-[14.5px] text-[#0E2A47]/55 font-light max-w-lg mx-auto leading-relaxed">
                {stylesSection.fields.body}
              </p>
              {/* The preparation charges card (like the printed price list: src/lib/preparation-charges.ts) */}
              <button
                type="button"
                onClick={() => setShowCharges(true)}
                className="mt-8 inline-flex items-center gap-2 border-2 border-[#0E2A47]/20 text-[#0E2A47] font-jost text-[11px] font-semibold tracking-[3px] uppercase px-9 py-4 max-md:px-6 rounded-lg transition-all duration-300 hover:border-[#C89B4B] hover:text-[#C89B4B] hover:-translate-y-0.5"
              >
                Preparation Charges
              </button>
            </motion.div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5 mb-14">
              {/* All styles are in the HTML (search engines read them); past the first few they are only hidden until Show More */}
              {styles.map((s, i) => (
                <motion.article
                  key={i}
                  {...fadeUp((i % STYLES_FIRST) * 0.07)}
                  onClick={() => setViewingStyle({ title: s.title ?? "", description: s.description ?? "", image: s.image ?? "", alt: s.alt, charge: chargeOf(s.charge), cuisine: s.cuisine ?? "", ingredients: s.ingredients ?? "" })}
                  className={`group bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-2 transition-all duration-500 cursor-pointer ${!showAllStyles && i >= STYLES_FIRST ? "hidden" : ""}`}
                >
                  <div className="relative aspect-square overflow-hidden bg-[#0E2A47]/5">
                    {s.image && (
                      <Image
                        src={s.image}
                        alt={s.alt || s.title}
                        fill
                        className="object-cover transition-transform duration-700 group-hover:scale-110"
                        sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                      />
                    )}
                    <div className="absolute inset-0 bg-[#0E2A47]/0 group-hover:bg-[#0E2A47]/20 transition-colors duration-500" />
                    {/* Processing charge (Admin -> Content -> Preparation Styles), like the catch cards' price */}
                    {chargeOf(s.charge) && (
                      <div className="absolute top-2 left-2 md:top-4 md:left-4 bg-white/90 backdrop-blur-md px-2.5 py-1 md:px-3.5 md:py-1.5 rounded-full shadow-sm">
                        <span className="font-jost text-[8px] md:text-[9px] tracking-[1.5px] md:tracking-[2px] uppercase text-[#0E2A47] font-bold whitespace-nowrap">
                          <span className="hidden sm:inline">Processing </span>{chargeOf(s.charge)}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="px-4 py-4">
                    <StyledHeading as="h3" choice={stylesSection.fields.item_title_style} className="font-playfair text-[15px] font-semibold text-[#0E2A47] mb-1">
                      {/* the keyboard way to the details (a click anywhere on the card works too) */}
                      <button type="button" className="cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-navy">
                        {s.title}
                      </button>
                    </StyledHeading>
                    <p className="font-jost text-[11.5px] text-[#0E2A47]/50 font-light leading-relaxed">
                      {s.description}
                    </p>
                  </div>
                  <div className="h-[2px] w-0 group-hover:w-full bg-[#C89B4B] transition-all duration-500 mx-auto" />
                </motion.article>
              ))}
            </div>

            {/* Show More: the rest of the styles open here (the page stays put; no link away) */}
            {styles.length > STYLES_FIRST && (
              <motion.div {...fadeUp(0.2)} className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    // Show Less: back up to the top of the styles (under the fixed navbar), so
                    // the page doesn't stay down where the extra cards were
                    if (showAllStyles) {
                      const top = document.getElementById("styles")?.getBoundingClientRect().top;
                      if (top !== undefined) scrollPageTo(top + window.scrollY - 90);
                    }
                    setShowAllStyles((v) => !v);
                  }}
                  aria-expanded={showAllStyles}
                  className="group inline-flex items-center gap-3 bg-[#0E2A47] text-white font-jost text-[11px] font-semibold tracking-[3px] uppercase px-10 py-4 max-md:whitespace-nowrap max-md:px-7 rounded-lg transition-all duration-300 hover:bg-[#C89B4B] hover:shadow-lg hover:shadow-[#C89B4B]/25 hover:-translate-y-0.5"
                >
                  {showAllStyles ? "Show Less" : "Show More"}
                  <svg className={`w-4 h-4 transition-transform ${showAllStyles ? "rotate-180" : "group-hover:translate-y-0.5"}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6" /></svg>
                </button>
              </motion.div>
            )}
          </div>
          <ProcessingCharges
            open={showCharges}
            note={{ title: stylesSection.fields.table_note_title, text: stylesSection.fields.table_note }}
            onClose={() => setShowCharges(false)}
          />
          <StyleDetail style={viewingStyle} note={{ title: stylesSection.fields.table_note_title, text: stylesSection.fields.table_note }} onClose={() => setViewingStyle(null)} />
        </section>

        {/* ══════════════════════════════════════════════════════════
            2. HOW IT WORKS
        ══════════════════════════════════════════════════════════ */}
        <section className="bg-white py-28 px-8 md:px-20">
          <div>
            {/* Section header */}
            <motion.div {...fadeUp()} className="text-center mb-20">
              <span className="font-jost text-[10px] tracking-[5px] uppercase text-[#C89B4B] font-semibold block mb-4">
                {how.fields.eyebrow}
              </span>
              <StyledHeading as="h2" choice={how.fields.title_style} className="font-playfair text-[clamp(22px,4vw,52px)] font-semibold text-[#0E2A47] mb-5">
                {how.fields.title}
              </StyledHeading>
              <p className="font-jost text-[15px] text-[#0E2A47]/55 font-light max-w-md mx-auto leading-relaxed">
                {how.fields.body}
              </p>
            </motion.div>

            {/* 3 step cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {steps.map((step, i) => (
                <motion.article
                  key={i}
                  {...fadeUp(i * 0.12)}
                  className="group relative bg-[#F7F3EA] rounded-3xl overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-2 transition-all duration-500"
                >
                  {/* Image */}
                  <div className="relative aspect-[4/3] overflow-hidden">
                    <Image
                      src={step.image}
                      alt={step.alt || step.title}
                      fill
                      className="object-cover transition-transform duration-700 group-hover:scale-105"
                      sizes="(max-width: 768px) 100vw, 33vw"
                    />
                    {/* Number badge */}
                    <div className="absolute top-5 left-5 w-10 h-10 bg-[#0E2A47] rounded-full flex items-center justify-center shadow-lg">
                      <span className="font-jost text-[11px] font-bold text-[#C89B4B] tracking-widest">{step.number}</span>
                    </div>
                  </div>
                  {/* Text */}
                  <div className="p-7">
                    <StyledHeading as="h3" choice={how.fields.item_title_style} className="font-playfair text-xl font-semibold text-[#0E2A47] mb-3 leading-snug">
                      {step.title}
                    </StyledHeading>
                    <p className="font-jost text-[13.5px] text-[#0E2A47]/60 leading-relaxed font-light">
                      {step.description}
                    </p>
                  </div>
                  {/* Gold accent bottom bar on hover */}
                  <div className="absolute bottom-0 left-0 w-0 h-[3px] bg-[#C89B4B] group-hover:w-full transition-all duration-500 rounded-b-3xl" />
                </motion.article>
              ))}
            </div>
          </div>
        </section>

        {/* ══════════════════════════════════════════════════════════
            4. EXPERIENCE / STORY SECTION
        ══════════════════════════════════════════════════════════ */}
        <section className="bg-white py-28 px-8 md:px-20">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-16 items-center">
            {/* Left: text */}
            <motion.div {...fadeUp()}>
              <span className="font-jost text-[10px] tracking-[5px] uppercase text-[#C89B4B] font-semibold block mb-5">
                {story.fields.eyebrow}
              </span>
              <StyledHeading as="h2" choice={story.fields.title_style} className="font-playfair text-[clamp(22px,3.5vw,46px)] font-semibold text-[#0E2A47] leading-[1.2] mb-7">
                <Heading c={story} emClassName="italic font-normal" />
              </StyledHeading>
              <p className="font-jost text-[15px] text-[#0E2A47]/60 leading-[1.85] font-light mb-10">
                {story.fields.body}
              </p>

              {/* Feature list */}
              <ul className="space-y-5 mb-10">
                {features.map((f, i) => (
                  <motion.li
                    key={i}
                    {...fadeUp(0.1 + i * 0.1)}
                    className="flex items-center gap-4"
                  >
                    <div className="w-10 h-10 rounded-full bg-[#F7F3EA] border border-[#C89B4B]/20 flex items-center justify-center text-[#C89B4B] shrink-0">
                      {f.icon}
                    </div>
                    <span className="font-jost text-[14px] font-medium text-[#0E2A47]">
                      {f.label}
                    </span>
                  </motion.li>
                ))}
              </ul>

              {/* Closing line */}
              <div className="border-l-2 border-[#C89B4B] pl-5">
                <p className="font-cormorant italic text-[22px] text-[#0E2A47] leading-snug">
                  {story.fields.closing}{" "}
                  <span className="text-[#C89B4B]">{story.fields.closing_highlight}</span>
                </p>
              </div>
            </motion.div>

            {/* Right: image */}
            <motion.div
              {...fadeUp(0.15)}
              className="relative"
            >
              <div className="relative aspect-[4/5] rounded-3xl overflow-hidden shadow-2xl">
                <Image
                  src={story.fields.image}
                  alt={story.fields.image_alt}
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 50vw"
                />
                {/* Overlay badge */}
                <div className="absolute bottom-6 left-6 right-6 bg-[#0E2A47]/85 backdrop-blur-md rounded-2xl p-5 border border-[#C89B4B]/20">
                  <p className="font-jost text-[10px] tracking-[3px] uppercase text-[#C89B4B] mb-1">
                    {story.fields.badge_label}
                  </p>
                  <p className="font-playfair text-white text-[15px] italic">
                    &ldquo;{story.fields.badge_quote}&rdquo;
                  </p>
                </div>
              </div>
              {/* Decorative gold ring */}
              <div className="absolute -bottom-6 -right-6 w-32 h-32 rounded-full border-2 border-[#C89B4B]/20 -z-10 hidden md:block" />
              <div className="absolute -top-6 -left-6 w-20 h-20 rounded-full border border-[#C89B4B]/15 -z-10 hidden md:block" />
            </motion.div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
