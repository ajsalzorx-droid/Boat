"use client";

import { openWhatsApp, useAndroid } from "@/lib/open-whatsapp";
import type { WhatsAppApp } from "@/lib/whatsapp";

// Under an "Open WhatsApp" button, on Android only: a phone with both WhatsApp and WhatsApp
// Business may open the wrong one (the one without the number typed on our site, so no code
// comes). These open the one asked for. (On iPhone, iOS asks which one by itself.)
export default function WhatsAppChoice({ text, onOpen, className = "" }: { text: string; onOpen?: (app: WhatsAppApp) => void | Promise<void>; className?: string }) {
  const android = useAndroid();
  if (!android) return null;
  // onOpen: the page opens it itself (and notes the request first); else opened here
  const open = (app: WhatsAppApp) => (onOpen ? onOpen(app) : openWhatsApp(text, app));
  const link = "font-semibold text-navy underline underline-offset-2 hover:text-ocean";
  return (
    <p className={`text-[12px] leading-snug text-navy/60 ${className}`}>
      Wrong WhatsApp opened? Open{" "}
      <button type="button" onClick={() => open("whatsapp")} className={link}>
        WhatsApp
      </button>{" "}
      or{" "}
      <button type="button" onClick={() => open("business")} className={link}>
        WhatsApp Business
      </button>
    </p>
  );
}
