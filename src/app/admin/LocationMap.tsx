"use client";

import { useState } from "react";
import { MapPin, Navigation } from "lucide-react";

// The customer's map pin on a delivery ("Use my location" when ordering, saved as
// https://www.google.com/maps?q=<lat>,<lng>): a small map on the card, and Google Maps for directions.
// The map loads only when asked for, so a page of cards stays quick.

export function pinOf(url: string | null | undefined) {
  const m = url ? /[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(url) : null;
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export default function LocationMap({ url, label = "Customer location" }: { url: string | null | undefined; label?: string }) {
  const [shown, setShown] = useState(false);
  const pin = pinOf(url);
  if (!pin) return null;
  const at = `${pin.lat},${pin.lng}`;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${at}`;

  return (
    <div className="rounded-lg border border-emerald-100 overflow-hidden">
      {shown ? (
        <iframe
          title={`${label} on the map`}
          src={`https://www.google.com/maps?q=${at}&z=16&output=embed`}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          className="block h-44 w-full border-0"
        />
      ) : (
        <button
          type="button"
          onClick={() => setShown(true)}
          className="flex h-20 w-full items-center justify-center gap-2 bg-emerald-50 text-xs font-bold uppercase tracking-wider text-emerald-700 hover:bg-emerald-100 transition-colors"
        >
          <MapPin size={15} aria-hidden /> Show on map
        </button>
      )}
      <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 text-xs">
        <span className="text-gray-500 tabular-nums">{pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}</span>
        <a href={directions} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-ocean hover:underline">
          <Navigation size={12} aria-hidden /> Directions
        </a>
      </div>
    </div>
  );
}
