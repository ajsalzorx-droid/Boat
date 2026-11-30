import { getAvailableCatch } from "@/lib/menu-data";
import YourFishClient from "./YourFishClient";

// The Fresh Catch page (navbar "Fresh Catch"). Today's catch comes from Admin -> Daily Catch on the
// server, so it is in the HTML; it is cached under the menu tag, which the Daily Catch admin
// actions refresh, so an added or changed fish shows on the next visit.
export default async function YourFishPage() {
  const dailyCatch = await getAvailableCatch();
  return <YourFishClient dailyCatch={dailyCatch} />;
}
