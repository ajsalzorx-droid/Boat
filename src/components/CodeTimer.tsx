"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import { codeTimeLeft } from "@/lib/phone-actions";

// The WhatsApp code's countdown on the "verify" steps (PhoneVerify, the game). A code works for
// 1 minute (OTP_VALID_MS, src/lib/game-otp.ts). The page can't see the code; it asks the server
// every few seconds whether one was sent for this number and how long it still works, then counts
// down here. When it runs out: "Get a new code".

const POLL_MS = 3000;
const POLL_FOR_MS = 15 * 60_000; // then it stops asking (the page was left open)

export type CodeTimer = { state: "waiting" | "live" | "expired"; left: number; restart: () => void };

export function useCodeTimer(phone: string | null, active: boolean): CodeTimer {
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(0);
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
    restart: () => setDeadline(null), // a new code was asked for: waiting for it again
  };
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// The line under the code box. onResend: WhatsApp opens again for a new code
export function CodeTimerNote({ timer, onResend, request, className = "" }: { timer: CodeTimer; onResend: () => void; request: string; className?: string }) {
  const resend = () => {
    timer.restart();
    onResend();
  };
  const link = "font-semibold text-navy underline underline-offset-2 hover:text-ocean";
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
