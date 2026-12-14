"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, MessageCircle, X } from "lucide-react";
import { WHATSAPP_DISPLAY, type WhatsAppApp } from "@/lib/whatsapp";
import { isIos, useDevice } from "@/lib/open-whatsapp";
import { copyText } from "@/lib/copy-text";
import { OTP_REQUEST_TEXT } from "@/lib/game-claims";

// "Which WhatsApp has your number?": WhatsApp or WhatsApp Business, for a phone with both (only
// the one with the number typed on our site gets the code). onPick opens it (and notes the
// request first); app is left out on computers, where only WhatsApp Web / Desktop opens.
// - Android: each button opens that app for sure.
// - iPhone: no link can pick the app (iOS opens one by itself). "WhatsApp" opens the usual
//   link; "WhatsApp Business" copies the request (text: "GET OTP" and the page's one-time key)
//   and shows how to send it from Business by hand.
// Used on the /get-otp page and in WhatsAppPickerSheet (booking, delivery, the game).
export default function WhatsAppPicker({ text, onPick }: { text: string; onPick: (app?: WhatsAppApp) => void }) {
  const device = useDevice();
  const [steps, setSteps] = useState(false); // iPhone, WhatsApp Business: the copy steps
  const [picked, setPicked] = useState<WhatsAppApp | null>(null);
  const [copied, setCopied] = useState<"text" | "number" | null>(null);

  const copy = async (what: "text" | "number") => {
    if (await copyText(what === "text" ? text : WHATSAPP_DISPLAY)) {
      setCopied(what);
      setTimeout(() => setCopied((c) => (c === what ? null : c)), 2500);
    }
  };
  const pick = (app: WhatsAppApp) => {
    setPicked(app);
    if (device === "ios" && app === "business") {
      copy("text"); // during the tap, so the browser allows it
      setSteps(true);
    } else setSteps(false);
    onPick(app);
  };

  const button = "flex w-full items-center justify-center gap-2 rounded-lg px-6 py-4 text-[12px] font-bold uppercase tracking-[2px] transition-colors";
  if (device === "other") {
    return (
      <button type="button" onClick={() => onPick()} className={`${button} bg-[#25D366] text-white hover:bg-[#1ebe5b]`}>
        <MessageCircle size={18} aria-hidden /> Open WhatsApp
      </button>
    );
  }
  const copyButton = "inline-flex items-center gap-1 rounded-md border border-cream/25 px-2 py-0.5 font-semibold text-cream hover:border-[#25D366] hover:text-[#25D366]";
  return (
    <div className="flex flex-col gap-3 text-left">
      <button type="button" onClick={() => pick("whatsapp")} className={`${button} bg-[#25D366] text-white hover:bg-[#1ebe5b]`}>
        <MessageCircle size={18} aria-hidden /> WhatsApp
      </button>
      <button type="button" onClick={() => pick("business")} className={`${button} border border-[#25D366] text-[#25D366] hover:bg-[#25D366] hover:text-white`}>
        <MessageCircle size={18} aria-hidden /> WhatsApp Business
      </button>

      {steps ? (
        <ol className="mt-2 flex flex-col gap-2 rounded-lg border border-cream/15 bg-cream/5 p-4 text-[13px] leading-snug text-cream/80">
          <li className="flex items-center gap-2">
            <Check size={15} className="shrink-0 text-[#25D366]" aria-hidden />
            <span>
              <b className="text-cream">{text}</b> is copied.{" "}
              <button type="button" onClick={() => copy("text")} className="underline underline-offset-2">
                {copied === "text" ? "Copied ✓" : "Copy again"}
              </button>
            </span>
          </li>
          <li>1. Open the <b className="text-cream">WhatsApp Business</b> app on this iPhone.</li>
          <li>
            2. Open the chat with{" "}
            <button type="button" onClick={() => copy("number")} className={copyButton}>
              {copied === "number" ? <><Check size={12} aria-hidden /> copied</> : <><Copy size={12} aria-hidden /> {WHATSAPP_DISPLAY}</>}
            </button>
          </li>
          <li>3. Paste and send it. We reply with your code.</li>
        </ol>
      ) : device === "ios" && picked === "whatsapp" ? (
        <p className="text-center text-[12px] leading-snug text-cream/55">iPhone opened WhatsApp Business instead? Tap WhatsApp Business above.</p>
      ) : null}
    </div>
  );
}

// The picker in a sheet over the page (from the bottom on phones), for the "Open WhatsApp" buttons.
// Drawn on <body>, so a moving (transformed) form around it can't trap it
export function WhatsAppPickerSheet({
  show,
  phone,
  text,
  onPick,
  onClose,
}: {
  show: boolean;
  phone?: string;
  text: string; // what WhatsApp opens with: "GET OTP" and the page's one-time key
  onPick: (app?: WhatsAppApp) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!show) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [show, onClose]);
  if (!show) return null;
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-navy/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wa-picker-title"
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-navy px-6 pb-8 pt-7 text-center text-cream shadow-2xl sm:max-w-sm sm:rounded-2xl"
      >
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-full p-2 text-cream/60 hover:text-cream">
          <X size={20} aria-hidden />
        </button>
        <h2 id="wa-picker-title" className="mb-2 font-playfair text-2xl font-bold">Which WhatsApp?</h2>
        <p className="mb-6 text-[14px] leading-relaxed text-cream/70">
          Choose the one with {phone ? <b className="whitespace-nowrap text-cream">{phone}</b> : "the number you typed"}. We open it with the <b className="whitespace-nowrap text-cream">{OTP_REQUEST_TEXT}</b> message typed: just send it.
        </p>
        {/* Closes once WhatsApp opens; stays for the iPhone Business steps */}
        <WhatsAppPicker
          text={text}
          onPick={(app) => {
            onPick(app);
            if (!(isIos() && app === "business")) onClose();
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
