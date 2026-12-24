import { getBusinessInfo, pageMetadata } from "@/lib/seo-data";
import { getActiveMenuItems, getLiveOffers, withOffers } from "@/lib/menu-data";
import { unitPrice } from "@/lib/offers";
import { CONTACT_PHONE } from "@/lib/message-sign-off";
import { MAX_PREORDER_QTY, tablesOn } from "@/lib/bookings";
import BookingForm from "./BookingForm";
import { getPublicTables } from "@/lib/tables-data";

export const generateMetadata = () => pageMetadata("/book");

// Online booking: table reservations and fish-preparation requests (?type=fish opens that tab).
// Opening hours (for the time slots) come from the SEO Studio business info; the phone shown is
// the restaurant's contact number, never the chatbot's WhatsApp number.
// ?dish=<id>&qty=<n> (from a dish's "Add to order" -> Table Booking) starts with that dish pre-ordered.
// ?cart (from the cart, /cart): the cart's dishes are pre-ordered, and the cart empties once it is sent.
export default async function BookPage({ searchParams }: { searchParams: Promise<{ type?: string | string[]; dish?: string | string[]; qty?: string | string[]; cart?: string | string[]; table?: string | string[]; date?: string | string[]; time?: string | string[] }> }) {
  const [{ type, dish, qty, cart, table, date, time }, business, menuItems, offers, tables] = await Promise.all([searchParams, getBusinessInfo(), getActiveMenuItems(), getLiveOffers(), getPublicTables()]);
  // Dishes to pre-order (same name listed twice in the menu shows once), with offer prices
  const seen = new Set<string>();
  const dishes = withOffers(menuItems, offers)
    .filter((d) => {
      const key = d.name.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((d) => ({ id: d.id, name: d.name, category: d.category, image: d.image, price: Number(d.price) || 0, offerPrice: unitPrice(d), discount: d.discount ?? 0, ingredients: d.ingredients ?? [], spice_choice: d.spice_choice }));
  // The dish asked for, as listed here (a dish whose name is listed twice shows under its first id)
  const asked = typeof dish === "string" ? menuItems.find((d) => d.id === dish) : undefined;
  const pick = asked && dishes.find((d) => d.name.trim().toLowerCase() === asked.name.trim().toLowerCase());
  const quantity = Math.min(Math.max(Math.floor(Number(qty)) || 1, 1), MAX_PREORDER_QTY);
  return (
    <BookingForm
      initialItems={pick ? [{ id: pick.id, quantity }] : []}
      fromCart={cart !== undefined}
      tables={tables}
      // ?table=in-3: a free table tapped on Our Tables (/tables) starts chosen
      initialTable={typeof table === "string" && tablesOn(tables, typeof date === "string" ? date : "").some((t) => t.id === table && t.status === "available") ? table : ""}
      // ?date=2026-12-03&time=16:00: the date and time the table was free at on Our Tables
      initialDate={typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : ""}
      initialTime={typeof time === "string" && /^\d{2}:\d{2}$/.test(time) ? time : ""}
      initialType={type === "fish" ? "fish" : "table"}
      hours={{ opens: business.opens, closes: business.closes }}
      // The number to call: the restaurant's mobile, not the landline
      phone={CONTACT_PHONE}
      dishes={dishes}
    />
  );
}
