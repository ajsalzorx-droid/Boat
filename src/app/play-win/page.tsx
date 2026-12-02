import type { Metadata } from "next";
import { Construction, Fish, Gift, ReceiptText, Smartphone, Trophy, Waves } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import {
  chancesText,
  CLAIM_CHANCES,
  CLAIM_VALID_HOURS,
  DISCOUNT_TIERS,
  discountFor,
  formatPercent,
  GAME_IN_TESTING,
  GAME_TESTING_TEXT,
  GAME_TESTING_TITLE,
  MAX_DISCOUNT_PERCENT,
  MIN_FISH,
} from "@/lib/game-claims";
import { cdn } from "@/lib/cdn";
import { pageMetadata } from "@/lib/seo-data";
import { FALLBACK_SHARE_IMAGE } from "@/lib/seo";
import PlayButton from "./PlayButton";
import ClaimReward from "./ClaimReward";

// Play & Win (the navbar): what Catbo Racing gives, and the Play button that opens it. Every number
// comes from the game's own rule (src/lib/game-claims.ts), so this page always matches the game.

// Title, description, canonical and share image from the SEO Studio (src/lib/seo.ts: /play-win);
// the share image is the gaming Catbo unless the Studio sets another
export async function generateMetadata(): Promise<Metadata> {
  const meta = await pageMetadata("/play-win");
  const shared = (meta.openGraph?.images as { url?: string }[] | undefined)?.[0]?.url;
  if (shared && shared !== FALLBACK_SHARE_IMAGE.url) return meta; // an image set in the SEO Studio
  const image = { url: cdn("/c_pad,w_1200,h_630,b_rgb:0b2a45,q_auto/catbo/catbo-gamer.jpg"), width: 1200, height: 630, alt: "Catbo playing Catbo Racing" };
  return { ...meta, openGraph: { ...meta.openGraph, images: [image] }, twitter: { ...meta.twitter, images: [image.url] } };
}

const TOP = DISCOUNT_TIERS[0].fish;
// The reward ladder: the first step, a few between, and the top
const LADDER = [...new Set([MIN_FISH, Math.round(MIN_FISH + (TOP - MIN_FISH) * 0.25), Math.round((MIN_FISH + TOP) / 2), Math.round(MIN_FISH + (TOP - MIN_FISH) * 0.75), TOP])];

export default function PlayWinPage() {
  return (
    <>
      <Navbar />
      <main className="bg-[#F7F3EA] text-navy">
        {/* The way in: what you win, and Play */}
        <section className="relative overflow-hidden bg-gradient-to-br from-ink via-navy to-[#0b4a6b] px-6 pt-[130px] pb-20 md:pt-[190px] md:pb-28 text-cream">
          <Waves aria-hidden className="pointer-events-none absolute -left-10 bottom-6 h-40 w-40 text-white/5" />
          <Waves aria-hidden className="pointer-events-none absolute -right-8 top-32 h-56 w-56 text-white/5" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 md:grid-cols-[1.15fr_0.85fr]">
            <div className="text-center md:text-left">
              <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#C49A3C]/50 px-4 py-1.5 text-[10px] font-bold uppercase tracking-[3px] text-[#C49A3C]">
                <Trophy size={13} aria-hidden /> Catbo Racing
              </span>
              <h1 className="font-playfair text-[clamp(35px,7vw,84px)] font-bold leading-[0.95]">
                Play &amp; <span className="italic text-[#C49A3C]">Win</span>
              </h1>
              <p className="mx-auto mt-6 max-w-xl text-[17px] font-light leading-relaxed text-cream/80 md:mx-0">
                Ride the waves with Catbo, our ship&rsquo;s cat. Catch fish, dodge the gulls, and win up to{" "}
                <b className="font-semibold text-[#C49A3C]">{MAX_DISCOUNT_PERCENT}% off</b> your bill.
              </p>
              <div className="mt-9 flex flex-col items-center gap-4 sm:flex-row md:justify-start">
                <PlayButton />
                <span className="text-[12px] text-cream/55">Free to play · {chancesText()} for a discount</span>
              </div>
              {GAME_IN_TESTING && (
                <div role="note" className="mx-auto mt-7 flex max-w-xl items-start gap-3 rounded-2xl border border-amber-300/40 bg-amber-300/10 px-4 py-3.5 text-left md:mx-0">
                  <Construction size={20} className="mt-0.5 shrink-0 text-amber-300" aria-hidden />
                  <div>
                    <p className="text-[14px] font-bold text-cream">{GAME_TESTING_TITLE}</p>
                    <p className="mt-0.5 text-[13px] leading-snug text-cream/75">{GAME_TESTING_TEXT}</p>
                  </div>
                </div>
              )}
            </div>
            <div className="relative mx-auto w-56 sm:w-72 md:w-full md:max-w-sm" aria-hidden>
              <div className="absolute inset-6 rounded-full bg-[#C49A3C]/25 blur-3xl" />
              {/* Catbo with a game controller: straight from Cloudinary at the size shown (catbo/catbo-gamer, transparent) */}
              {/* eslint-disable-next-line @next/next/no-img-element -- a Cloudinary image, sized by its own URL */}
              <img src={cdn("/c_limit,w_720,f_auto,q_auto/catbo/catbo-gamer.webp")} alt="" width={720} height={802} fetchPriority="high" className="relative h-auto w-full drop-shadow-2xl" />
            </div>
          </div>
        </section>

        {/* This phone's discount, and "Claim" with the game code and bill number */}
        <ClaimReward />

        {/* The rewards */}
        <section aria-labelledby="rewards-title" className="px-6 py-20 md:py-28">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 text-center">
              <span className="mb-3 block text-[10px] font-bold uppercase tracking-[4px] text-ocean">The rewards</span>
              <h2 id="rewards-title" className="font-playfair text-4xl md:text-5xl font-bold">More fish, bigger discount</h2>
              <p className="mx-auto mt-4 max-w-xl text-[15px] text-navy/65">
                Catch at least {MIN_FISH} fish in one race for {formatPercent(discountFor(MIN_FISH))}% off. Every extra fish counts, up to {MAX_DISCOUNT_PERCENT}% at {TOP} fish.
              </p>
            </div>
            <ol className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {LADDER.map((fish, i) => {
                const top = fish >= TOP;
                return (
                  <li
                    key={fish}
                    className={`relative flex flex-col items-center rounded-2xl border px-4 py-7 text-center shadow-sm transition-transform hover:-translate-y-1 ${
                      top ? "col-span-2 sm:col-span-1 border-[#C49A3C] bg-navy text-cream" : "border-navy/10 bg-white"
                    }`}
                  >
                    {top && (
                      <span className="absolute -top-3 rounded-full bg-[#C49A3C] px-3 py-1 text-[9px] font-bold uppercase tracking-[2px] text-navy">Top reward</span>
                    )}
                    <span className={`mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[2px] ${top ? "text-cream/60" : "text-navy/45"}`}>
                      <Fish size={14} aria-hidden /> {top ? `${fish}+ fish` : `${fish} fish`}
                    </span>
                    <span className={`font-playfair text-5xl font-bold leading-none ${top ? "text-[#C49A3C]" : i === 0 ? "text-ocean" : "text-navy"}`}>
                      {formatPercent(discountFor(fish))}%
                    </span>
                    <span className={`mt-2 text-[12px] ${top ? "text-cream/60" : "text-navy/50"}`}>off your bill</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="how-title" className="bg-white px-6 py-20 md:py-24">
          <div className="mx-auto max-w-6xl">
            <h2 id="how-title" className="mb-12 text-center font-playfair text-4xl font-bold">How it works</h2>
            <ol className="grid gap-6 md:grid-cols-3">
              {[
                {
                  icon: Smartphone,
                  title: "Register",
                  text: "Enter your name and WhatsApp number in the game. We send a code to check it is yours.",
                },
                {
                  icon: Fish,
                  title: "Race",
                  text: `You get ${CLAIM_CHANCES === 1 ? "1 race" : `${CLAIM_CHANCES} races`} a day. Catch as many fish as you can, then choose which score to use.`,
                },
                {
                  icon: ReceiptText,
                  title: "Save on your bill",
                  text: `Within ${CLAIM_VALID_HOURS} hours, press Claim on this page with your game code and bill number. We take the discount off your bill and confirm it on WhatsApp.`,
                },
              ].map((step, i) => (
                <li key={step.title} className="relative rounded-2xl border border-navy/10 bg-[#F7F3EA] p-7">
                  <span className="absolute right-6 top-5 font-playfair text-5xl font-bold text-navy/10">{String(i + 1).padStart(2, "0")}</span>
                  <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-navy text-[#C49A3C]">
                    <step.icon size={22} aria-hidden />
                  </span>
                  <h3 className="mb-2 font-playfair text-2xl font-bold">{step.title}</h3>
                  <p className="text-[15px] leading-relaxed text-navy/70">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* The fine print, then Play again */}
        <section className="px-4 sm:px-6 py-20">
          <div className="mx-auto max-w-3xl rounded-3xl bg-navy px-4 py-12 text-center text-cream sm:px-12">
            <Gift size={34} className="mx-auto mb-4 text-[#C49A3C]" aria-hidden />
            <h2 className="mb-5 font-playfair text-3xl md:text-4xl font-bold">Ready to race?</h2>
            <ul className="mx-auto mb-9 max-w-xl space-y-2 text-left text-[14px] text-cream/75">
              <li>• One discount per bill: a group uses one person&rsquo;s code.</li>
              <li>• {chancesText()} per phone number; your best score counts until you choose one.</li>
              <li>• The code is valid for {CLAIM_VALID_HOURS} hours and can be used once.</li>
              <li>• Just for fun? Play free any time, no number needed.</li>
            </ul>
            <PlayButton label="Play Catbo Racing" />
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
