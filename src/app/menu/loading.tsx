import PageLoader from "@/components/PageLoader";

// Shown at once when a link to the menu is tapped, while the dishes load
export default function Loading() {
  return <PageLoader label="Loading the menu" />;
}
