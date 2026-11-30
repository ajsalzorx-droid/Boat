import type { Metadata } from "next";
import CartClient from "./CartClient";

// The cart: dishes added from the menu ("Add to order" -> Add to cart), sent as a delivery or as a
// table booking's pre-order. The cart lives on the visitor's device (src/context/CartContext.tsx).
export const metadata: Metadata = { title: "Your Cart | Boat Seafood Restaurant", robots: { index: false } };

export default function CartPage() {
  return <CartClient />;
}
