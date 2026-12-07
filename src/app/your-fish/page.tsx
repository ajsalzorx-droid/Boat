import { getCookingStyles } from "@/lib/menu-data";
import YourFishClient from "./YourFishClient";

// The Fresh Catch page (navbar "Fresh Catch"). Today's catch cards are on the homepage only.
// The cooking styles (Grilled, Tawa...) come from Admin -> Fresh Catch -> Cooking Styles, loaded on the server and
// cached until a style is saved or deleted (src/lib/menu-data.ts).
export default async function YourFishPage() {
  const cookingStyles = await getCookingStyles();
  return <YourFishClient cookingStyles={cookingStyles} />;
}
