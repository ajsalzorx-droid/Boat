import type { Metadata } from "next";
import GetOtpClient from "./GetOtpClient";

// Opened by the QR code on the "verify your number" step (src/components/catbo-race/WhatsAppQr.tsx):
// the customer's phone opens our WhatsApp chat from here with "GET OTP" typed. On Android it offers
// WhatsApp or WhatsApp Business, for a phone with both. Not a page for search engines.
export const metadata: Metadata = { title: "Get your code | Boat Seafood", robots: { index: false, follow: false } };

export default function GetOtpPage() {
  return <GetOtpClient />;
}
