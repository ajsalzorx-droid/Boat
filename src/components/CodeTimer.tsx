"use client";

import { useEffect, useRef, useState } from "react";
import { QrCode, RotateCw } from "lucide-react";
import { codeTimeLeft } from "@/lib/phone-actions";

// The WhatsApp code's countdown on the "verify" steps (PhoneVerify, the game). A code works for
// 1 minute (OTP_VALID_MS, src/lib/game-otp.ts). The page can't see the code; it asks the server
// every few seconds whether one was sent for this number and how long it still works, then counts
// down here. When it runs out: "Get a new code".

const POLL_MS = 3000;
const POLL_FOR_MS = 15 * 60_000; // then it stops asking (the page was left open)

// sent: when the latest code was sent (null = none yet). It changes each time a code arrives, which
// is when the page's one-time key is used up and the page makes a new one (src/lib/game-otp.ts)
export type CodeTimer = { state: "waiting" | "live" | "expired"; left: number; sent: number | null; restart: () => void };

export function useCodeTimer(phone: string | null, active: boolean): CodeTimer {
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [sent, setSent] = useState<number | null>(null);
  const lastSent = useRef<number | null>(null);

  // A code sent (or a new one): its deadline on this device's clock
  useEffect(() => {
    if (!phone || !active) return;
    const started = Date.now();
    let stop = false;
    const ask = async () => {
      const res = await codeTimeLeft(phone).catch(() => null);
      if (stop || !res || res.left <= 0) return;
      if (res.sent !== lastSent.current) {
        lastSent.current = res.sent;
        setSent(res.sent);
        setDeadline(Date.now() + res.left * 1000);
        setNow(Date.now());
      }
    };
    ask();
    const timer = setInterval(() => (Date.now() - started > POLL_FOR_MS ? clearInterval(timer) : ask()), POLL_MS);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [phone, active]);

  // The seconds ticking
  useEffect(() => {
    if (deadline === null || !active) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= deadline) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline, active]);

  const left = deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));
  return {
    state: deadline === null ? "waiting" : left > 0 ? "live" : "expired",
    left,
    sent,
    restart: () => setDeadline(null), // a new code was asked for: waiting for it again
  };
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// Brings the page's step 1 (the QR code and the Open WhatsApp button) into view, outlined for a moment
export function pointTo(el: HTMLElement | null) {
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  const ring = ["ring-2", "ring-[#25D366]", "ring-offset-4"];
  el.classList.add(...ring);
  setTimeout(() => el.classList.remove(...ring), 2500);
}

// The line under the code box. "Get a new code" / "Send GET OTP again" opens nothing itself: the
// customer sends the page's new request (each one gets one code) by scanning the QR code or with
// Open WhatsApp, so a notice says so until the new code arrives. onResend: the page clears the code
// box and points to step 1 (pointTo)
export function CodeTimerNote({ timer, onResend, request, className = "" }: { timer: CodeTimer; onResend: () => void; request: string; className?: string }) {
  // timer.sent when the customer asked (undefined: not asked); a new code changes timer.sent
  const [askedAt, setAskedAt] = useState<number | null | undefined>(undefined);
  const asking = askedAt !== undefined && askedAt === timer.sent && timer.state !== "live";
  const resend = () => {
    timer.restart();
    setAskedAt(timer.sent);
    onResend();
  };
  const link = "font-semibold text-navy underline underline-offset-2 hover:text-ocean";
  if (asking)
    return (
      <p role="status" className={`flex items-start gap-2 rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 px-3 py-2.5 text-[13px] leading-snug text-navy ${className}`}>
        <QrCode size={16} className="mt-0.5 shrink-0 text-[#128C7E]" aria-hidden />
        <span>
          Please scan the QR code or tap <b>Open WhatsApp</b> to send your new request. We reply with a new code.
        </span>
      </p>
    );
  if (timer.state === "live")
    return (
      <p aria-live="polite" className={`text-[12px] leading-snug text-navy/60 ${className}`}>
        Code sent on WhatsApp. It works for{" "}
        <b className={`tabular-nums ${timer.left <= 10 ? "text-offer" : "text-navy"}`}>{clock(timer.left)}</b>
      </p>
    );
  if (timer.state === "expired")
    return (
      <div role="alert" className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${className}`}>
        <span className="text-[13px] font-semibold text-offer">Your code has expired.</span>
        <button type="button" onClick={resend} className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3.5 py-2 text-[11px] font-bold uppercase tracking-[1.5px] text-cream hover:bg-ocean hover:text-navy">
          <RotateCw size={13} aria-hidden /> Get a new code
        </button>
      </div>
    );
  return (
    <p className={`text-[12px] leading-snug text-navy/50 ${className}`}>
      Didn&rsquo;t get a code?{" "}
      <button type="button" onClick={resend} className={link}>
        Send {request} again
      </button>
      : we reply with a new one.
    </p>
  );
}
