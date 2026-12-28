"use client";

import { useEffect, useState } from "react";
import { Banknote, Check, UtensilsCrossed, Users } from "lucide-react";
import { placeTableOrder, tableOrderSetup } from "../actions";
import PreorderPicker, { type PreorderDish } from "@/app/book/PreorderPicker";
import { formatTime, tableLabel, type Table, type PreorderLine } from "@/lib/bookings";
import { formatPrice } from "@/lib/offers";
import { actionFailed, confirmDialog } from "../client-helpers";
import { toast } from "../Toaster";
import Spinner from "@/components/Spinner";
import { SkeletonCards } from "../Skeleton";
import { useBusy } from "../use-busy";

// Admin / Reception -> Table Order: the desk takes an order for guests already sitting at a table.
// The same dish picker as the booking form, and the order is saved and priced exactly like a
// guest's own order from the QR code at the table (src/app/admin/actions.ts -> placeTableOrder),
// so it goes to the kitchen screen and into the day's orders.
//
// A table with a booking now or later today asks whose food it is: the order is filed under that booking,
// so Table Booking shows it with its WhatsApp messages. The guests sitting there now are chosen already.
const WALK_IN = "walk-in";

export default function TableOrderPage() {
  const [setup, setSetup] = useState<{ tables: Table[]; dishes: PreorderDish[]; guestOf: Record<string, string>; bookingsOf: Record<string, { id: string; name: string; time: string; seated: boolean }[]> } | null>(null);
  const [table, setTable] = useState("");
  const [picked, setPicked] = useState<string | null>(null); // whose order: a booking's id, WALK_IN, null = not chosen by hand
  const [lines, setLines] = useState<PreorderLine[]>([]);
  const busy = useBusy();

  // The tables, the live menu and who is sitting where: loaded once, and again after an order
  // (a booking may have started at another table since)
  const [reloadKey, setReloadKey] = useState(0);
  const [failed, setFailed] = useState<string | null>(null); // why the page could not load
  const load = () => setReloadKey((k) => k + 1);
  useEffect(() => {
    let stopped = false;
    tableOrderSetup()
      .catch(() => ({ ok: false as const, error: "Could not load the tables and the menu. Please check the connection." }))
      .then((res) => {
        if (stopped) return;
        if (res.ok && res.data) setSetup(res.data);
        setFailed(res.ok ? null : res.error);
      });
    return () => {
      stopped = true;
    };
  }, [reloadKey]);

  const dishById = new Map((setup?.dishes ?? []).map((d) => [d.id, d]));
  const total = lines.reduce((sum, l) => sum + (dishById.get(l.id)?.offerPrice ?? 0) * l.quantity, 0);
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  const bookings = (table && setup?.bookingsOf[table]) || [];
  const known = picked === WALK_IN || bookings.some((b) => b.id === picked);
  const whose = known ? picked : (bookings.find((b) => b.seated)?.id ?? null);
  const guest = bookings.find((b) => b.id === whose)?.name;

  const send = async () => {
    if (!table) return toast("Please choose a table first.");
    if (bookings.length && !whose) return toast("Please choose who this order is for.");
    if (!count) return toast("Please add at least one dish.");
    const ok = await confirmDialog({
      title: `Send this order to the kitchen?`,
      text: `${count} ${count === 1 ? "dish" : "dishes"} for ${tableLabel(table)}${guest ? ` (${guest})` : ""}. The kitchen screen gets it at once. The prices are checked again on the server.`,
      confirmText: "Send to kitchen",
    });
    if (!ok) return;
    const res = await busy.run("send", () => placeTableOrder(table, lines.map((l) => ({ ...l })), bookings.length ? (whose === WALK_IN ? null : whose) : undefined));
    if (!res || actionFailed(res)) return;
    toast(`Order sent for ${res.ok && res.data ? res.data.table : tableLabel(table)}`);
    setLines([]);
    setPicked(null);
    load(); // a booking may have started at another table since
  };

  if (!setup && failed)
    return (
      <div role="alert" className="p-10 text-center bg-white rounded-xl border border-gray-100">
        <p className="text-gray-500">{failed}</p>
        <button type="button" onClick={load} className="mt-4 px-5 py-2.5 bg-navy text-white rounded-lg text-sm font-medium hover:bg-navy-light transition-colors">Try again</button>
      </div>
    );
  if (!setup) return <SkeletonCards />;

  // Only tables the admin has not put out of use
  const choices = setup.tables.filter((t) => t.status !== "unavailable");

  return (
    <div className="max-w-3xl">
      <h1 className="font-playfair text-2xl md:text-3xl font-bold text-navy">Table Order</h1>
      <p className="mt-1 text-sm text-gray-500">
        For guests already at a table who are not ordering from the QR code themselves. It goes to the kitchen like any
        other table order.
      </p>

      <div className="mt-6 bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
        <label htmlFor="table-pick" className="block text-xs font-bold uppercase tracking-wider text-gray-500">
          Table
        </label>
        <select
          id="table-pick"
          value={table}
          onChange={(e) => {
            setTable(e.target.value);
            setPicked(null);
          }}
          className="mt-2 w-full rounded-lg border border-gray-200 px-3 py-2.5 text-navy focus:border-ocean focus:outline-none"
        >
          <option value="">Choose a table...</option>
          {choices.map((t) => (
            <option key={t.id} value={t.id}>
              {tableLabel(t.id)}
              {setup.guestOf[t.id] ? ` — ${setup.guestOf[t.id]}` : ""}
            </option>
          ))}
        </select>
        {bookings.length > 0 && (
          <fieldset className="mt-4">
            <legend className="text-xs font-bold uppercase tracking-wider text-gray-500">Who is this order for?</legend>
            <div className="mt-2 flex flex-col gap-2">
              {[...bookings.map((b) => ({ id: b.id, text: b.name, sub: `Booking at ${formatTime(b.time)}${b.seated ? " · at the table now" : ""}` })), { id: WALK_IN, text: "Other guests", sub: "Without a booking" }].map((o) => (
                <label key={o.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm ${whose === o.id ? "border-navy bg-navy/5" : "border-gray-200 hover:border-gray-300"}`}>
                  <input type="radio" name="whose" checked={whose === o.id} onChange={() => setPicked(o.id)} className="accent-navy" />
                  <span className="min-w-0">
                    <span className="block font-semibold text-navy">{o.text}</span>
                    <span className="block text-xs text-gray-500">{o.sub}</span>
                  </span>
                </label>
              ))}
            </div>
            {guest && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <Users size={14} aria-hidden /> The order goes under {guest}&rsquo;s booking
              </p>
            )}
          </fieldset>
        )}
      </div>

      <div className="mt-4 bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
        <PreorderPicker dishes={setup.dishes} value={lines} onChange={setLines} />
      </div>

      <div className="mt-4 bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6 flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-1.5 text-sm text-gray-500">
          <UtensilsCrossed size={16} aria-hidden /> {count} {count === 1 ? "dish" : "dishes"}
        </span>
        <span className="ml-auto flex items-center gap-2 text-sm text-gray-500">
          <Banknote size={18} aria-hidden /> Total
          <span className="font-playfair text-xl font-bold text-navy whitespace-nowrap">AED {formatPrice(total)}</span>
        </span>
        <button
          onClick={send}
          disabled={busy.is("send") || !table || !count}
          className="w-full sm:w-auto flex items-center justify-center gap-1.5 bg-green-500 hover:bg-green-600 text-white px-5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {busy.is("send") ? (
            <>
              <Spinner /> Sending...
            </>
          ) : (
            <>
              <Check size={15} /> Send to kitchen
            </>
          )}
        </button>
      </div>
      <p className="mt-2 text-[11px] text-gray-400">
        The total above is what the menu shows now; the server prices every dish again when the order is sent.
      </p>
    </div>
  );
}
