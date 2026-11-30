import type { Metadata } from "next";
import MyOrdersClient from "./MyOrdersClient";

// My Orders: a customer's table bookings and deliveries, by their WhatsApp number (verified on
// the device first, see ./actions.ts). Private to each customer, so not for search engines.
export const metadata: Metadata = { title: "My Orders | Boat Seafood Restaurant", robots: { index: false } };

export default function MyOrdersPage() {
  return <MyOrdersClient />;
}
