import PageLoader from "@/components/PageLoader";

// Shown at once when the cart is opened, while the page loads
export default function Loading() {
  return <PageLoader label="Opening your cart" />;
}
