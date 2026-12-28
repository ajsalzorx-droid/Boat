"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { tableLabel } from "@/lib/bookings";
import { scannedTable } from "@/lib/table-qr";

// The camera, to scan the QR code on the restaurant table (My Orders). The picture stays on the
// phone: it is read here (jsQR, loaded only when this opens) and never sent anywhere.
// table: the booking's table(s). onTable: that table's code was scanned. onMenu: go without scanning.
export default function TableScanner({ table, onTable, onMenu, onClose }: { table: string; onTable: (id: string) => void; onMenu: () => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null); // no camera
  const [wrong, setWrong] = useState<string | null>(null); // a code that isn't this booking's table
  // The latest callbacks, so the camera isn't restarted when the page draws again
  const calls = useRef({ onTable, onClose });
  useEffect(() => {
    calls.current = { onTable, onClose };
  });

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && calls.current.onClose();
    window.addEventListener("keydown", esc);

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setProblem("This browser can't open the camera.");
      try {
        const [{ default: jsQR }, camera] = await Promise.all([import("jsqr"), navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false })]);
        stream = camera;
        const el = video.current;
        if (stopped || !el) return camera.getTracks().forEach((t) => t.stop());
        el.srcObject = camera;
        await el.play();
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const look = () => {
          if (stopped || !ctx) return;
          if (el.videoWidth) {
            const scale = Math.min(1, 640 / Math.max(el.videoWidth, el.videoHeight)); // enough to read a code, quick on any phone
            canvas.width = Math.round(el.videoWidth * scale);
            canvas.height = Math.round(el.videoHeight * scale);
            ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
            const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            if (code?.data) {
              const found = scannedTable(code.data, table);
              if (found && "table" in found) {
                stopped = true;
                return calls.current.onTable(found.table);
              }
              setWrong(found ? `This is the code of ${found.other}. Your booking is for ${tableLabel(table)}.` : "This is not a table's QR code.");
            }
          }
          timer = window.setTimeout(look, 150);
        };
        look();
      } catch (e) {
        if (stopped) return;
        const name = e instanceof DOMException ? e.name : "";
        setProblem(name === "NotAllowedError" ? "The camera is not allowed. Allow it in your browser's settings, or go to the menu." : "Could not open the camera.");
      }
    };
    start();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("keydown", esc);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [table]);

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-navy/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="table-scan-title"
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-navy px-6 pb-8 pt-7 text-center text-cream shadow-2xl sm:max-w-sm sm:rounded-2xl"
      >
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-full p-2 text-cream/60 hover:text-cream">
          <X size={20} aria-hidden />
        </button>
        <h2 id="table-scan-title" className="mb-2 font-playfair text-2xl font-bold">Scan your table</h2>
        <p className="mb-5 text-[14px] leading-relaxed text-cream/70">
          Point the camera at the QR code on <b className="whitespace-nowrap text-cream">{tableLabel(table)}</b>.
        </p>
        {!problem && <video ref={video} playsInline muted className="mx-auto mb-4 aspect-square w-full max-w-[300px] rounded-xl bg-black/40 object-cover" />}
        <p role="status" className="mb-4 text-[14px] font-semibold text-ocean-light empty:hidden">{problem ?? wrong}</p>
        <button type="button" onClick={onMenu} className="w-full rounded-lg border border-cream/30 px-5 py-3.5 font-jost text-[10px] font-bold uppercase tracking-[3px] text-cream transition-colors hover:bg-cream hover:text-navy">
          Go to the menu instead
        </button>
      </div>
    </div>,
    document.body,
  );
}
