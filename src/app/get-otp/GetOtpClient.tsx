"use client";

import { MessageCircle } from "lucide-react";
import { OTP_REQUEST_TEXT } from "@/lib/game-claims";
import { WHATSAPP_DISPLAY } from "@/lib/whatsapp";
import { openWhatsApp, useAndroid } from "@/lib/open-whatsapp";
import WhatsAppChoice from "@/components/WhatsAppChoice";

// On Android: one button for each app, so a phone with both opens the one with the customer's
// number. Elsewhere one button; on iPhone the message and number can also be copied (iOS picks the app itself).
export default function GetOtpClient() {
  const android = useAndroid();
  const button = "flex w-full items-center justify-center gap-2 rounded-lg px-6 py-4 text-[12px] font-bold uppercase tracking-[2px] transition-colors";
  return (
    <main className="min-h-dvh flex items-center justify-center bg-navy px-5 py-12 text-cream">
      <div className="w-full max-w-sm text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- the small logo, as elsewhere */}
        <img src="/logo.webp" alt="Boat Seafood" width={64} height={64} className="mx-auto mb-6 h-16 w-auto" />
        <h1 className="font-playfair text-3xl font-bold mb-3">Get your code</h1>
        <p className="mb-2 text-[15px] leading-relaxed text-cream/75">
          Send <b className="text-cream">{OTP_REQUEST_TEXT}</b> to us on WhatsApp{WHATSAPP_DISPLAY ? <> ({WHATSAPP_DISPLAY})</> : null}. We reply with your 6-digit code.
        </p>
        <p className="mb-8 text-[13px] leading-snug text-cream/55">
          Send it from the WhatsApp with the number you typed on our website.
        </p>
        {android ? (
          <div className="flex flex-col gap-3">
            <button type="button" onClick={() => openWhatsApp(OTP_REQUEST_TEXT, "whatsapp")} className={`${button} bg-[#25D366] text-white hover:bg-[#1ebe5b]`}>
              <MessageCircle size={18} aria-hidden /> WhatsApp
            </button>
            <button type="button" onClick={() => openWhatsApp(OTP_REQUEST_TEXT, "business")} className={`${button} border border-[#25D366] text-[#25D366] hover:bg-[#25D366] hover:text-white`}>
              <MessageCircle size={18} aria-hidden /> WhatsApp Business
            </button>
          </div>
        ) : (
          <>
            <button type="button" onClick={() => openWhatsApp(OTP_REQUEST_TEXT)} className={`${button} bg-[#25D366] text-white hover:bg-[#1ebe5b]`}>
              <MessageCircle size={18} aria-hidden /> Open WhatsApp
            </button>
            {/* iPhone with both apps: iOS picks one itself, so copying is offered */}
            <WhatsAppChoice text={OTP_REQUEST_TEXT} tone="dark" className="mt-4" />
          </>
        )}
        <p className="mt-8 text-[12px] leading-snug text-cream/45">Then go back to the website and type the code there.</p>
      </div>
    </main>
  );
}
