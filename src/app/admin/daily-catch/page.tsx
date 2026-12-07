"use client";

import CookingStylesSection from "./CookingStyles";

// Admin -> Cooking Styles (the address is still /admin/daily-catch, where the homepage's
// "Today's Catch" list used to be managed; that list was taken off the site).
export default function AdminCookingStylesPage() {
  return (
    <div data-lenis-prevent className="h-full min-h-0 overflow-y-auto overscroll-contain admin-scroll flex flex-col gap-6 pb-6">
      <CookingStylesSection />
    </div>
  );
}
