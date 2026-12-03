import PageLoader from "@/components/PageLoader";

// Shown at once when the blog is opened, while the articles load
export default function Loading() {
  return <PageLoader label="Loading the blog" />;
}
