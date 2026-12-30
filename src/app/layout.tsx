import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// The fonts live in the repo (src/app/fonts, Latin, from Google Fonts) so a build never has to
// download them: a bad reply from Google can't break a deploy. Each file holds a range of weights.
const playfair = localFont({
  src: [
    { path: "./fonts/playfair-normal.woff2", weight: "400 600", style: "normal" },
    { path: "./fonts/playfair-italic.woff2", weight: "400 600", style: "italic" },
  ],
  variable: "--font-playfair-display",
  adjustFontFallback: "Times New Roman",
});

const jost = localFont({
  src: "./fonts/jost-normal.woff2",
  weight: "200 500",
  style: "normal",
  variable: "--font-jost",
});

const cormorant = localFont({
  src: [
    { path: "./fonts/cormorant-normal.woff2", weight: "300 400", style: "normal" },
    { path: "./fonts/cormorant-italic.woff2", weight: "300 400", style: "italic" },
  ],
  variable: "--font-cormorant-garamond",
  preload: false, // only a few quotes further down: downloaded when a page shows one
  adjustFontFallback: "Times New Roman",
});

const outfit = localFont({
  src: "./fonts/outfit-normal.woff2",
  weight: "300 600",
  style: "normal",
  variable: "--font-outfit",
  preload: false, // only on /links
});

import SmoothScroll from "@/components/SmoothScroll";
import FloatingActions from "@/components/FloatingActions";
import { getBusinessInfo } from "@/lib/seo-data";
import { DEFAULT_BUSINESS } from "@/lib/seo";

// Fallback for pages without their own SEO entry (admin, kitchen). Public pages set their
// title/description from the SEO dashboard via pageMetadata() in their page or layout.
export const metadata: Metadata = {
  title: "Boat Seafood Dubai",
  icons: {
    icon: "/icon.png",
  },
  // Google Search Console ownership, one tag per verification: keep these, removing one ends it
  verification: {
    google: ["TT4gzmD0zShOf8Tj9rJMcY9FAQOP1jhtLiKEBmbR6nE", "ue5AgJJ-Kyxw1gaoVT-CmKhBbK_m0ohkx3Wp6AexzFI"],
  },
};

import { draftMode } from "next/headers";
import { CartProvider } from "@/context/CartContext";
import { ContentProvider } from "@/context/ContentContext";
import { getSiteContent } from "@/lib/content-data";
import { DeliveryProvider } from "@/context/DeliveryContext";
import { getDeliveryApps } from "@/lib/delivery-data";
import PreviewBadge from "@/components/PreviewBadge";
import LiveSiteRefresh from "@/components/LiveSiteRefresh";
import NavigationProgress from "@/components/NavigationProgress";
import { Suspense } from "react";

// Pages are kept ready on the server and rebuilt at most every 60 s (ISR). Saving in the admin or
// Confirm & Publish in the SEO Studio rebuilds them straight away (updateTag), and purges the
// Hostinger CDN when a token is set (src/lib/cdn-purge.ts). With expireTime in next.config.mjs the
// CDN gets "s-maxage=60, stale-while-revalidate=60": before, a page without revalidate was sent
// with s-maxage=1 year and the CDN kept the old copy. Now an old copy lasts 2 minutes at most,
// even if a purge fails, and offers that start or end by the clock show on time.
export const revalidate = 60;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Editable site text (SEO Studio) for every client component, via useSection()
  // SEO Studio preview (draft mode, /api/preview): unpublished changes are shown, caches skipped
  // and the navbar's delivery apps (Admin -> Delivery Apps)
  // and the YouTube channel for the floating Catbo-on-YouTube button (SEO Studio -> Business info)
  const [content, deliveryApps, { isEnabled: previewing }, business] = await Promise.all([getSiteContent(), getDeliveryApps(), draftMode(), getBusinessInfo()]);

  return (
    <html lang="en">
      {/* Browser extensions (e.g. ColorZilla's cz-shortcut-listen) add attributes to <body> before hydration */}
      <body
        suppressHydrationWarning
        className={`${playfair.variable} ${jost.variable} ${cormorant.variable} ${outfit.variable} antialiased selection:bg-navy selection:text-cream`}
      >
        <ContentProvider content={content}>
          <DeliveryProvider apps={deliveryApps}>
          <CartProvider>
            <SmoothScroll>
              {/* The loading screen from the moment a link is tapped until the new page shows */}
              <Suspense fallback={null}>
                <NavigationProgress />
              </Suspense>
              {children}
              <FloatingActions youtubeUrl={business.youtube || DEFAULT_BUSINESS.youtube} />
            </SmoothScroll>
            {previewing && <PreviewBadge />}
            {/* Staff saved new content: the open page shows it in place (src/lib/live-bus.ts) */}
            {!previewing && <LiveSiteRefresh />}
          </CartProvider>
          </DeliveryProvider>
        </ContentProvider>
      </body>
    </html>
  );
}
