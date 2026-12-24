// Map pins and addresses for delivery orders. Browser only.

export type LatLng = { lat: number; lng: number };

// Where the map starts when the phone's location isn't shared: the restaurant (Waterfront Market, Deira),
// as on its Google Maps page
export const RESTAURANT_PIN: LatLng = { lat: 25.2921173, lng: 55.3226528 };

// The street address at a map pin, for the location field: "Building, Street, Area, City".
// OpenStreetMap's free address lookup (Nominatim), asked from the customer's browser while they
// choose the spot on the map (src/components/MapPicker.tsx). null when nothing useful comes back.
export async function addressAt({ lat, lng }: LatLng): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=en&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`,
      { signal: ctrl.signal, headers: { Accept: "application/json" } }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { name?: string; display_name?: string; address?: Record<string, string> };
    const a = data.address ?? {};
    const street = [a.house_number, a.road].filter(Boolean).join(" ");
    const parts = [
      data.name && data.name !== a.road ? data.name : a.building,
      street,
      a.neighbourhood || a.quarter || a.suburb,
      a.city || a.town || a.village,
      a.state?.replace(/\s+Emirate$/i, ""), // "Dubai Emirate" -> "Dubai"
    ];
    const seen = new Set<string>();
    const address = parts
      .map((p) => p?.trim())
      .filter((p): p is string => !!p && !seen.has(p.toLowerCase()) && !!seen.add(p.toLowerCase()))
      .join(", ");
    return (address || data.display_name || "").slice(0, 180) || null;
  } finally {
    clearTimeout(timer);
  }
}
