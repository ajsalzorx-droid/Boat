"use client";

import CookingStylesSection from "./CookingStyles";

// Admin -> Cooking Styles (the address is still /admin/daily-catch, where the homepage's
// "Today's Catch" list used to be managed; that list was taken off the site).
export default function AdminCookingStylesPage() {
  return (
    <div className="h-full min-h-0 flex flex-col">
      <CookingStylesSection />
    </div>
  );
}
