import PageLoader from "@/components/PageLoader";

// Shown at once when Our Tables is opened, while the tables and their status load
export default function Loading() {
  return <PageLoader label="Loading our tables" />;
}
