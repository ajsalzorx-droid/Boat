import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { getPublicTables } from "@/lib/tables-data";
import { getBusinessInfo } from "@/lib/seo-data";
import TablesLive from "./TablesLive";
import { pageMetadata } from "@/lib/seo-data";

// Our tables: every table with its capacity and its status right now (set in Admin -> Tables).
// Read on every visit, then kept current while open (TablesLive). Booking a table is at /book.
export const dynamic = "force-dynamic";

// Title, description, share image and canonical from the SEO Studio (src/lib/seo.ts: /tables)
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("/tables");
}

export default async function TablesPage() {
  // The opening hours give the times to choose from, the same ones the booking form offers
  const [tables, business] = await Promise.all([getPublicTables(), getBusinessInfo()]);

  return (
    <>
      <Navbar />
      <TablesLive initial={tables} hours={{ opens: business.opens, closes: business.closes }} />
      <Footer />
    </>
  );
}
