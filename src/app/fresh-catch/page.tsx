import type { Metadata } from "next";
import { getBusinessInfo } from "@/lib/seo-data";
import { getActiveMenuItems, getFishList, getLiveOffers, withOffers } from "@/lib/menu-data";
import { unitPrice } from "@/lib/offers";
import { WHATSAPP_DISPLAY } from "@/lib/whatsapp";
import { getPublicTables } from "@/lib/tables-data";
import FreshCatchForm from "./FreshCatchForm";

export const metadata: Metadata = { title: "Order Fresh Catch | Boat Seafood Dubai", robots: { index: false } };

// Order a fish (Admin -> Fish), opened from a cooking style's "Book" on the Your Fish page
// (src/components/StyleDetail.tsx). ?fish=<id or name> starts with that fish chosen.
// Table Booking -> Admin -> Table Booking; Take Away -> Admin -> Delivery (both tagged "Fresh Catch").
export default async function FreshCatchPage({ searchParams }: { searchParams: Promise<{ fish?: string | string[] }> }) {
  const [{ fish }, business, catches, tables, menuItems, offers] = await Promise.all([
    searchParams,
    getBusinessInfo(),
    getFishList(),
    getPublicTables(),
    getActiveMenuItems(),
    getLiveOffers(),
  ]);
  // Dishes to pre-order with a table (same name listed twice in the menu shows once), as on /book
  const seen = new Set<string>();
  const dishes = withOffers(menuItems, offers)
    .filter((d) => {
      const key = d.name.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((d) => ({ id: d.id, name: d.name, category: d.category, image: d.image, price: Number(d.price) || 0, offerPrice: unitPrice(d), discount: d.discount ?? 0, ingredients: d.ingredients ?? [], spice_choice: d.spice_choice }));
  // The fish from Admin -> Fish
  const fishList = catches.map((c) => ({ id: c.id, name: c.name, origin: "", price: Number(c.price) || 0, image_url: c.image_url || "", ingredients: [] as string[] }));
  // ?fish=<id or name> (a fish's "Book" on the homepage sends its name): starts with that fish
  const asked = typeof fish === "string" ? fish.trim().toLowerCase() : "";
  const initialFish = fishList.find((c) => c.id === fish || c.name.trim().toLowerCase() === asked)?.id ?? fishList[0]?.id ?? "";
  return (
    <FreshCatchForm
      fish={fishList}
      initialFish={initialFish}
      tables={tables}
      hours={{ opens: business.opens, closes: business.closes }}
      phone={WHATSAPP_DISPLAY}
      dishes={dishes}
    />
  );
}
