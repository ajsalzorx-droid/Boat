"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Check, ChevronDown, Home, LocateFixed, Phone, Plus, Waves, X } from "lucide-react";
import Navbar from "@/components/Navbar";
import PhoneVerify from "@/components/PhoneVerify";
import SelectMenu from "@/components/SelectMenu";
import MapPicker, { type PickedLocation } from "@/components/MapPicker";
import Toaster, { toast } from "@/app/admin/Toaster";
import { COUNTRIES, countryNumberProblem, fullNumber } from "@/lib/phone-countries";
import { useLiveTables } from "@/lib/use-live-tables";
import { whatsapp } from "@/lib/whatsapp";
import { formatPrice } from "@/lib/offers";
import { SPICE_LEVELS, type SpiceLevel } from "@/lib/dish-options";
import {
  addDays,
  BOOK_DAYS_AHEAD,
  checkBooking,
  dubaiNow,
  formatDate,
  formatTime,
  joinTables,
  MAX_GUESTS,
  MAX_TABLES_PER_BOOKING,
  seatsOf,
  slotLabel,
  tableChoiceProblem,
  tableIds,
  tablesOn,
  tableLabel,
  timeSlots,
  tooBigFor,
  visitDate,
  type BookingInput,
  type Table,
} from "@/lib/bookings";
import {
  CATCH_CLEANING,
  CATCH_DEFAULT_KG,
  CATCH_NOTE_MAX,
  CATCH_ORDER_TYPES,
  CATCH_STYLES,
  roundKg,
  catchChoiceProblem,
  catchOrderTotal,
  chargeAmount,
  cleaningLabel,
  isCatchWeight,
  kgLabel,
  MAX_CATCH_FISH,
  processingFor,
  processingPerKg,
  styleChargesFor,
  type CatchChoice,
  type CatchFishChoice,
  type CatchOrderType,
  type CatchStyle,
  type StyleCharges,
} from "@/lib/fresh-catch";
import { createBooking, takenTables } from "@/app/book/actions";
import { placeDeliveryOrder } from "@/app/menu/actions";
import PreorderPicker, { type PreorderDish } from "@/app/book/PreorderPicker";
import TablePicker from "@/app/book/TablePicker";
import Spinner from "@/components/Spinner";

// cleaningCharge: added when "Unclean"
// (null = none); processingCharge: its own per kg, instead of the cooking style's (null = the style's, 0 = none).
// The fish itself is not charged; the final total comes on WhatsApp once it is weighed
export type CatchFish = { id: string; name: string; origin: string; cleaningCharge: number | null; processingCharge: number | null; image_url: string; ingredients: string[] };

// One fish on the form (key: for React only)
// kgText: the weight as typed; kg is its number (0 = not a number yet)
type FishLine = CatchFishChoice & { key: number; kgText: string };
const typedKg = (text: string) => roundKg(Number(text.trim().replace(",", "."))) || 0;

const QuietNavbar = memo(Navbar);
const QuietPreorderPicker = memo(PreorderPicker);

const inputClass =
  "w-full border border-navy/20 rounded-lg px-3.5 py-2.5 text-[14px] text-navy bg-white placeholder:text-navy/30 focus:border-navy focus:ring-2 focus:ring-ocean/40 outline-none transition";
// The open dropdown lists: about 3½ options tall, then a thin scrollbar
const LIST_HEIGHT = "max-h-32";
const labelClass ="block text-[9px] sm:text-[10px] tracking-[2px] uppercase font-bold text-navy/70 mb-1.5";

// The fresh catch order form (/fresh-catch): Table Booking (date, time, guests, tables, optional
// pre-order: as /book) or Take Away (location, as the delivery form), then one or more fish, each
// with its weight, cleaned or unclean, and how it is cooked. Table Booking is saved in Admin -> Table Booking, Take Away in Admin -> Take Away, both
// tagged "Fresh Catch" (src/lib/fresh-catch.ts).
export default function FreshCatchForm({
  fish,
  initialFish,
  cookingStyle,
  initialStyle,
  tables: initialTables,
  hours,
  phone: restaurantPhone,
  dishes,
}: {
  fish: CatchFish[];
  initialFish: string;
  // The cooking style booked from (Admin -> Cooking Styles): its processing charge per kg of
  // fish is added (null = none), and its separate charge for each style picked (Indian, Arabic)
  cookingStyle: { name: string; charge: number | null; styleCharges: StyleCharges } | null;
  initialStyle: string; // Indian or Arabic, from the cooking style booked from ("" = choose)
  tables: Table[];
  hours: { opens: string; closes: string };
  phone: string;
  dishes: PreorderDish[];
}) {
  const router = useRouter();
  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push("/");
  };

  const [orderType, setOrderType] = useState<CatchOrderType>("table");
  const [name, setName] = useState("");
  const [country, setCountry] = useState<string>(COUNTRIES[0][0]);
  const [phone, setPhone] = useState("");
  const fullPhone = phone.trim() ? fullNumber(country, phone) : "";

  // The fish (one or more, each with its weight, cleaning, style, spice) and a note for them all
  const nextKey = useRef(1);
  const [lines, setLines] = useState<FishLine[]>(() => [
    { key: 0, id: initialFish, kg: CATCH_DEFAULT_KG, kgText: String(CATCH_DEFAULT_KG), cleaning: "cleaned", style: initialStyle, spice: "", without: [] },
  ]);
  const [note, setNote] = useState("");
  const fishOf = (id: string) => fish.find((f) => f.id === id) ?? null;

  // Table Booking
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [guests, setGuests] = useState(2);
  const [table, setTable] = useState("");
  const [items, setItems] = useState<BookingInput["items"]>([]);
  // Reserved and occupied count for today only (tablesOn)
  const liveTables = useLiveTables(initialTables);
  const tables = useMemo(() => tablesOn(liveTables, date), [liveTables, date]);

  // Take Away
  const [location, setLocation] = useState("");
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [picking, setPicking] = useState(false);
  const autoFilled = useRef(false);

  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [verifying, setVerifying] = useState(false);
  const [website, setWebsite] = useState(""); // spam check: a hidden field people never fill
  const openedAt = useRef(0);
  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  // Dates and times depend on the visitor's clock: worked out after the page loads
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setNow(Date.now()), 0);
    return () => clearTimeout(t);
  }, []);
  const today = now === null ? "" : dubaiNow(now).date;
  const slots = now === null || !date ? [] : timeSlots(hours.opens, hours.closes, date, now);

  // Tables booked near the chosen date and time (as on /book)
  const [taken, setTaken] = useState<{ key: string; ids: string[] } | null>(null);
  const takenKey = date && time ? `${date} ${time}` : "";
  useEffect(() => {
    if (!takenKey) return;
    let stale = false;
    const [d, t] = takenKey.split(" ");
    takenTables(d, t)
      .then((ids) => !stale && setTaken({ key: takenKey, ids }))
      .catch(() => !stale && setTaken({ key: takenKey, ids: [] }));
    return () => {
      stale = true;
    };
  }, [takenKey]);
  const tablesKnown = !!takenKey && taken?.key === takenKey;
  const freeTables = tablesKnown ? tables.filter((t) => t.status === "available" && !taken!.ids.includes(t.id)) : [];
  // The free ones this group can take (a table they would fill less than half of is for a bigger
  // group, as on /book); chosen, then too big (fewer guests): no longer chosen
  const groupTables = freeTables.filter((t) => !tooBigFor(t, guests));
  const chosenIds = tableIds(table).filter((id) => groupTables.some((t) => t.id === id));
  const chosenTable = joinTables(chosenIds);
  const chosenList = groupTables.filter((t) => chosenIds.includes(t.id));
  const chosenSeats = seatsOf(chosenList);
  const choiceProblem = tableChoiceProblem(chosenList, guests); // too few seats, or a table more than needed
  const toggleTable = useCallback(
    (id: string) => {
      const ids = tableIds(chosenTable);
      if (ids.includes(id)) return setTable(joinTables(ids.filter((x) => x !== id)));
      if (ids.length >= MAX_TABLES_PER_BOOKING) return toast(`You can choose up to ${MAX_TABLES_PER_BOOKING} tables. For a bigger party please call us.`, "error");
      setTable(joinTables([...ids, id]));
    },
    [chosenTable],
  );

  const updateLine = (key: number, change: Partial<FishLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...change } : l)));
  const pickFish = (key: number, id: string) => updateLine(key, { id, without: [] }); // the ingredients belong to the fish
  const toggleIngredient = (key: number, ing: string) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, without: l.without.includes(ing) ? l.without.filter((x) => x !== ing) : [...l.without, ing] } : l)));
  const removeLine = (key: number) => setLines((ls) => (ls.length > 1 ? ls.filter((l) => l.key !== key) : ls));
  // Another fish: one not chosen yet (else the first), in the last fish's style
  const addLine = () =>
    setLines((ls) => {
      if (ls.length >= MAX_CATCH_FISH) return ls;
      const next = fish.find((f) => !ls.some((l) => l.id === f.id)) ?? fish[0];
      return [...ls, { key: nextKey.current++, id: next?.id ?? "", kg: CATCH_DEFAULT_KG, kgText: String(CATCH_DEFAULT_KG), cleaning: "cleaned", style: ls[ls.length - 1]?.style ?? initialStyle, spice: "", without: [] }];
    });

  const picked = ({ lat, lng, address }: PickedLocation) => {
    setPicking(false);
    setError(null);
    setPin({ lat, lng });
    if (!address) return;
    setLocation((l) => (l.trim() && !autoFilled.current ? `${address}, ${l.trim()}` : address));
    autoFilled.current = true;
  };

  const choice: CatchChoice = { fish: lines.map(({ key: _key, kgText: _kgText, ...l }) => l), note, cooking: cookingStyle?.name ?? "" };
  const picks = lines.map((l) => ({ line: l, fish: fishOf(l.id) }));
  const anyFish = picks.some((p) => p.fish);
  const styleOption = (s: CatchStyle) => {
    const extra = chargeAmount(cookingStyle?.styleCharges[s]);
    return { value: s, label: extra ? `${s} (+AED ${formatPrice(extra)})` : s };
  };
  // The charges on top of the fish: each fish's processing for the weight typed (it changes with the
  // weight; null = no usable weight typed yet) and cleaning when "Unclean", then the separate charge
  // of each style, once for the order (the server works out the same, from the database)
  const chargeLines: { key: string; label: string; detail?: string; amount: number | null }[] = [
    ...picks.flatMap(({ line, fish: f }) => {
      const perKg = f ? processingPerKg(f.processingCharge, cookingStyle?.charge) : null;
      const weighs = isCatchWeight(line.kg);
      return [
        ...(perKg ? [{ key: `processing-${line.key}`, label: `${f!.name} processing`, detail: `(${weighs ? `${kgLabel(line.kg)} × ` : ""}AED ${formatPrice(perKg)}/kg)`, amount: weighs ? processingFor(perKg, line.kg) : null }] : []),
        { key: `cleaning-${line.key}`, label: `${f?.name} cleaning charge`, amount: line.cleaning === "unclean" ? f?.cleaningCharge ?? 0 : 0 },
      ];
    }),
    ...styleChargesFor(cookingStyle?.styleCharges, lines.map((l) => l.style)).map((c) => ({ key: c.style, label: `${c.style} style charge`, amount: c.charge })),
  ].filter((c) => c.amount !== 0);
  // Their total, without the fish's own price; null while a fish has no usable weight
  const chargesTotal = chargeLines.some((c) => c.amount == null) ? null : catchOrderTotal(chargeLines.map((c) => c.amount ?? 0));
  // "1 kg Hammour (Arabic), 0.5 kg Kingfish (Indian)"
  const orderSummary = picks
    .filter((p) => p.fish)
    .map((p) => `${kgLabel(p.line.kg)} ${p.fish!.name} (${p.line.style})`)
    .join(", ");

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    // The same checks as the server, so mistakes show right away
    const fail = (msg: string) => {
      setVerifying(false);
      setError(msg);
    };
    if (name.trim().length < 2) return fail("Please enter your name.");
    if (phone.replace(/\D/g, "").length < 7) return fail("Please enter your phone number.");
    if (countryNumberProblem(fullPhone)) return fail(countryNumberProblem(fullPhone)!);
    const catchProblem = catchChoiceProblem(choice);
    if (catchProblem) return fail(catchProblem);

    let booking: BookingInput | null = null;
    if (orderType === "table") {
      booking = { type: "table", name, phone: fullPhone, email: "", date, time, guests, table: chosenTable, fish_type: "", fish_weight: "", style: "", notes: "", items };
      const problem = checkBooking(booking, hours, tables);
      if (problem) return fail(problem);
    } else if (location.trim().length < 5) {
      return fail("Please enter the delivery location (area, building, flat).");
    }

    setError(null);
    setStatus("sending");
    const guard = { hp: website, ms: Date.now() - openedAt.current };
    let res: { ok: true } | { ok: false; error: string; verify?: true };
    try {
      res = booking
        ? await createBooking(booking, guard, choice)
        : await placeDeliveryOrder([], guard, { name, phone: fullPhone, location, map: pin }, choice);
    } catch {
      res = { ok: false, error: "Could not send your order. Please try again or call us." };
    }
    if (!res.ok) {
      setStatus("idle");
      if (res.verify) return setVerifying(true);
      return fail(res.error);
    }
    setVerifying(false);
    setStatus("done");
  };

  const reset = () => {
    setStatus("idle");
    setDate("");
    setTime("");
    setTable("");
    setItems([]);
    setNote("");
    setLines((ls) => ls.map((l) => ({ ...l, without: [] })));
  };

  return (
    <>
      <QuietNavbar />
      <Toaster />
      <main className="h-dvh flex items-center justify-center px-3 sm:px-6 pt-[104px] pb-3 md:pt-[153px] md:pb-6 bg-gradient-to-br from-ink via-navy to-ocean/60">
        <h1 className="sr-only">Order fresh catch at Boat Seafood</h1>
        <div className="w-full max-w-xl h-full max-h-[880px] flex flex-col bg-white rounded-2xl shadow-2xl overflow-hidden">
          <div className="relative shrink-0 flex items-center justify-center gap-2 py-3.5 border-b border-navy/10 text-[10px] font-bold tracking-[2px] uppercase text-navy">
            <button
              type="button"
              onClick={goBack}
              aria-label="Go back"
              className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-navy/70 hover:text-navy hover:bg-cream/60 transition-colors"
            >
              <ArrowLeft size={16} className="shrink-0" />
              <span className="hidden sm:inline">Back</span>
            </button>
            <Waves size={16} className="shrink-0" /> Fresh Catch Order
          </div>

          <div data-lenis-prevent className="flex-1 min-h-0 overflow-y-auto overscroll-contain admin-scroll p-5 sm:p-7">
            <AnimatePresence mode="wait">
              {status === "done" ? (
                <motion.div key="done" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="text-center py-6">
                  <div className="w-16 h-16 bg-green-500/15 text-green-600 rounded-full flex items-center justify-center mx-auto mb-6">
                    <Check size={32} />
                  </div>
                  <h2 className="font-playfair text-2xl font-bold text-navy mb-3">Order Received!</h2>
                  <p className="text-navy/70 leading-relaxed mb-6">
                    Thank you, {name.trim()}. We have your <b>{orderSummary}</b>
                    {orderType === "table" ? (
                      <>
                        {" "}with <b>{tableLabel(chosenTable)}</b> on <b>{formatDate(visitDate(date, time))}</b> at <b>{formatTime(time)}</b>.
                      </>
                    ) : (
                      " for take away."
                    )}{" "}
                    Once we confirm it, you will get a WhatsApp message on <b className="whitespace-nowrap">{fullPhone}</b>.
                  </p>
                  <div className="flex flex-col gap-3 max-w-sm mx-auto">
                    <Link href="/" className="flex items-center justify-center gap-2 bg-navy text-cream rounded-lg py-4 px-7 text-[10px] font-bold tracking-[2.5px] uppercase no-underline hover:bg-ocean hover:text-navy transition-colors">
                      <Home size={15} /> Back to Home
                    </Link>
                    <button onClick={reset} className="border border-navy/20 rounded-lg py-3.5 px-3 text-[10px] font-bold tracking-[2px] uppercase text-navy hover:border-navy transition-colors">
                      Order Again
                    </button>
                  </div>
                </motion.div>
              ) : verifying ? (
                <motion.div key="verify" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  <PhoneVerify phone={fullPhone} onVerified={() => submit()} onBack={() => setVerifying(false)} everyTime />
                </motion.div>
              ) : fish.length === 0 ? (
                <motion.div key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-10">
                  <Waves size={40} className="mx-auto mb-4 text-navy/20" />
                  <p className="text-navy/70 mb-6">No fish are available to order right now. Please check again soon, or ask us on WhatsApp.</p>
                  <Link href="/" className="inline-flex items-center gap-2 bg-navy text-cream rounded-lg py-3.5 px-7 text-[10px] font-bold tracking-[2.5px] uppercase no-underline hover:bg-ocean hover:text-navy">
                    <Home size={15} /> Back to Home
                  </Link>
                </motion.div>
              ) : (
                <motion.form key="form" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onSubmit={submit} noValidate className="flex flex-col gap-4">
                  {/* Hidden from people (and screen readers); bots that fill every field get caught */}
                  <div aria-hidden className="absolute -left-[9999px] w-px h-px overflow-hidden">
                    <label htmlFor="fc-website">Website</label>
                    <input id="fc-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                  </div>

                  <div>
                    <label htmlFor="fc-type" className={labelClass}>Order Type *</label>
                    <SelectMenu
                      id="fc-type"
                      value={orderType}
                      onChange={(v) => {
                        setOrderType(v as CatchOrderType);
                        setError(null);
                      }}
                      className={inputClass}
                      listHeight={LIST_HEIGHT}
                      options={CATCH_ORDER_TYPES}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="fc-name" className={labelClass}>Your Name *</label>
                      <input id="fc-name" type="text" autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your name" className={inputClass} />
                    </div>
                    <div>
                      <label htmlFor="fc-phone" className={labelClass}>Phone Number (WhatsApp) *</label>
                      <div className="flex items-stretch gap-2">
                        <div className="relative shrink-0 w-[6.25rem]">
                          <span aria-hidden className="pointer-events-none flex h-full items-center justify-between gap-1 rounded-lg border border-navy/20 bg-white pl-2.5 pr-1.5 text-[14px] text-navy">
                            <span className="whitespace-nowrap">{COUNTRIES.find(([code]) => code === country)?.[1]} +{country}</span>
                            <ChevronDown size={14} className="shrink-0 text-navy/50" />
                          </span>
                          <label htmlFor="fc-country" className="sr-only">Country code</label>
                          <select id="fc-country" value={country} onChange={(e) => setCountry(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
                            {COUNTRIES.map(([code, flag, label]) => (
                              <option key={code} value={code}>{flag} {label} (+{code})</option>
                            ))}
                          </select>
                        </div>
                        <input id="fc-phone" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Enter your number" className={`${inputClass} flex-1 min-w-0`} />
                      </div>
                    </div>
                  </div>

                  {orderType === "table" ? (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                        <div className="col-span-2 sm:col-span-1">
                          <label htmlFor="fc-date" className={labelClass}>Date *</label>
                          <input
                            id="fc-date"
                            type="date"
                            min={today || undefined}
                            max={today ? addDays(today, BOOK_DAYS_AHEAD) : undefined}
                            value={date}
                            onChange={(e) => {
                              setDate(e.target.value);
                              setTime("");
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="fc-time" className={labelClass}>Time *</label>
                          <select id="fc-time" value={time} onChange={(e) => setTime(e.target.value)} disabled={!date} className={`${inputClass} disabled:bg-gray-50 disabled:text-navy/40`}>
                            <option value="">{!date ? "Pick a date first" : slots.length ? "Choose" : "No times left"}</option>
                            {slots.map((s) => (
                              <option key={s} value={s}>{slotLabel(s)}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="fc-guests" className={labelClass}>Guests *</label>
                          <select id="fc-guests" value={guests} onChange={(e) => setGuests(Number(e.target.value))} className={inputClass}>
                            {Array.from({ length: MAX_GUESTS }, (_, i) => i + 1).map((n) => (
                              <option key={n} value={n}>{n} {n === 1 ? "person" : "people"}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <span className={labelClass}>Choose Your Table <span className="normal-case tracking-normal font-normal">(one or more)</span> *</span>
                        {!takenKey ? (
                          <p className="text-[12px] text-navy/50">Pick a date and time first to see the free tables.</p>
                        ) : !tablesKnown ? (
                          <p className="text-[12px] text-navy/50">Checking free tables…</p>
                        ) : (
                          <div role="group" aria-label="Table" className="flex flex-col gap-3">
                            <TablePicker tables={tables} takenIds={taken!.ids} chosen={chosenTable} time={time} guests={guests} onToggle={toggleTable} />
                            {chosenIds.length > 0 && (
                              <p className="text-[12px] text-navy/70">
                                Chosen: <b className="text-navy">{tableLabel(chosenTable)}</b>
                                {chosenSeats !== null && <> · {chosenSeats} seats</>}
                                {choiceProblem && <span className="block mt-0.5 text-offer font-semibold">{choiceProblem}</span>}
                              </p>
                            )}
                            <p className="text-[11px] text-navy/45">Crossed-out tables are not free at this time; faded ones are for a bigger group.</p>
                            {freeTables.length === 0 ? (
                              <p className="text-[12px] text-navy/60">No table is free at this time. Please pick another time, or call or WhatsApp us.</p>
                            ) : groupTables.length === 0 ? (
                              <p className="text-[12px] text-navy/60">Only tables for bigger groups are free at this time. Please pick another time, or call or WhatsApp us.</p>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label htmlFor="fc-location" className={`${labelClass} !mb-0`}>Delivery Location *</label>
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
                        id="fc-location"
                        rows={location.length > 45 ? 2 : 1}
                        autoComplete="street-address"
                        maxLength={200}
                        value={location}
                        onChange={(e) => {
                          autoFilled.current = false;
                          setLocation(e.target.value);
                        }}
                        placeholder="Area, building, flat number"
                        className={`${inputClass} resize-none`}
                      />
                      {pin && <p className="mt-1 text-[11px] text-green-700">Location added. Please check the address and add your flat or villa number.</p>}
                      {picking && <MapPicker start={pin} onPick={picked} onClose={() => setPicking(false)} />}
                    </div>
                  )}

                  {/* The fish: one card each (weight, cleaned or unclean, style, spice), "Add
                      Another Fish", then the charges and a note for them all */}
                  <div className="flex flex-col gap-3">
                    {picks.map(({ line: l, fish: f }, i) => {
                      const n = i + 1;
                      const several = lines.length > 1;
                      return (
                        <div key={l.key} className="flex flex-col gap-4 p-4 bg-cream/50 rounded-xl border border-navy/10">
                          <div className="flex items-center gap-3">
                            {f?.image_url ? (
                              <img src={f.image_url} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                            ) : (
                              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-navy/5 text-navy/25"><Waves size={22} /></div>
                            )}
                            <div className="min-w-0 flex-1">
                              <label htmlFor={`fc-fish-${l.key}`} className={labelClass}>{several ? `Fish ${n} *` : "Choose Your Fish *"}</label>
                              <SelectMenu
                                id={`fc-fish-${l.key}`}
                                value={l.id}
                                onChange={(v) => pickFish(l.key, v)}
                                className={inputClass}
                                listHeight={LIST_HEIGHT}
                                searchable
                                searchPlaceholder="Search fish"
                                noMatchText="No fish found"
                                options={fish.map((x) => ({ value: x.id, label: `${x.name}${x.origin ? ` (${x.origin})` : ""}` }))}
                              />
                            </div>
                            {several && (
                              <button
                                type="button"
                                onClick={() => removeLine(l.key)}
                                aria-label={`Remove fish ${n}`}
                                className="self-start -mr-1.5 -mt-1.5 shrink-0 rounded-full p-1.5 text-navy/45 transition-colors hover:bg-offer/10 hover:text-offer"
                              >
                                <X size={17} aria-hidden />
                              </button>
                            )}
                          </div>

                          {/* "Unclean" adds the fish's cleaning charge */}
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label htmlFor={`fc-kg-${l.key}`} className={labelClass}>Weight *</label>
                              <div className="relative">
                                <input
                                  id={`fc-kg-${l.key}`}
                                  type="text"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  maxLength={6}
                                  placeholder="e.g. 1.5"
                                  value={l.kgText}
                                  onChange={(e) => updateLine(l.key, { kgText: e.target.value, kg: typedKg(e.target.value) })}
                                  onFocus={(e) => e.target.select()}
                                  className={`${inputClass} pr-10`}
                                />
                                <span aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[14px] text-navy/50">kg</span>
                              </div>
                            </div>
                            <div>
                              <label htmlFor={`fc-clean-${l.key}`} className={labelClass}>Cleaning *</label>
                              <SelectMenu
                                id={`fc-clean-${l.key}`}
                                value={l.cleaning}
                                onChange={(v) => updateLine(l.key, { cleaning: v as CatchFishChoice["cleaning"] })}
                                className={inputClass}
                                listHeight={LIST_HEIGHT}
                                options={CATCH_CLEANING.map((c) => ({ value: c, label: c === "unclean" && f?.cleaningCharge ? `${cleaningLabel(c)} (+AED ${formatPrice(f.cleaningCharge)})` : cleaningLabel(c) }))}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label htmlFor={`fc-style-${l.key}`} className={labelClass}>Style *</label>
                              <SelectMenu id={`fc-style-${l.key}`} value={l.style} onChange={(v) => updateLine(l.key, { style: v })} className={inputClass} listHeight={LIST_HEIGHT} options={[{ value: "", label: "Choose" }, ...CATCH_STYLES.map(styleOption)]} />
                            </div>
                            <div>
                              <label htmlFor={`fc-spice-${l.key}`} className={labelClass}>Spicy Level</label>
                              <SelectMenu id={`fc-spice-${l.key}`} value={l.spice} onChange={(v) => updateLine(l.key, { spice: v as SpiceLevel | "" })} className={inputClass} listHeight={LIST_HEIGHT} options={[{ value: "", label: "As the chef makes it" }, ...SPICE_LEVELS.map((s) => ({ value: s, label: s }))]} />
                            </div>
                          </div>

                          {f && f.ingredients.length > 0 && (
                            <div>
                              <span className={labelClass}>Ingredients <span className="normal-case tracking-normal font-normal">(tap × to remove)</span></span>
                              <div className="flex flex-wrap gap-2">
                                {f.ingredients.map((ing) => {
                                  const out = l.without.includes(ing);
                                  return (
                                    <button
                                      key={ing}
                                      type="button"
                                      aria-pressed={!out}
                                      aria-label={out ? `Add ${ing} back` : `Remove ${ing}`}
                                      onClick={() => toggleIngredient(l.key, ing)}
                                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                                        out ? "border-navy/10 bg-gray-50 text-navy/35 line-through" : "border-navy/20 bg-white text-navy hover:border-offer hover:text-offer"
                                      }`}
                                    >
                                      {ing}
                                      {out ? <Plus size={13} aria-hidden /> : <X size={13} aria-hidden />}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                        </div>
                      );
                    })}

                    {lines.length < MAX_CATCH_FISH && fish.length > 0 && (
                      <button
                        type="button"
                        onClick={addLine}
                        className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-navy/30 py-3 text-[10px] font-bold uppercase tracking-[2px] text-navy transition-colors hover:border-navy hover:bg-cream/40"
                      >
                        <Plus size={15} aria-hidden /> Add Another Fish
                      </button>
                    )}

                    {/* The charges and their total (the fish's own price is not shown to customers) */}
                    {chargeLines.length > 0 && (
                      <div aria-live="polite" className="flex flex-col gap-1 rounded-xl border border-navy/10 px-4 py-3 text-[13px] text-navy/70">
                        {chargeLines.map((c) => (
                          <p key={c.key} className="flex justify-between gap-3">
                            <span className="min-w-0">{c.label}{c.detail && <> <span className="whitespace-nowrap text-navy/55">{c.detail}</span></>}</span>
                            <span className="whitespace-nowrap">{c.amount == null ? "–" : `AED ${formatPrice(c.amount)}`}</span>
                          </p>
                        ))}
                        <p className="mt-1 flex justify-between gap-3 border-t border-navy/10 pt-2 text-[14px] font-bold text-navy">
                          <span>Total</span>
                          <span className="whitespace-nowrap">{chargesTotal == null ? "–" : `AED ${formatPrice(chargesTotal)}`}</span>
                        </p>
                      </div>
                    )}

                    <div>
                      <label htmlFor="fc-note" className={labelClass}>Note <span className="normal-case tracking-normal font-normal">(optional)</span></label>
                      <textarea
                        id="fc-note"
                        rows={2}
                        maxLength={CATCH_NOTE_MAX}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="e.g. less oil, extra lemon, no coriander"
                        className={`${inputClass} resize-none`}
                      />
                    </div>
                  </div>

                  {orderType === "table" && <QuietPreorderPicker dishes={dishes} value={items} onChange={setItems} />}

                  {error && <p role="alert" className="text-[13px] text-offer bg-offer/5 border border-offer/20 rounded-lg px-4 py-3">{error}</p>}

                  <button
                    type="submit"
                    disabled={status === "sending"}
                    className="w-full bg-navy text-white rounded-lg py-4 font-jost text-[10px] sm:text-[11px] font-bold tracking-[3px] uppercase hover:bg-ocean hover:text-navy transition-colors disabled:opacity-60"
                  >
                    {status === "sending"
                      ? <span className="inline-flex items-center justify-center gap-2"><Spinner size={14} /> Sending...</span>
                      : `${orderType === "table" ? "Book Table" : "Place Take Away Order"}`}
                  </button>

                  <p className="text-[12px] text-navy/50 text-center leading-relaxed">
                    Prefer to talk?{" "}
                    <a href={`tel:${restaurantPhone.replace(/[^\d+]/g, "")}`} className="text-navy font-semibold inline-flex items-center gap-1 hover:text-ocean">
                      <Phone size={12} /> {restaurantPhone}
                    </a>{" "}
                    or{" "}
                    <a href={whatsapp(anyFish ? `Hello, I would like to order ${picks.filter((p) => p.fish).map((p) => `${p.line.kg ? `${kgLabel(p.line.kg)} of ` : ""}${p.fish!.name}`).join(" and ")}` : "Hello, I would like to order the fresh catch")} target="_blank" rel="noopener noreferrer" className="text-navy font-semibold hover:text-ocean">
                      WhatsApp us
                    </a>
                  </p>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>
    </>
  );
}
