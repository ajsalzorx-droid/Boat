"use client";

import { useState } from "react";
import { openWhatsApp, useDevice } from "@/lib/open-whatsapp";
import { WHATSAPP_DISPLAY, type WhatsAppApp } from "@/lib/whatsapp";

// Under an "Open WhatsApp" button, for a phone with both WhatsApp and WhatsApp Business: the
// wrong one may open (the one without the number typed on our site, so no code comes).
// - Android: links that open the one asked for, for sure.
// - iPhone: no link can pick the app (iOS opens one of them by itself), so the message and our
//   number can be copied, to send from the right WhatsApp by hand.
// Nothing on computers.
export default function WhatsAppChoice({
  text,
  onOpen,
  tone = "light",
  className = "",
}: {
  text: string;
  onOpen?: (app: WhatsAppApp) => void | Promise<void>;
  tone?: "light" | "dark";
  className?: string;
}) {
  const device = useDevice();
  const [copied, setCopied] = useState<"text" | "number" | null>(null);
  const muted = tone === "dark" ? "text-cream/60" : "text-navy/60";
  const link = `font-semibold underline underline-offset-2 ${tone === "dark" ? "text-cream hover:text-[#25D366]" : "text-navy hover:text-ocean"}`;

  if (device === "android") {
    // onOpen: the page opens it itself (and notes the request first); else opened here
    const open = (app: WhatsAppApp) => (onOpen ? onOpen(app) : openWhatsApp(text, app));
    return (
      <p className={`text-[12px] leading-snug ${muted} ${className}`}>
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

  if (device === "ios" && WHATSAPP_DISPLAY) {
    const copy = async (what: "text" | "number") => {
      if (await copyText(what === "text" ? text : WHATSAPP_DISPLAY)) {
        setCopied(what);
        setTimeout(() => setCopied((c) => (c === what ? null : c)), 2000);
      }
    };
    return (
      <p className={`text-[12px] leading-snug ${muted} ${className}`}>
        Wrong WhatsApp opened? Copy{" "}
        <button type="button" onClick={() => copy("text")} className={link}>
          {copied === "text" ? "copied ✓" : text}
        </button>{" "}
        and our number{" "}
        <button type="button" onClick={() => copy("number")} className={`${link} whitespace-nowrap`}>
          {copied === "number" ? "copied ✓" : WHATSAPP_DISPLAY}
        </button>
        , then open the right WhatsApp yourself and send it to us.
      </p>
    );
  }

  return null;
}

// The clipboard; the old way where the browser has no clipboard API
async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}
