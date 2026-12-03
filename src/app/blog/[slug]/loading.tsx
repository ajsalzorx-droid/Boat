import PageLoader from "@/components/PageLoader";

// Shown at once when an article is opened, while it loads
export default function Loading() {
  return <PageLoader label="Loading the article" />;
}
