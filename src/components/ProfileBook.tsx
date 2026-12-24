import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import FlipBook from "@/components/FlipBook";
import { BROCHURE_RATIO, BrochureBackdrop } from "@/components/Brochure";
import { cdn } from "@/lib/cdn";
import { PROFILE_PAGES as pages, type TextLayout } from "@/data/profile-book";

// The printed BOAT PROFILE-26 brochure as a flipbook, page for page, like the Heyzine version.
// Each page is the PDF page rendered to an image (images/profile/pages/pNN.webp on Cloudinary), so the
// design is exactly the brochure's. Text pages use the page rendered without its text
// (pNN-bg.webp) with the text set over it in HTML, larger than the print so it reads on screen.
// Other pages keep their text as hidden HTML for Google and screen readers. Links are laid over
// the QR codes and contact details.

export default function ProfileBook() {
  // Standalone viewer, like a Heyzine flipbook: light grey backdrop, slim top bar, the book filling the screen
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-white text-navy">
      <BrochureBackdrop />

      <header className="relative z-10 flex h-16 short:h-11 shrink-0 items-center justify-between gap-4 px-4 md:px-8">
        <Link href="/" aria-label="Boat Seafood home" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cdn("/logo.webp")} alt="BOAT Seafood Restaurant" className="h-12 short:h-8 w-auto" />
        </Link>
        <p className="min-w-0 truncate text-center text-[10px] font-bold uppercase tracking-[4px] text-navy/70 md:text-xs">Company Profile</p>
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 rounded-full bg-white/85 px-3 py-2 text-[10px] font-bold uppercase tracking-[2px] text-navy shadow-sm transition-colors hover:bg-white md:px-4"
        >
          <span className="hidden sm:inline">Visit website</span>
          <ArrowUpRight size={16} aria-hidden="true" />
          <span className="sr-only sm:hidden">Visit website</span>
        </Link>
      </header>

      <main className="relative flex flex-1 flex-col justify-center px-4 pb-6 short:px-2 short:pb-2 md:px-16">
        <FlipBook label="BOAT Seafood Restaurant profile" titles={pages.map((p) => p.title)} pageRatio={BROCHURE_RATIO} theme="light" pdfUrl="/boat-seafood-company-profile.pdf" searchUrl="/api/profile-book/search">
          {pages.map((p, i) => (
            <section
              key={i}
              className="flip-page bg-white"
              data-density={p.hard ? "hard" : "soft"}
              aria-label={`Page ${i + 1}: ${p.title}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.image ?? cdn(`/images/profile/pages/p${String(i + 1).padStart(2, "0")}${p.layout ? "-bg" : ""}.webp`)}
                alt={p.layout ? "" : p.alt}
                loading={i < 4 ? "eager" : "lazy"}
                draggable={false}
                className="absolute inset-0 h-full w-full select-none object-cover"
              />
              {p.layout ? <PageText layout={p.layout}>{p.text}</PageText> : p.text && <div className="sr-only">{p.text}</div>}
              {p.links?.map((l) => (
                <a
                  key={l.href + l.x}
                  href={l.href}
                  aria-label={l.label}
                  title={l.label}
                  {...(l.href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}
                  className="absolute block rounded-[0.3cqw] transition-colors hover:bg-white/15"
                  style={{
                    left: `${(l.x / 1418) * 100}%`,
                    top: `${(l.y / 840) * 100}%`,
                    width: `${(l.w / 1418) * 100}%`,
                    height: `${(l.h / 840) * 100}%`,
                  }}
                />
              ))}
            </section>
          ))}
        </FlipBook>
      </main>
    </div>
  );
}

// A text page's text over its text-free background (artwork positions, larger type)
function PageText({ layout, children }: { layout: TextLayout; children: ReactNode }) {
  return (
    <>
      {/* "boatseafood.com" beside the round badge, top right */}
      <span className="pdf-url absolute right-[14.1cqw] top-[8.1cqw] -translate-y-1/2 text-[1.35cqw]">boatseafood.com</span>
      <div
        className={`pdf-text absolute ${layout.dense ? "pdf-dense" : ""} ${layout.centered ? "inset-x-0 text-center" : "left-[24.5cqw] right-[9cqw]"}`}
        style={{ top: `${layout.top}cqw`, "--fs": layout.dense ? "1.45cqw" : "1.62cqw" } as CSSProperties}
      >
        {layout.brand && <p className={`pdf-brand ${layout.centered ? "text-[1.4em]" : ""}`}>BOAT SEAFOOD RESTAURANT</p>}
        {children}
      </div>
    </>
  );
}
