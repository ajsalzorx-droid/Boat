"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Check, ChevronDown, LocateFixed, Minus, Plus, ShoppingBag, Truck } from "lucide-react";
import { formatPrice } from "@/lib/offers";
import type { DishChoices } from "@/lib/dish-options";
import { placeDeliveryOrder } from "@/app/menu/actions";
import { COUNTRIES, countryNumberProblem, fullNumber } from "@/lib/phone-countries";
import PhoneVerify from "./PhoneVerify";
import MapPicker, { type PickedLocation } from "./MapPicker";
import Spinner from "./Spinner";

// The delivery form: name, WhatsApp number, location (typed, and the pin chosen on the map). Used by
// the cart (/cart).
// Saved as a delivery order (Admin -> Delivery); the customer hears back on WhatsApp.
// takeaway: the cart's Take Away tab: no location, collected at the restaurant (Admin -> Take Away).

export type DeliveryLine = { id: string; name: string; quantity: number; price: number } & DishChoices; // price = one portion, offer applied; choices: spice, ingredients left out

export const bigButton = "flex flex-1 items-center justify-center gap-2 rounded-lg py-4 px-6 font-jost text-[11px] font-bold uppercase tracking-[3px] transition-colors";
const inputClass =
  "w-full border border-navy/20 rounded-lg px-3.5 py-2.5 text-[16px] text-navy bg-white placeholder:text-navy/30 focus:border-navy focus:ring-2 focus:ring-ocean/40 outline-none";
const labelClass = "block text-[9px] tracking-[2px] uppercase font-bold text-navy/70 mb-1.5";

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mb-5 inline-flex w-fit items-center gap-2 text-[10px] font-bold uppercase tracking-[2.5px] text-navy/60 hover:text-navy">
      <ArrowLeft size={14} aria-hidden /> Back
    </button>
  );
}

export function Stepper({ value, name, onLess, onMore }: { value: number; name: string; onLess: () => void; onMore: () => void }) {
  return (
    <div className="flex shrink-0 items-center rounded-full border border-navy/20 bg-white px-1 sm:px-2 py-1.5">
      <button type="button" onClick={onLess} aria-label={`One less ${name}`} className="p-2 text-navy/60 hover:text-navy">
        <Minus size={16} aria-hidden />
      </button>
      <span aria-live="polite" className="w-8 text-center text-sm font-bold">{value}</span>
      <button type="button" onClick={onMore} aria-label={`One more ${name}`} className="p-2 text-navy/60 hover:text-navy">
        <Plus size={16} aria-hidden />
      </button>
    </div>
  );
}

// The name and number are remembered on this device (the menu's order form uses the same).
// A number saved with its country code ("+91 9562919404") comes back split: code chosen, number typed
function savedCustomer() {
  const empty = { name: "", phone: "", country: COUNTRIES[0][0] as string };
  try {
    const saved = JSON.parse(localStorage.getItem("order-customer") || "null");
    if (!saved || typeof saved.name !== "string" || typeof saved.phone !== "string") return empty;
    const coded = /^\+(\d{1,3}) (.+)$/.exec(saved.phone.trim());
    const known = coded && COUNTRIES.find(([code]) => code === coded[1]);
    return known ? { name: saved.name, phone: coded![2], country: known[0] as string } : { ...empty, name: saved.name, phone: saved.phone };
  } catch {}
  return empty;
}

export default function DeliveryCheckout({
  lines,
  summary,
  titleId,
  onBack,
  onPlaced,
  onDone,
  doneLabel = "Done",
  extra,
  showTitle = true,
  takeaway = false,
}: {
  lines: DeliveryLine[];
  summary?: ReactNode; // what is ordered, shown above the fields
  titleId?: string; // the heading's id (labels the dish dialog)
  onBack?: () => void;
  onPlaced?: () => void; // the order was saved (the cart empties)
  onDone: () => void; // "Done" on the thank-you screen
  doneLabel?: string;
  extra?: ReactNode; // under the order button
  showTitle?: boolean; // the "Delivery" heading (the cart's tab already says it)
  takeaway?: boolean; // take away: no location field
}) {
  const [form, setForm] = useState(() => ({ ...savedCustomer(), location: "" }));
  // The number with its country code (UAE first), so the WhatsApp messages reach it: an Indian
  // 9562... would otherwise be read as a +956 number (src/lib/phone-countries.ts)
  const phone = form.phone.trim() ? fullNumber(form.country, form.phone) : "";
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const autoFilled = useRef(false); // the field holds an address we looked up (a new lookup replaces it)
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ count: number; what: string } | null>(null);
  const [website, setWebsite] = useState(""); // spam check: a hidden field people never fill
  const openedAt = useRef(0);
  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  const total = Math.round(lines.reduce((s, l) => s + l.price * l.quantity, 0) * 100) / 100;
  const count = lines.reduce((s, l) => s + l.quantity, 0);

  // "Use my location": the map opens (src/components/MapPicker.tsx), the customer puts the pin on
  // their place and confirms. The pin goes with the order; the address there fills the field (they
  // add the flat number). Without an address the field stays as it was.
  const [picking, setPicking] = useState(false);
  const picked = ({ lat, lng, address }: PickedLocation) => {
    setPicking(false);
    setError(null);
    setPin({ lat, lng });
    if (!address) return;
    setForm((f) => ({ ...f, location: f.location.trim() && !autoFilled.current ? `${address}, ${f.location.trim()}` : address }));
    autoFilled.current = true;
  };

  // Each order needs a new WhatsApp code: the "verify your number" step, then the order goes
  const [verifying, setVerifying] = useState(false);

  const send = async () => {
    setError(null);
    setSending(true);
    let res: Awaited<ReturnType<typeof placeDeliveryOrder>>;
    try {
      res = await placeDeliveryOrder(
        lines.map((l) => ({ id: l.id, quantity: l.quantity, spice: l.spice, without: l.without })),
        { hp: website, ms: Date.now() - openedAt.current },
        takeaway ? { name: form.name, phone, location: "", takeaway: true } : { name: form.name, phone, location: form.location, map: pin }
      );
    } catch {
      res = { ok: false, error: "Could not send your order. Please try again." };
    }
    setSending(false);
    if (!res.ok) {
      if (res.verify) return setVerifying(true);
      setVerifying(false);
      return setError(res.error);
    }
    try {
      localStorage.setItem("order-customer", JSON.stringify({ name: form.name.trim(), phone }));
    } catch {}
    setVerifying(false);
    setSent({ count, what: lines.length === 1 ? `${lines[0].quantity} × ${lines[0].name}` : `${count} dishes` });
    onPlaced?.();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lines.length) return setError("Your order is empty.");
    if (form.name.trim().length < 2) return setError("Please enter your name.");
    if (form.phone.replace(/\D/g, "").length < 7) return setError("Please enter your phone number.");
    if (countryNumberProblem(phone)) return setError(countryNumberProblem(phone));
    if (!takeaway && form.location.trim().length < 5) return setError("Please enter the delivery location (area, building, flat).");
    await send();
  };

  if (sent) {
    return (
      <div className="my-auto py-8 text-center">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-green-500/15 text-green-600">
          <Check size={32} aria-hidden />
        </motion.div>
        <h2 id={titleId} className="font-playfair text-3xl font-bold mb-3">Order received!</h2>
        <p role="status" className="mb-8 text-[15px] text-navy/70 leading-relaxed">
          {sent.what} {takeaway ? "for take away" : "for delivery"}. We will confirm it on WhatsApp (<span className="font-semibold text-navy whitespace-nowrap">{phone}</span>) with the cooking time
          {takeaway ? ", then collect it at the restaurant." : "."}
        </p>
        <button type="button" onClick={onDone} className={`${bigButton} w-full bg-navy text-cream hover:bg-ocean hover:text-navy`}>
          {doneLabel}
        </button>
      </div>
    );
  }

  if (verifying) {
    return <PhoneVerify phone={phone} onVerified={send} onBack={() => setVerifying(false)} everyTime />;
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col">
      {onBack && <BackButton onClick={onBack} />}
      {showTitle && (
        <h2 id={titleId} className="font-playfair text-3xl font-bold leading-tight mb-5 pr-10 flex items-center gap-3">
          {takeaway ? <ShoppingBag size={26} className="text-ocean" aria-hidden /> : <Truck size={26} className="text-ocean" aria-hidden />} {takeaway ? "Take Away" : "Delivery"}
        </h2>
      )}

      {summary}

      <div className="flex flex-col gap-3">
        <div>
          <label htmlFor="d-name" className={labelClass}>Your Name *</label>
          <input id="d-name" type="text" autoComplete="name" maxLength={60} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Enter your name" className={inputClass} />
        </div>
        <div>
          <label htmlFor="d-phone" className={labelClass}>Phone Number (WhatsApp) *</label>
          <div className="flex items-stretch gap-2">
            {/* Country code: shows the flag and code; the list it opens has the names too */}
            <div className="relative shrink-0 w-[6.25rem]">
              <span aria-hidden className="pointer-events-none flex h-full items-center justify-between gap-1 rounded-lg border border-navy/20 bg-white pl-2.5 pr-1.5 text-[15px] text-navy">
                <span className="whitespace-nowrap">{COUNTRIES.find(([code]) => code === form.country)?.[1]} +{form.country}</span>
                <ChevronDown size={14} className="shrink-0 text-navy/50" />
              </span>
              <label htmlFor="d-country" className="sr-only">Country code</label>
              <select id="d-country" value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
                {COUNTRIES.map(([code, flag, label]) => (
                  <option key={code} value={code}>{flag} {label} (+{code})</option>
                ))}
              </select>
            </div>
            <input id="d-phone" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={20} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="e.g. 50 123 4567" className={`${inputClass} flex-1 min-w-0`} />
          </div>
        </div>
        {takeaway ? (
          <p className="text-[13px] text-navy/60 leading-relaxed">You collect your order at Boat Seafood, Waterfront Market. We tell you on WhatsApp when it is ready.</p>
        ) : (
        <div>
          {/* "Use my location" sits beside the label, so the field takes one row */}
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="d-location" className={`${labelClass} !mb-0`}>Delivery Location *</label>
            <button
              type="button"
              onClick={() => setPicking(true)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[1.5px] transition-colors ${
                pin ? "border-green-600/40 bg-green-50 text-green-700 hover:border-green-700" : "border-navy/20 text-navy/70 hover:border-navy hover:text-navy"
              }`}
            >
              {pin ? <Check size={12} aria-hidden /> : <LocateFixed size={12} aria-hidden />}
              {pin ? "Change on map" : "Use my location"}
            </button>
          </div>
          <textarea
            id="d-location"
            rows={form.location.length > 45 ? 2 : 1}
            autoComplete="street-address"
            maxLength={200}
            value={form.location}
            onChange={(e) => {
              autoFilled.current = false; // their own words now: a new lookup goes in front, never over them
              setForm((f) => ({ ...f, location: e.target.value }));
            }}
            placeholder="Area, building, flat number"
            className={`${inputClass} resize-none`}
          />
          {pin && (
            <p className="mt-1 text-[11px] text-green-700">
              Location added. Please check the address and add your flat or villa number.
            </p>
          )}
          {picking && <MapPicker start={pin} onPick={picked} onClose={() => setPicking(false)} />}
        </div>
        )}
        {/* Spam check: people never see or fill this */}
        <input type="text" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
        {error && <p role="alert" className="text-[13px] font-semibold text-offer">{error}</p>}
      </div>

      <button type="submit" disabled={sending || !lines.length} className={`${bigButton} mt-5 !py-3.5 bg-navy text-cream hover:bg-ocean hover:text-navy disabled:opacity-60`}>
        {sending ? <span className="inline-flex items-center justify-center gap-2"><Spinner size={14} /> Sending...</span> : `Place ${takeaway ? "take away" : "delivery"} order · AED ${formatPrice(total)}`}
      </button>
      {extra}
      <p className="mt-2 text-center text-[12px] text-navy/50">We will confirm your order on WhatsApp, with the cooking time.</p>
    </form>
  );
}
