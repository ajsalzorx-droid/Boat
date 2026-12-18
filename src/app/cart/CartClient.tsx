"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, ShoppingBag, ShoppingCart, Trash2, Truck, UtensilsCrossed } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import DeliveryCheckout, { bigButton, Stepper } from "@/components/DeliveryCheckout";
import { MAX_CART_QTY, useCart } from "@/context/CartContext";
import { formatPrice, unitPrice } from "@/lib/offers";
import { CartLineChoicePanel, CartLineChoices } from "@/components/DishChoicePicker";

type Way = "delivery" | "takeaway" | "booking";

const WAYS: { value: Way; label: string; icon: typeof Truck }[] = [
  { value: "delivery", label: "Delivery", icon: Truck },
  { value: "takeaway", label: "Take Away", icon: ShoppingBag }, // collected at the restaurant
  { value: "booking", label: "Table Booking", icon: CalendarDays },
];

export default function CartClient() {
  const router = useRouter();
  const { cart, updateQuantity, removeFromCart, clearCart, cartTotal, cartCount } = useCart();
  const [way, setWay] = useState<Way>("delivery");
  const [placed, setPlaced] = useState(false); // a delivery or take away went out: its thank-you stays on screen
  const [editing, setEditing] = useState<string | null>(null); // the line (uid) whose choices are open
  // The cart is read from this device after the first render: until then, nothing is "empty"
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 0);
    return () => clearTimeout(t);
  }, []);

  const lines = cart.map((c) => ({ id: c.item.id, name: c.item.name, quantity: c.quantity, price: unitPrice(c.item), ...c.choices }));
  const empty = ready && !cart.length && !placed;

  return (
    <>
      <Navbar />
      <main className="min-h-dvh bg-[#F7F3EA] px-4 sm:px-6 pt-[124px] pb-16 md:pt-[175px] text-navy">
        <div className="mx-auto max-w-6xl">
          <h1 className="font-playfair text-4xl md:text-5xl font-bold mb-2 flex items-center gap-3">
            <ShoppingCart size={34} className="text-ocean" aria-hidden /> Your Cart
          </h1>
          <p className="mb-8 text-[15px] text-navy/60">
            {cartCount ? `${cartCount} ${cartCount === 1 ? "dish" : "dishes"} · AED ${formatPrice(cartTotal)}` : placed ? "Thank you for your order." : " "}
          </p>

          {/* Not before the device's cart (and saved name) are read: the server has neither */}
          {!ready ? (
            <div className="h-64" aria-hidden />
          ) : empty ? (
            <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
              <UtensilsCrossed size={40} className="mx-auto mb-4 text-navy/25" aria-hidden />
              <h2 className="font-playfair text-2xl font-bold mb-2">Your cart is empty</h2>
              <p className="mb-6 text-[15px] text-navy/60">Open a dish on the menu and choose “Add to order” → “Add to cart”.</p>
              <Link href="/menu" className={`${bigButton} mx-auto max-w-xs bg-navy text-cream no-underline hover:bg-ocean hover:text-navy`}>
                See the menu
              </Link>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[1fr_440px] items-start">
              {/* The dishes */}
              {!placed && (
                <section aria-label="Dishes in your cart" className="rounded-2xl bg-white shadow-sm">
                  <ul className="divide-y divide-navy/10">
                    {cart.map((line) => {
                      const { key, item, quantity } = line;
                      const price = unitPrice(item);
                      return (
                        <li key={line.uid} className="p-4 sm:p-5">
                          <div className="flex items-start gap-4">
                          <div className="h-16 w-16 sm:h-20 sm:w-20 shrink-0 overflow-hidden rounded-xl bg-navy/5">
                            {item.image && <img src={item.image} alt="" className="h-full w-full object-cover" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[15px] leading-snug break-words">{item.name}</p>
                            <CartLineChoices line={line} open={editing === line.uid} onToggle={() => setEditing(editing === line.uid ? null : line.uid)} />
                            <p className="text-[13px] text-navy/55">
                              AED {formatPrice(price)} each
                              {item.discount ? <span className="ml-2 font-semibold text-offer">{item.discount}% off</span> : null}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-3 sm:hidden">
                              <Stepper value={quantity} name={item.name} onLess={() => updateQuantity(key, -1)} onMore={() => quantity < MAX_CART_QTY && updateQuantity(key, 1)} />
                            </div>
                          </div>
                          <div className="hidden sm:block">
                            <Stepper value={quantity} name={item.name} onLess={() => updateQuantity(key, -1)} onMore={() => quantity < MAX_CART_QTY && updateQuantity(key, 1)} />
                          </div>
                          <div className="flex flex-col items-end gap-2">
                            <span className="font-jost text-[15px] font-semibold whitespace-nowrap">AED {formatPrice(Math.round(price * quantity * 100) / 100)}</span>
                            <button type="button" onClick={() => removeFromCart(key)} aria-label={`Remove ${item.name}`} className="p-1.5 text-navy/40 hover:text-offer">
                              <Trash2 size={16} aria-hidden />
                            </button>
                          </div>
                          </div>
                          {editing === line.uid && <CartLineChoicePanel line={line} className="mt-3" />}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="flex items-center justify-between gap-4 border-t border-navy/10 p-4 sm:p-5">
                    <Link href="/menu" className="text-[11px] font-bold uppercase tracking-[2px] text-ocean hover:text-navy">+ Add more dishes</Link>
                    <span className="font-jost text-lg font-semibold">Total AED {formatPrice(cartTotal)}</span>
                  </div>
                </section>
              )}

              {/* How: delivery or take away (the form is here), or a table booking (the booking form, with these dishes) */}
              <section aria-label="Checkout" className={`rounded-2xl bg-white shadow-sm overflow-hidden ${placed ? "lg:col-span-2 max-w-xl w-full mx-auto" : ""}`}>
                {!placed && (
                  <div role="tablist" aria-label="How would you like it?" className="grid grid-cols-3 border-b border-navy/10">
                    {WAYS.map((w) => (
                      <button
                        key={w.value}
                        type="button"
                        role="tab"
                        aria-selected={way === w.value}
                        onClick={() => setWay(w.value)}
                        className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-1 py-4 text-[10px] font-bold uppercase tracking-[1.5px] sm:tracking-[2px] text-center border-b-2 transition-colors ${
                          way === w.value ? "border-navy text-navy bg-cream/40" : "border-transparent text-navy/50 hover:text-navy"
                        }`}
                      >
                        <w.icon size={15} aria-hidden /> {w.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="p-4 sm:p-6">
                  {way !== "booking" || placed ? (
                    <DeliveryCheckout
                      key={way} // its own form (and thank-you) for delivery and take away
                      takeaway={way === "takeaway"}
                      showTitle={false}
                      lines={lines}
                      onPlaced={() => {
                        setPlaced(true);
                        clearCart();
                      }}
                      onDone={() => router.push("/menu")}
                      doneLabel="Back to the menu"
                    />
                  ) : (
                    <div className="flex flex-col">
                      <p className="mb-6 text-[15px] text-navy/65 leading-relaxed">
                        Book a table and your {cartCount === 1 ? "dish is" : `${cartCount} dishes are`} pre-ordered, ready when you come. Choose the date, time and table next; we confirm it on WhatsApp.
                      </p>
                      <Link href="/book?cart" className={`${bigButton} bg-navy text-cream no-underline hover:bg-ocean hover:text-navy`}>
                        Book a table · AED {formatPrice(cartTotal)}
                      </Link>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
