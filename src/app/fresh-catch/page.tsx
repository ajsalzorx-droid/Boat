import type { Metadata } from "next";
import { getBusinessInfo } from "@/lib/seo-data";
import { getActiveMenuItems, getCookingStyles, getFishList, getLiveOffers, withOffers } from "@/lib/menu-data";
import { discounted, fishOffer, unitPrice } from "@/lib/offers";
import { WHATSAPP_DISPLAY } from "@/lib/whatsapp";
import { getPublicTables } from "@/lib/tables-data";
import FreshCatchForm from "./FreshCatchForm";
import { isCatchStyle } from "@/lib/fresh-catch";

export const metadata: Metadata = { title: "Order Fresh Catch | Boat Seafood Dubai", robots: { index: false } };

// Order a fish (Admin -> Fish), opened from a cooking style's "Book" on the Your Fish page
// (src/components/StyleDetail.tsx). ?fish=<id or name> starts with that fish chosen; ?cooking=<style
// name> is the cooking style booked from, whose processing charge is added to the fish.
// Table Booking -> Admin -> Table Booking; Take Away -> Admin -> Delivery (both tagged "Fresh Catch").
export default async function FreshCatchPage({ searchParams }: { searchParams: Promise<{ fish?: string | string[]; cooking?: string | string[]; style?: string | string[] }> }) {
  const [{ fish, cooking, style: cuisine }, business, catches, tables, menuItems, offers, cookingStyles] = await Promise.all([
    searchParams,
    getBusinessInfo(),
    getFishList(),
    getPublicTables(),
    getActiveMenuItems(),
    getLiveOffers(),
    getCookingStyles(),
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
  // The fish from Admin -> Fish (prices per kg, and a cleaning charge), with a live "Fresh catch
  // fish" offer (Admin -> Offers) taken off
  const fishList = catches.map((c) => {
    const price = Number(c.price) || 0;
    const discount = fishOffer(offers, c.id)?.percent ?? 0;
    const cleaning = Number(c.cleaning_charge);
    const cleaningCharge = c.cleaning_charge != null && Number.isFinite(cleaning) && cleaning > 0 ? Math.round(cleaning * 100) / 100 : null;
    return { id: c.id, name: c.name, origin: "", price, discount, offerPrice: discount ? discounted(price, discount) : price, cleaningCharge, image_url: c.image_url || "", ingredients: [] as string[] };
  });
  // ?fish=<id or name> (a fish's "Book" on the homepage sends its name): starts with that fish
  const asked = typeof fish === "string" ? fish.trim().toLowerCase() : "";
  const initialFish = fishList.find((c) => c.id === fish || c.name.trim().toLowerCase() === asked)?.id ?? fishList[0]?.id ?? "";
  // The cooking style booked from (Admin -> Cooking Styles), and its charge (null = none shown)
  const wantedStyle = typeof cooking === "string" ? cooking.trim().toLowerCase() : "";
  const style = wantedStyle ? cookingStyles.find((c) => c.name.trim().toLowerCase() === wantedStyle) : undefined;
  const charge = style && style.charge != null && Number(style.charge) > 0 ? Math.round(Number(style.charge) * 100) / 100 : null;
  const cookingStyle = style ? { name: style.name, charge } : null;
  // ?style=Indian or Arabic (the cooking style's cuisine): the Style dropdown starts with it
  const initialStyle = isCatchStyle(cuisine) ? cuisine : isCatchStyle(style?.cuisine) ? style.cuisine : "";
  return (
    <FreshCatchForm
      fish={fishList}
      initialFish={initialFish}
      cookingStyle={cookingStyle}
      initialStyle={initialStyle}
      tables={tables}
      hours={{ opens: business.opens, closes: business.closes }}
      phone={WHATSAPP_DISPLAY}
      dishes={dishes}
    />
  );
}
