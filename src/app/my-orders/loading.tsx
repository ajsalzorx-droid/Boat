import PageLoader from "@/components/PageLoader";

// Shown at once when My Orders is opened, while the page loads
export default function Loading() {
  return <PageLoader label="Loading your orders" />;
}
