"use client";

import { OTP_REQUEST_TEXT, otpRequestText } from "@/lib/game-claims";
import { WHATSAPP_DISPLAY } from "@/lib/whatsapp";
import { openWhatsApp } from "@/lib/open-whatsapp";
import WhatsAppPicker from "@/components/WhatsAppPicker";

// WhatsApp or WhatsApp Business, for a phone with both: the customer picks the one with their
// number (src/components/WhatsAppPicker.tsx). On a computer one "Open WhatsApp" button.
// otpKey: the website's one-time key from the QR code; without it (opened by hand, an old link)
// there is nothing to send, since "GET OTP" alone gets no code
export default function GetOtpClient({ otpKey }: { otpKey: string | null }) {
  const text = otpKey ? otpRequestText(otpKey) : null;
  return (
    <main className="min-h-dvh flex items-center justify-center bg-navy px-5 py-12 text-cream">
      <div className="w-full max-w-sm text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- the small logo, as elsewhere */}
        <img src="/logo.webp" alt="Boat Seafood" width={64} height={64} className="mx-auto mb-6 h-16 w-auto" />
        {text ? (
          <>
            {/* The same words as the "Open WhatsApp" sheet (WhatsAppPickerSheet), so both ways look alike */}
            <h1 className="font-playfair text-3xl font-bold mb-3">Which WhatsApp?</h1>
            <p className="mb-8 text-[14px] leading-relaxed text-cream/70">
              Choose the one with the number you typed on our website. We open it with the <b className="whitespace-nowrap text-cream">{OTP_REQUEST_TEXT}</b> message typed: just send it
              {WHATSAPP_DISPLAY ? <> to <span className="whitespace-nowrap">{WHATSAPP_DISPLAY}</span></> : null}.
            </p>
            <WhatsAppPicker text={text} onPick={(app) => openWhatsApp(text, app)} />
            <p className="mt-8 text-[12px] leading-snug text-cream/45">We reply with a 6-digit code. Type it on the website within 1 minute.</p>
          </>
        ) : (
          <>
            <h1 className="font-playfair text-3xl font-bold mb-3">Scan the QR code again</h1>
            <p className="text-[14px] leading-relaxed text-cream/70">
              This link has no request in it. On our website, type your number and scan the QR code shown there with this phone, or tap the WhatsApp button there.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
