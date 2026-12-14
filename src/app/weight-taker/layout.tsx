import type { Metadata } from "next";
import type { ReactNode } from "react";

// The weight taker screen (/weight-taker) is a staff page: never in search results
export const metadata: Metadata = { title: "Weight Taker | Boat Seafood", robots: { index: false, follow: false } };

export default function WeightTakerLayout({ children }: { children: ReactNode }) {
  return children;
}
