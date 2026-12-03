"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Link2, Share2, ShoppingBag, ShoppingCart, Tag, X } from "lucide-react";
import type { MenuItem } from "@/data/menu";
import { lineKey, MAX_CART_QTY, useCart } from "@/context/CartContext";
import { choiceText, type DishChoices } from "@/lib/dish-options";
import DishChoicePicker, { InOrderNote } from "./DishChoicePicker";
import { formatPrice, unitPrice } from "@/lib/offers";
import { bigButton, Stepper } from "./DeliveryCheckout";
import { flyToCart } from "@/lib/fly-to-cart";

// A dish's details over the page: photo, price (and offer), description, ingredients. The dish is the
// one the page loaded from the database (Admin -> Menu), so nothing is fetched to show it.
// Choose how many and "Add to cart": the photo flies to the navbar cart, and the cart page (/cart)
// then sends the order as a delivery or a table booking.
// At a restaurant table (tableNumber, from the table's QR code) it adds to the table's order instead.
// cartHref: on pages without the cart (the homepage), the "View order" link to the menu page.
// Esc, the close button or a click outside closes it.

const MAX_QTY = MAX_CART_QTY;

export default function DishDetail({
  item,
  onClose,
  cartHref,
  tableNumber = null,
}: {
  item: MenuItem | null;
  onClose: () => void;
  cartHref?: string;
  tableNumber?: string | null;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isOpen = item !== null;

  // showModal keeps the keyboard inside (and gives it back to the dish card when it closes);
  // the page behind does not scroll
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
      aria-labelledby="dish-detail-title"
      data-lenis-prevent
      // Only when it really is closed: React's development mode opens, closes and reopens it at once
      // when it starts open (a shared ?dish= link), and that close event comes after the reopening
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // the dark area around the card
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-4xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl bg-white p-0 text-navy shadow-2xl backdrop:bg-ink/75 backdrop:backdrop-blur-sm"
    >
      {/* key: another dish starts again at its details */}
      {item && <DishBody key={item.id} item={item} onClose={onClose} cartHref={cartHref} tableNumber={tableNumber} />}
    </dialog>
  );
}

type Step = "details" | "added";

const chip = "text-[9px] font-bold tracking-[2px] uppercase py-1.5 px-3 rounded-full";

function DishBody({ item, onClose, cartHref, tableNumber }: { item: MenuItem; onClose: () => void; cartHref?: string; tableNumber: string | null }) {
  const { cart, addToCart, updateQuantity, setIsCartOpen } = useCart();
  const [step, setStep] = useState<Step>("details");
  const [qty, setQty] = useState(1);
  // The customer's choices for this dish (src/lib/dish-options.ts): spice level, ingredients left out
  const [choices, setChoices] = useState<DishChoices>({});
  // The cart line with these same choices (a dish "Mild" and "Spicy" are two lines)
  const key = lineKey(item.id, choices);
  const inCart = cart.find((c) => c.key === key)?.quantity ?? 0;
  const price = unitPrice(item);

  return (
    <motion.div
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

      {/* Photo */}
      <div className="relative aspect-[4/3] md:aspect-auto md:min-h-[480px] overflow-hidden bg-navy/5">
        {item.image && <DishPhoto key={item.image} src={item.image} alt={item.name} />}
        {item.discount ? <span className={`${chip} absolute left-4 top-4 bg-offer text-white shadow-lg text-[11px]`}>{item.discount}% Off</span> : null}
      </div>

      <div className="flex min-w-0 flex-col p-6 sm:p-8 md:p-10">
        {step === "details" && (
          <>
            <div className="mb-4 flex flex-wrap gap-2 pr-10">
              {item.category && <span className={`${chip} border border-navy/15 text-navy/60`}>{item.category}</span>}
              {item.tag && <span className={`${chip} bg-navy text-cream`}>{item.tag}</span>}
              {item.dietary?.map((d) => (
                <span key={d} className={`${chip} bg-ocean/90 text-navy`}>{d}</span>
              ))}
            </div>

            <h2 id="dish-detail-title" className="font-playfair text-3xl md:text-4xl font-bold leading-tight mb-3">
              {item.name}
            </h2>

            {item.discount ? (
              <p className="mb-2 flex items-baseline gap-3 font-jost">
                <span className="text-[15px] text-navy/45 line-through">AED {item.price}</span>
                <span className="text-2xl font-semibold text-offer">AED {formatPrice(price)}</span>
              </p>
            ) : (
              <p className="mb-2 font-jost text-2xl font-medium text-ocean">AED {item.price}</p>
            )}
            {item.offer_title && (
              <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[2.5px] text-offer">
                <Tag size={12} aria-hidden /> {item.offer_title}
              </p>
            )}

            <div className="my-5 h-[1px] w-12 bg-ocean/40"></div>

            {item.description && <p className="mb-6 text-[15px] font-light leading-relaxed text-navy/75">{item.description}</p>}

            <DishChoicePicker dish={item} value={choices} onChange={setChoices} />

            {choiceText(choices) && (
              <p role="status" className="mb-6 rounded-lg bg-offer/5 px-3 py-2 text-[13px] text-navy/80">
                Your choice: <b className="font-semibold text-offer">{choiceText(choices)}</b>
              </p>
            )}

            {/* Already ordered, maybe with other choices: picking different ones adds a new line;
                a line's own choices change in the order / cart ("Change") */}
            <InOrderNote dishId={item.id} className="mb-5" />

            {/* One row: how many, Add to cart, Share */}
            <div className="@container mt-auto pt-2">
            <div className="flex items-center gap-2 sm:gap-3">
              {/* At a restaurant table, once added: the table's own order (as before) */}
              {tableNumber && inCart > 0 ? (
                <div className="contents">
                  <Stepper value={inCart} name={item.name} onLess={() => updateQuantity(key, -1)} onMore={() => addToCart(item, 1, choices)} />
                  {cartHref ? (
                    <Link href={cartHref} onClick={() => setIsCartOpen(true)} className={`${bigButton} bg-ocean text-navy hover:bg-navy hover:text-cream`}>
                      <ShoppingBag size={16} aria-hidden /> View order
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        setIsCartOpen(true);
                      }}
                      className={`${bigButton} bg-ocean text-navy hover:bg-navy hover:text-cream`}
                    >
                      <ShoppingBag size={16} aria-hidden /> View order
                    </button>
                  )}
                </div>
              ) : (
                // How many, then into the cart (the cart page sends it as a delivery or a table booking)
                <div className="contents">
                  <Stepper value={qty} name={item.name} onLess={() => setQty((q) => Math.max(1, q - 1))} onMore={() => setQty((q) => Math.min(MAX_QTY, q + 1))} />
                  <button
                    type="button"
                    aria-label={`Add ${qty} ${item.name} to cart, AED ${formatPrice(Math.round(price * qty * 100) / 100)}`}
                    onClick={(e) => {
                      addToCart(item, qty, choices);
                      flyToCart(e.currentTarget, item.image);
                      if (!tableNumber) setStep("added");
                    }}
                    className={`${bigButton} min-w-0 whitespace-nowrap !px-3 sm:!px-4 !tracking-[1.5px] sm:!tracking-[2px] bg-navy text-cream hover:bg-ocean hover:text-navy`}
                  >
                    <ShoppingCart size={16} aria-hidden className="shrink-0" />
                    {/* Never cut short: the price shows only where it fits; narrower, "Add to cart", then "Add" */}
                    <span className="whitespace-nowrap">
                      Add<span className="hidden @[300px]:inline"> to cart</span>
                      <span className="hidden @[520px]:inline"> · AED {formatPrice(Math.round(price * qty * 100) / 100)}</span>
                    </span>
                  </button>
                </div>
              )}
              <ShareDish item={item} />
            </div>
            </div>
          </>
        )}

        {step === "added" && <AddedToCart item={item} onClose={onClose} />}
      </div>
    </motion.div>
  );
}

// The dish's photo: a shimmer shows until it has loaded, then the photo fades in. A photo the
// browser already has (complete on mount) shows at once. Keyed by src, so a new dish starts over.
function DishPhoto({ src, alt }: { src: string; alt: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      {!loaded && <div aria-hidden className="shimmer absolute inset-0 bg-navy/10" />}
      {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary photos, as before */}
      <img
        ref={(img) => {
          if (img?.complete && img.naturalWidth) setLoaded(true);
        }}
        src={src}
        alt={alt}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
      />
    </>
  );
}

// Share the dish: WhatsApp, Instagram, or copy the link. The link (/menu?dish=<id>) opens the menu
// with this dish's details, and its preview shows the dish's photo and name (menu/page.tsx).
// Instagram has no "share a link" address on the web: on a phone the phone's own share sheet opens
// (Instagram is in it when installed); elsewhere the link is copied and Instagram opens to paste it.
function ShareDish({ item }: { item: MenuItem }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<"copied" | "instagram" | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // A click anywhere else closes the list
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const link = () => `${window.location.origin}/menu?dish=${encodeURIComponent(item.id)}`;
  const message = () => `${item.name} at Boat Seafood, Dubai · AED ${formatPrice(unitPrice(item))}\n${link()}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link());
      return true;
    } catch {
      return false; // blocked by the browser
    }
  };
  const flash = (what: "copied" | "instagram") => {
    setDone(what);
    setTimeout(() => setDone(null), 2500);
  };

  const whatsapp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(message())}`, "_blank", "noopener,noreferrer");
    setOpen(false);
  };
  const instagram = async () => {
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.share) {
      setOpen(false);
      await navigator.share({ title: item.name, text: `${item.name} at Boat Seafood, Dubai`, url: link() }).catch(() => {});
      return;
    }
    await copy();
    flash("instagram");
    window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
  };
  const copyLink = async () => {
    if (await copy()) flash("copied");
  };

  const option = "flex w-full items-center gap-3 px-4 py-2.5 text-left text-[13px] font-semibold text-navy hover:bg-cream transition-colors";

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="Share"
        className={`flex shrink-0 items-center justify-center gap-2 rounded-lg border px-4 py-4 font-jost text-[11px] font-bold uppercase tracking-[3px] transition-colors ${
          open ? "border-navy bg-navy text-cream" : "border-navy/20 text-navy hover:border-navy"
        }`}
      >
        <Share2 size={16} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: "bottom right" }}
            className="absolute bottom-full right-0 z-20 mb-2 w-56 overflow-hidden rounded-xl border border-navy/10 bg-white py-1.5 shadow-xl"
          >
            <button type="button" onClick={whatsapp} className={option}>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#25D366] text-white"><WhatsAppIcon /></span>
              WhatsApp
            </button>
            <button type="button" onClick={instagram} className={option}>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white"><InstagramIcon /></span>
              {done === "instagram" ? "Link copied: paste it" : "Instagram"}
            </button>
            <button type="button" onClick={copyLink} className={option}>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy/10 text-navy">{done === "copied" ? <Check size={16} aria-hidden /> : <Link2 size={16} aria-hidden />}</span>
              <span aria-live="polite">{done === "copied" ? "Link copied!" : "Copy link"}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

// Added to the cart: go to the cart, or keep looking at the menu
function AddedToCart({ item, onClose }: { item: MenuItem; onClose: () => void }) {
  const { cart, cartCount, cartTotal } = useCart();
  const inCart = cart.filter((c) => c.item.id === item.id).reduce((n, c) => n + c.quantity, 0);
  return (
    <div className="my-auto py-8 text-center">
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-green-500/15 text-green-600">
        <Check size={32} aria-hidden />
      </motion.div>
      <h2 id="dish-detail-title" className="font-playfair text-3xl font-bold mb-3">Added to your cart</h2>
      <p role="status" className="mb-8 text-[15px] text-navy/70 leading-relaxed">
        {inCart} × {item.name} in your cart · {cartCount} {cartCount === 1 ? "dish" : "dishes"}, AED {formatPrice(cartTotal)}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/cart" className={`${bigButton} bg-navy text-cream no-underline hover:bg-ocean hover:text-navy`}>
          <ShoppingCart size={16} aria-hidden /> View cart
        </Link>
        <button type="button" onClick={onClose} className={`${bigButton} border border-navy/20 text-navy hover:border-navy`}>
          Keep browsing
        </button>
      </div>
    </div>
  );
}
