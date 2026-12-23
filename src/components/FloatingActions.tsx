"use client";

import { cdn } from "@/lib/cdn";
import { Gamepad2, Home } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { useCart } from "@/context/CartContext";
import { useSection } from "@/context/ContentContext";
import dynamic from "next/dynamic";
import { GAME_EVENT, REWARDS_HREF, setGameReady } from "@/lib/play-game";
import CatFishGrab from "@/components/CatFishGrab";
import GameInProgress from "@/components/catbo-race/GameInProgress";
import PageLoader from "@/components/PageLoader";

// Catbo Racing, opened from the peeking cat: its code and pictures load only when it is opened
// While that code downloads, the loading screen shows (the first open on a slow phone took a while)
const CatboRace = dynamic(() => import("@/components/catbo-race/CatboRace"), {
  ssr: false,
  loading: () => <PageLoader label="Loading the game" />,
});

// MenuIcon-02 split in two layers: the plate (circle, fork, knife) and the fish Catbo steals
const FISH_SRC = cdn("/MenuIcon-fish.webp");

const MenuIcon = ({ size = 24, alt, fishGone }: { size?: number; alt: string; fishGone: boolean }) => (
  <span className="relative block w-full h-full">
    <Image
      src={cdn("/MenuIcon-plate.webp")}
      alt={alt}
      width={size}
      height={size}
      className="w-full h-full object-cover"
    />
    {/* Gone at once when taken, then slowly back */}
    <Image
      src={FISH_SRC}
      alt=""
      aria-hidden
      width={size}
      height={size}
      className={`absolute inset-0 w-full h-full object-cover transition-[opacity,transform] ${
        fishGone ? "opacity-0 scale-50 duration-0" : "opacity-100 scale-100 duration-[1500ms] ease-out"
      }`}
    />
  </span>
);

// Catbo on the YouTube play button (421 x 560): the restaurant's channel
const YOUTUBE_CATBO = "/images/catbo-youtube.webp";

// youtubeUrl: the restaurant's YouTube channel (SEO Studio -> Business info -> YouTube; none = no button)
export default function FloatingActions({ youtubeUrl }: { youtubeUrl?: string }) {
  const [fishGone, setFishGone] = useState(false);
  const [racing, setRacing] = useState(false);
  const menuRef = useRef<HTMLAnchorElement>(null);

  // The game QR code (boatseafood.com/game -> /?play=game) opens Catbo Racing straight away. The
  // "?play=game" is then taken off the address, so a reload or a shared link is the plain homepage
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("play") !== "game") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser, after the first render
    setRacing(true);
    url.searchParams.delete("play");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
  const pathname = usePathname();
  const { cartCount, atTable } = useCart();
  // Button names, alt text and WhatsApp link are edited in the SEO Studio (Header & Footer)
  const f = useSection("floating").fields;
  const isMenuPage = pathname === "/menu";
  // Customer shortcuts (and Catbo) are never shown on staff screens: they cover the controls
  const isStaffPage =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/kitchen") ||
    pathname.startsWith("/reception") ||
    pathname.startsWith("/weight-taker") ||
    pathname.startsWith("/seo");
  // Not on the SEO Studio itself (they would cover the editor); its live preview still shows them.
  // Also not on the standalone flipbook viewer, or the booking page (only the form shows there)
  const hidden =
    isStaffPage || pathname === "/profile" || pathname === "/menu-book" || pathname === "/book" || pathname === "/360-view" || pathname === "/get-otp";
  // On the fresh catch order form they cover the fields on a phone (upright or on its side): hidden
  // there, shown on bigger screens. Catbo stays away by himself while the menu button is not shown
  const phoneHidden = pathname === "/fresh-catch" ? "max-md:hidden short:hidden" : "";
  // The links page has WhatsApp, YouTube and Play & Win in its own icon row at the bottom
  // (src/app/links/page.tsx): only the menu button floats there
  const menuOnly = pathname === "/links";

  // "Play & Win" in the navbar opens the game here (src/lib/play-game.ts); on a page without it, the
  // link goes to the homepage with ?play=game instead
  useEffect(() => {
    if (hidden) return;
    setGameReady(true);
    const open = () => setRacing(true);
    // Arrived here from a page without the game ("Play & Win" there goes to /?play=game): open it
    const url = new URL(window.location.href);
    if (url.searchParams.get("play") === "game") {
      url.searchParams.delete("play");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      setTimeout(open, 0);
    }
    window.addEventListener(GAME_EVENT, open);
    return () => {
      setGameReady(false);
      window.removeEventListener(GAME_EVENT, open);
    };
  }, [hidden]);

  if (hidden) return null;

  return (
    <>
    <div className={`fixed right-4 md:right-8 z-40 flex flex-col items-end gap-2.5 md:gap-3 short:gap-2 transition-all duration-500 ${
      atTable && cartCount > 0 ? "bottom-32 md:bottom-8" : "bottom-5 md:bottom-8"
    } ${phoneHidden}`}>

      {/* Always visible: View Menu or Back Home */}
      <Link
        ref={menuRef}
        href={isMenuPage ? "/" : "/menu"}
        aria-label={isMenuPage ? f.home_label : f.menu_label}
        title={isMenuPage ? f.home_label : f.menu_label}
        className={`w-11 h-11 md:w-14 md:h-14 flex items-center justify-center rounded-full shadow-2xl border transition-all duration-300 overflow-hidden ${
          isMenuPage 
            ? "bg-navy/90 text-white border-white/10 hover:bg-ocean hover:text-navy" 
            : "bg-ocean text-navy border-ocean/30 hover:bg-white hover:text-navy"
        }`}
      >
        {isMenuPage ? (
          <Home size={24} className="shrink-0 w-5 h-5 md:w-6 md:h-6" />
        ) : (
          <MenuIcon size={56} alt={f.menu_alt} fishGone={fishGone} />
        )}
      </Link>

      {!menuOnly && (
      <>
      {/* WhatsApp (on the links page: in its icon row instead) */}
      <a
        href={f.whatsapp_link}
        aria-label={f.whatsapp_label}
        title={f.whatsapp_label}
        target="_blank"
        rel="noopener noreferrer"
        className="w-11 h-11 md:w-14 md:h-14 flex items-center justify-center bg-[#25D366] text-white rounded-full shadow-2xl border border-[#25D366]/30 hover:bg-white hover:text-[#25D366] transition-all duration-300"
      >
        {/* The original WhatsApp logo (phone in a speech bubble) */}
        <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="shrink-0 w-6 h-6 md:w-8 md:h-8">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
        </svg>
      </a>

      {/* YouTube: Catbo sitting on the play button, after the WhatsApp button */}
      {youtubeUrl && (
        <a
          href={youtubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Watch Boat Seafood on YouTube"
          title="Watch us on YouTube"
          className="group block"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a small local picture, its own size */}
          <img
            src={YOUTUBE_CATBO}
            alt=""
            width={421}
            height={560}
            className="h-[60px] md:h-20 w-auto drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)] transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105"
          />
        </a>
      )}

      {/* Catbo Racing: the Play & Win page (what the game gives, and its Play button) */}
      <Link
        href={REWARDS_HREF}
        aria-label="Play & Win: Catbo Racing"
        title="Play & Win"
        className="group relative w-11 h-11 md:w-14 md:h-14 flex flex-col items-center justify-center rounded-full bg-[#C49A3C] text-navy shadow-2xl border border-[#C49A3C]/30 hover:bg-white transition-all duration-300"
      >
        <Gamepad2 aria-hidden className="shrink-0 w-[18px] h-[18px] md:w-6 md:h-6 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6" />
        <span aria-hidden className="mt-px text-[8px] md:text-[10px] font-bold uppercase tracking-[0.5px] leading-none">Play</span>
        <span aria-hidden className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-offer ring-2 ring-white motion-safe:animate-pulse" />
      </Link>
      </>
      )}

    </div>
    {/* Not on /menu: the button shows Home there, there is no fish */}
    {/* Not while the race is open: no cat over the game */}
    {!isMenuPage && !racing && <CatFishGrab target={menuRef} fishSrc={FISH_SRC} onFishGone={setFishGone} onPlay={() => setRacing(true)} />}
    {racing && <CatboRace onClose={() => setRacing(false)} />}
    {/* Closed mid discount claim: "Your race is still on", with the minutes left to come back */}
    {!racing && <div className={phoneHidden}><GameInProgress onResume={() => setRacing(true)} raised={atTable && cartCount > 0} /></div>}
    </>
  );
}
