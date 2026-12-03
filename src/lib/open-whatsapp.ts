"use client";

import { useSyncExternalStore } from "react";
import { whatsapp, whatsappAndroid, whatsappApp, type WhatsAppApp } from "@/lib/whatsapp";

// Opens our WhatsApp chat with `text` typed, the way that works on each device. Called during
// the click, so the browser doesn't block it as a popup.
// - iPhone/iPad: the app link (whatsapp://) in this tab. With both apps installed, iOS opens one
//   of them by itself and no link can choose. So app "business" opens nothing here: the picker
//   (WhatsAppPicker) copies GET OTP instead, to send from WhatsApp Business by hand. No wa.me
//   fallback: a timed fallback can fire while iOS shows its "Open in WhatsApp?" box.
// - Android: an intent link in this tab, so the app opens and the page stays. `app` opens that
//   one for sure (a phone with both often opens WhatsApp Business by default); left out, the
//   phone's own choice.
// - Computers: WhatsApp Web / Desktop in a new tab (this tab if the browser blocks it)
export function openWhatsApp(text: string, app?: WhatsAppApp) {
  if (isIos()) {
    if (app !== "business") window.location.href = whatsappApp(text);
    return;
  }
  if (isAndroid()) {
    window.location.href = whatsappAndroid(text, app);
    return;
  }
  const url = whatsapp(text);
  const tab = window.open(url, "_blank");
  if (tab) tab.opener = null;
  else window.location.href = url;
}

export const isIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isAndroid = () => /Android/i.test(navigator.userAgent);

// true on an Android phone or tablet: where "WhatsApp or WhatsApp Business" is offered as a choice.
// false while the page is drawn on the server (no device yet)
const noChange = () => () => {};
export function useAndroid() {
  return useSyncExternalStore(noChange, isAndroid, () => false);
}

// "android", "ios" or "other" (computers); "other" while drawn on the server
export type Device = "android" | "ios" | "other";
const device = (): Device => (isAndroid() ? "android" : isIos() ? "ios" : "other");
export function useDevice() {
  return useSyncExternalStore(noChange, device, (): Device => "other");
}
