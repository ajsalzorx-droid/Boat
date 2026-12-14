"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Check, MessageCircle, ShieldCheck } from "lucide-react";
import { newOtpKey, OTP_REQUEST_TEXT, otpRequestText } from "@/lib/game-claims";
import { WHATSAPP_DISPLAY, type WhatsAppApp } from "@/lib/whatsapp";
import { isAndroid, isIos, openWhatsApp } from "@/lib/open-whatsapp";
import { WhatsAppPickerSheet } from "./WhatsAppPicker";
import { CodeTimerNote, pointTo, useCodeTimer } from "./CodeTimer";
import WhatsAppChoice from "./WhatsAppChoice";
import { devPhoneCode, requestPhoneCode, verifyPhoneCode } from "@/lib/phone-actions";
import { WhatsAppQr } from "./catbo-race/WhatsAppQr";

// "Verify your WhatsApp number", in the delivery and booking forms: the customer sends "GET OTP"
// with this page's one-time key to our WhatsApp (the button and the QR code open it with that
// typed; "GET OTP" typed by hand gets no code), we reply with a 6-digit code in that chat
// (the game's code system, src/lib/game-otp.ts), they type it here. Then the number is remembered on
// this device for 2 days (src/lib/phone-verify.ts) and onVerified sends the order or booking.
// everyTime: table bookings and delivery orders, which ask for a new code each time

const CODE_DIGITS = 6;

export default function PhoneVerify({ phone, onVerified, onBack, everyTime = false }: { phone: string; onVerified: () => void | Promise<void>; onBack: () => void; everyTime?: boolean }) {
  const [opened, setOpened] = useState(false);
  const [picking, setPicking] = useState(false); // phones: "WhatsApp or WhatsApp Business?"
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const askRef = useRef<HTMLDivElement>(null); // step 1's Open WhatsApp button and QR code ("Get a new code" points here)
  const timer = useCodeTimer(phone, !done); // the code's 1 minute, counted down under the code box
  // This page's one-time key: WhatsApp opens with "GET OTP <key>", and only that, from this number,
  // gets a code, once (src/lib/game-otp.ts). Made on arrival (this step only shows after a tap, never
  // on the server), and again each time a code arrives: the button, the text and the QR code then
  // carry the new key, ready for "Get a new code"
  const [otpKey, setOtpKey] = useState(newOtpKey);
  const requestText = otpRequestText(otpKey);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a code arrived (the timer polls for it): the key is used up
    if (timer.sent !== null) setOtpKey(newOtpKey());
  }, [timer.sent]);

  useEffect(() => {
    if (opened) codeRef.current?.focus();
  }, [opened]);

  // The key is noted for this number on arrival, so the QR code works too (without the button)
  useEffect(() => {
    requestPhoneCode(phone, otpKey).catch(() => {});
  }, [phone, otpKey]);

  // app: WhatsApp or WhatsApp Business (WhatsAppPicker, WhatsAppChoice); left out, the phone's choice
  const open = (app?: WhatsAppApp) => {
    requestPhoneCode(phone, otpKey).catch(() => {}); // the 15 minutes start again
    openWhatsApp(requestText, app);
    setOpened(true);
    devPhoneCode(phone).catch(() => {}); // on a developer's computer only: the code shows in the terminal
  };

  // Phones: "WhatsApp or WhatsApp Business?" first; computers: WhatsApp Web straight away
  const openOrPick = () => (isAndroid() || isIos() ? setPicking(true) : open());

  const check = async (typed = code) => {
    const digits = typed.replace(/\D/g, "");
    if (digits.length !== CODE_DIGITS) return setError(`Please enter the ${CODE_DIGITS}-digit code.`);
    setError(null);
    setChecking(true);
    let res: Awaited<ReturnType<typeof verifyPhoneCode>>;
    try {
      res = await verifyPhoneCode(phone, digits);
    } catch {
      res = { ok: false, error: "Could not check the code. Please try again." };
    }
    if (!res.ok) {
      setChecking(false);
      return setError(res.error);
    }
    setDone(true);
    await onVerified();
    setChecking(false);
  };

  const step = "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-[11px] font-bold text-cream";

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="flex flex-col">
      <button type="button" onClick={onBack} className="mb-5 inline-flex w-fit items-center gap-2 text-[10px] font-bold uppercase tracking-[2.5px] text-navy/60 hover:text-navy">
        <ArrowLeft size={14} aria-hidden /> Back
      </button>
      <h2 className="font-playfair text-2xl sm:text-3xl font-bold leading-tight mb-2 flex items-center gap-3 text-navy">
        <ShieldCheck size={26} className="text-ocean shrink-0" aria-hidden /> Verify your number
      </h2>
      <p className="mb-6 text-[14px] text-navy/65 leading-relaxed">
        We send your updates on WhatsApp, so we check it is your number.{everyTime ? " We ask for a new code each time." : " After that, this phone is remembered for 2 days."}
      </p>

      <ol className="flex flex-col gap-5">
        <li className="flex gap-3">
          <span className={step}>1</span>
          <div className="flex-1 min-w-0">
            <p className="text-[14px] text-navy">
              {/* The one-time key is not shown: the button and the QR code type it in, and "GET OTP" typed by
                  hand gets no code (src/lib/game-otp.ts) */}
              Send <b className="whitespace-nowrap">{OTP_REQUEST_TEXT}</b> to us on WhatsApp{WHATSAPP_DISPLAY ? <> (<span className="whitespace-nowrap">{WHATSAPP_DISPLAY}</span>)</> : null} from <b className="whitespace-nowrap">{phone}</b>, with the button or the QR code below.
            </p>
            {/* Two WhatsApps on one phone (personal and Business): only the one with this number gets the code */}
            <p className="mt-1 text-[12px] leading-snug text-navy/55">Two WhatsApps on this phone? Send it from the one with this number.</p>
            <div ref={askRef} className="mt-3 flex flex-wrap items-center gap-4 rounded-lg transition-shadow">
              <button
                type="button"
                onClick={() => openOrPick()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#25D366] px-5 py-3 text-[11px] font-bold uppercase tracking-[2px] text-white transition-colors hover:bg-[#1ebe5b]"
              >
                <MessageCircle size={16} aria-hidden /> {opened ? "Open WhatsApp again" : "Open WhatsApp"}
              </button>
              {/* Scanned with the phone that has the WhatsApp (a computer, or another phone): WhatsApp
                  opens there with GET OTP typed. On every screen, also phones */}
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-bold uppercase tracking-[2px] text-navy/40">or</span>
                <WhatsAppQr otpKey={otpKey} className="w-24 shrink-0 border border-navy/10 p-1" />
                <span className="max-w-[8rem] text-[12px] leading-snug text-navy/60">Scan with the phone that has your WhatsApp</span>
              </div>
            </div>
            <WhatsAppChoice text={requestText} onOpen={(app) => open(app)} className="mt-2" />
            {/* Phones: which WhatsApp, before it opens (a phone may have both) */}
            <WhatsAppPickerSheet show={picking} phone={phone} text={requestText} onPick={open} onClose={() => setPicking(false)} />
          </div>
        </li>
        <li className="flex gap-3">
          <span className={step}>2</span>
          <div className="flex-1 min-w-0">
            <label htmlFor="verify-code" className="block text-[14px] text-navy mb-2">
              Type the {CODE_DIGITS}-digit code we reply with:
            </label>
            <div className="flex gap-2">
              <input
                ref={codeRef}
                id="verify-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={CODE_DIGITS}
                value={code}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").slice(0, CODE_DIGITS);
                  setCode(digits);
                  if (digits.length === CODE_DIGITS && !checking) check(digits); // a pasted code goes straight away
                }}
                placeholder="••••••"
                className="w-36 min-w-0 shrink rounded-lg border border-navy/20 bg-white px-3.5 py-2.5 text-center font-jost text-[20px] tracking-[6px] text-navy placeholder:text-navy/25 focus:border-navy focus:ring-2 focus:ring-ocean/40 outline-none"
              />
              <button
                type="button"
                onClick={() => check()}
                disabled={checking || done}
                className="flex-1 flex items-center justify-center gap-2 rounded-lg bg-navy px-4 text-[11px] font-bold uppercase tracking-[2px] text-cream transition-colors hover:bg-ocean hover:text-navy disabled:opacity-60"
              >
                {done ? <><Check size={15} aria-hidden /> Verified</> : checking ? "Checking..." : "Verify"}
              </button>
            </div>
            {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-offer">{error}</p>}
            {!done && (
              <CodeTimerNote
                timer={timer}
                request={OTP_REQUEST_TEXT}
                onResend={() => {
                  // The notice says "scan the QR code or tap Open WhatsApp"; step 1 is shown and outlined
                  setCode("");
                  setError(null);
                  pointTo(askRef.current);
                }}
                className="mt-3"
              />
            )}
          </div>
        </li>
      </ol>
    </motion.div>
  );
}
