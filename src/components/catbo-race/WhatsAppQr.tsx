"use client";

import { useMemo, useSyncExternalStore } from "react";
import { qrMatrix, qrPath } from "@/lib/qr";
import { OTP_REQUEST_TEXT } from "@/lib/game-claims";

// The QR code for the WhatsApp code (the game, delivery, booking): scanned with the customer's own
// phone, it opens our page /get-otp there (src/app/get-otp), which opens our WhatsApp chat with
// "GET OTP" and the page's one-time key typed (otpKey, in the address: not secret, and no phone
// number in it; the key only works from the number the page noted it for). Not wa.me straight away: on an Android phone with both WhatsApp and WhatsApp
// Business, that page lets the customer pick the one with their number.
// The site's own address, read in the browser (empty while drawn on the server: no QR code yet)
const QUIET = 3; // the white margin scanners need, in modules
const noChange = () => () => {};
const origin = () => window.location.origin;

export function WhatsAppQr({ otpKey, className = "" }: { otpKey: string; className?: string }) {
  const site = useSyncExternalStore(noChange, origin, () => "");
  const qr = useMemo(() => {
    const matrix = site && otpKey ? qrMatrix(`${site}/get-otp?k=${encodeURIComponent(otpKey)}`) : null;
    return matrix ? { size: matrix.length + QUIET * 2, path: qrPath(matrix) } : null;
  }, [site, otpKey]);
  if (!qr) return <div aria-hidden className={`aspect-square rounded-xl bg-white ${className}`} />;
  return (
    <svg
      viewBox={`${-QUIET} ${-QUIET} ${qr.size} ${qr.size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR code: opens WhatsApp on your phone with ${OTP_REQUEST_TEXT} ready to send`}
      className={`aspect-square rounded-xl bg-white ${className}`}
    >
      <path d={qr.path} fill="#003049" />
    </svg>
  );
}
