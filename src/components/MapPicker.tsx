"use client";

import { useEffect, useRef, useState } from "react";
import { Check, LocateFixed, MapPin, X } from "lucide-react";
import type { Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { addressAt, RESTAURANT_PIN, type LatLng } from "@/lib/address-lookup";

// "Use my location" on a delivery: a map (OpenStreetMap, drawn with Leaflet) with a pin fixed in
// the middle. It opens at the pin already chosen; otherwise it finds the phone's location by itself
// (as "My location" does, as accurately as the device can), starting from the restaurant. The customer
// drags the map until the pin is on their door, sees the address there, and confirms. Esc, the close
// button or the dark area around it cancels.

export type PickedLocation = LatLng & { address: string | null };

// "My location": listen this long for a better reading, unless one this good comes first
const LISTEN_MS = 15_000;
const GOOD_FIX_M = 10;

const LOOKUP_DELAY = 700; // after the map stops moving (OpenStreetMap asks for at most one lookup a second)

export default function MapPicker({ start, onPick, onClose }: { start: LatLng | null; onPick: (picked: PickedLocation) => void; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const [center, setCenter] = useState<LatLng>(start ?? RESTAURANT_PIN);
  const [address, setAddress] = useState<string | null>(null);
  const [looking, setLooking] = useState(true);
  // Finding the customer: Confirm waits for it. No spot chosen yet: it starts at once (locate() below),
  // so it is on from the first moment, before the map has even loaded
  const [locating, setLocating] = useState(!start);
  const [accuracy, setAccuracy] = useState<number | null>(null); // metres, of the best reading so far
  const [note, setNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const lookupId = useRef(0);

  // Over the page, keyboard kept inside; the page behind does not scroll
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
      if (dialog.open) dialog.close();
    };
  }, []);

  // The address under the pin, once the map rests (only the latest lookup counts)
  useEffect(() => {
    const id = ++lookupId.current;
    const t = window.setTimeout(async () => {
      const found = await addressAt(center).catch(() => null);
      if (id !== lookupId.current) return;
      setAddress(found);
      setLooking(false);
    }, LOOKUP_DELAY);
    return () => clearTimeout(t);
  }, [center]);

  // "My location": the phone's position is only as good as what it can measure (GPS outdoors is a few
  // metres; a computer, or indoors, can be hundreds of metres off). So it listens for a few seconds,
  // never takes an old saved position, keeps the most accurate reading, draws how sure it is (the
  // circle), zooms to match, and says so when the pin needs a drag.
  const watchRef = useRef<number | null>(null);
  const circleRef = useRef<import("leaflet").Circle | null>(null);
  const stopWatching = () => {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
  };
  useEffect(() => stopWatching, []);

  const locate = () => {
    if (!navigator.geolocation) {
      setLocating(false);
      return setNote("This browser can't share its location. Move the map to your place.");
    }
    stopWatching();
    setLocating(true);
    setNote(null);
    let best: GeolocationPosition | null = null;
    const finish = () => {
      stopWatching();
      clearTimeout(timer);
      setLocating(false);
      if (!best) return setNote("Couldn't get your location. Move the map until the pin is on your place.");
      const m = Math.round(best.coords.accuracy);
      setNote(
        m <= 30
          ? null
          : m <= 150
            ? `Located to about ${m} m. Drag the map if the pin isn't on your building.`
            : `Your device could only find you to about ${m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`} (likely no GPS here). Please drag the map to your building.`
      );
    };
    const show = async (p: GeolocationPosition) => {
      const map = mapRef.current;
      if (!map) return;
      const L = (await import("leaflet")).default;
      const at: [number, number] = [p.coords.latitude, p.coords.longitude];
      const acc = p.coords.accuracy;
      // the circle: where the device thinks it is
      circleRef.current?.remove();
      circleRef.current = L.circle(at, { radius: acc, color: "#669BBC", weight: 1, fillColor: "#669BBC", fillOpacity: 0.12, interactive: false }).addTo(map);
      map.setView(at, acc <= 30 ? 18 : acc <= 100 ? 17 : acc <= 400 ? 16 : acc <= 1500 ? 15 : 14);
    };
    setAccuracy(null);
    const timer = window.setTimeout(finish, LISTEN_MS);
    watchRef.current = navigator.geolocation.watchPosition(
      (p) => {
        if (best && p.coords.accuracy >= best.coords.accuracy) return; // keep the most accurate
        best = p;
        show(p);
        setAccuracy(Math.round(p.coords.accuracy));
        if (p.coords.accuracy <= GOOD_FIX_M) finish(); // good enough: a GPS lock
      },
      (e) => {
        if (best) return finish();
        stopWatching();
        clearTimeout(timer);
        setLocating(false);
        setNote(
          e.code === e.PERMISSION_DENIED
            ? "Location is turned off for this site. Allow it in the browser, or move the map to your place."
            : "Couldn't get your location. Move the map until the pin is on your place."
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: LISTEN_MS }
    );
  };

  // The map: Leaflet is loaded here (it needs the browser), then follows the pin in the middle
  useEffect(() => {
    let cancelled = false;
    let map: LeafletMap | null = null;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !boxRef.current) return;
      const at = start ?? RESTAURANT_PIN;
      map = L.map(boxRef.current, { zoomControl: true, attributionControl: true }).setView([at.lat, at.lng], start ? 18 : 15);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      }).addTo(map);
      map.on("movestart", () => {
        setLooking(true);
      });
      map.on("moveend", () => {
        const c = map!.getCenter();
        setCenter({ lat: c.lat, lng: c.lng });
      });
      mapRef.current = map;
      // The dialog has just opened: let the map measure its box again
      window.setTimeout(() => map?.invalidateSize(), 50);
      // No spot chosen yet: find the customer straight away
      if (!start) locate();
    })();
    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the map is made once, from where it starts
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="map-picker-title"
      data-lenis-prevent
      // Only when it really is closed (React's development mode closes and reopens it at once)
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-xl max-h-[calc(100dvh-1.5rem)] overflow-hidden rounded-2xl bg-white p-0 text-navy shadow-2xl backdrop:bg-ink/75 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[calc(100dvh-1.5rem)] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-navy/10 px-4 py-3">
          <h2 id="map-picker-title" className="flex items-center gap-2 font-playfair text-xl font-bold">
            <MapPin size={20} className="text-ocean" aria-hidden /> Choose your location
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-navy/60 hover:bg-cream hover:text-navy">
            <X size={18} aria-hidden />
          </button>
        </div>

        {/* The map, with the pin fixed in the middle: the map moves under it */}
        <div className="relative h-[55dvh] min-h-[260px] max-h-[460px] shrink">
          <div ref={boxRef} className="absolute inset-0 z-0 bg-navy/5" aria-label="Map: drag it to put the pin on your place" />
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-full">
            <MapPin size={44} strokeWidth={2.2} className={`fill-offer text-white drop-shadow-lg transition-transform duration-200 ${looking ? "-translate-y-2" : ""}`} />
          </div>
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-[500] h-1.5 w-4 -translate-x-1/2 rounded-full bg-ink/30 blur-[1px]" />
          <button
            type="button"
            onClick={() => locate()}
            disabled={locating}
            className="absolute bottom-3 right-3 z-[500] inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-[11px] font-bold uppercase tracking-[1.5px] text-navy shadow-lg hover:bg-cream disabled:opacity-70"
          >
            <LocateFixed size={14} aria-hidden /> {locating ? (accuracy ? `Finding you... ±${accuracy >= 1000 ? `${(accuracy / 1000).toFixed(1)} km` : `${accuracy} m`}` : "Finding you...") : "My location"}
          </button>
        </div>

        <div className="flex flex-col gap-3 px-4 py-4">
          <p className="text-[12px] text-navy/55">Drag the map until the pin is on your building.</p>
          <p aria-live="polite" className="min-h-[2.5rem] rounded-lg bg-cream/60 px-3 py-2 text-[14px] font-medium leading-snug">
            {looking ? <span className="text-navy/40">Finding the address...</span> : address ?? <span className="text-navy/50">No street address here: you can type it after confirming.</span>}
          </p>
          {note && <p role="alert" className="text-[12px] font-semibold text-offer">{note}</p>}
          <button
            type="button"
            onClick={async () => {
              // Confirmed while the address was still coming: wait for it
              if (!looking) return onPick({ ...center, address });
              setConfirming(true);
              const found = await addressAt(center).catch(() => null);
              onPick({ ...center, address: found });
            }}
            // Not while the location is still being found: the pin would be confirmed in the wrong place
            disabled={confirming || locating}
            className="flex items-center justify-center gap-2 rounded-lg bg-navy py-3.5 font-jost text-[11px] font-bold uppercase tracking-[3px] text-cream transition-colors hover:bg-ocean hover:text-navy disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-navy disabled:hover:text-cream"
          >
            {locating ? <LocateFixed size={16} aria-hidden className="animate-pulse" /> : <Check size={16} aria-hidden />}
            {confirming ? "Adding..." : locating ? "Finding your location..." : "Confirm location"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
