import type { Metadata } from "next";
import { isOtpKey } from "@/lib/game-claims";
import GetOtpClient from "./GetOtpClient";

// Opened by the QR code on the "verify your number" step (src/components/catbo-race/WhatsAppQr.tsx):
// the customer's phone opens our WhatsApp chat from here with "GET OTP" and the page's one-time key
// typed (?k=, src/lib/game-otp.ts). On Android it offers WhatsApp or WhatsApp Business, for a phone
// with both. Not a page for search engines.
export const metadata: Metadata = { title: "Get your code | Boat Seafood", robots: { index: false, follow: false } };

export default async function GetOtpPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const k = (await searchParams).k;
  return <GetOtpClient otpKey={isOtpKey(k) ? k : null} />;
}
