import { cdn } from "@/lib/cdn";

// The starting menu categories, in display order. The live list is in the database
// (menu_categories, Admin -> Categories); it is filled from this list the first time it is read
// (src/lib/menu-data.ts), and this list is also the fallback when the database can't be reached.
export const MENU_CATEGORIES = [
  "Appetizers",
  "Soups & Salads",
  "Main Courses",
  "Lunch",
  "Signature Dishes",
  "Sharing Platters",
  "Market Fresh",
  "Desserts",
  "Beverages",
];

export interface MenuItem {
  id: string;
  tag: string;
  name: string;
  description: string;
  image: string;
  price: string;
  category: string;
  subcategory?: string; // one of its category's sub categories (Admin -> Categories); none = ""
  dietary?: string[];
  ingredients?: string[];
  // The customer can pick a spice level (Admin -> Menu); unset = on, except desserts and drinks
  // (hasSpiceChoice, src/lib/dish-options.ts)
  spice_choice?: boolean;
  tall?: boolean;
  wide?: boolean;
  // Set on the server from the live offers (src/lib/menu-data.ts): % off and the offer's name
  discount?: number;
  offer_title?: string;
}

export const menuItems: MenuItem[] = [
  {
    id: "whole-lobster",
    tag: "Signature",
    name: "Classic Lobster Thermidor",
    description: "Creamy cognac sauce, gruyere crust, herb-infused butter.",
    image: cdn("/images/custom/menu_lobster_thermidor_1777327128991.webp"),
    price: "245",
    category: "Signature Dishes",
    dietary: ["Gluten-Free Option"],
    tall: true,
  },
  {
    id: "grand-plateau",
    tag: "Sharing",
    name: "Signature Seafood Platter",
    description: "King crab, oysters, jumbo shrimp, calamari, mussels.",
    image: cdn("/images/custom/menu_seafood_tower_platter_1777327161161.webp"),
    price: "480",
    category: "Sharing Platters",
  },
  {
    id: "king-crab",
    tag: "Premium",
    name: "Alaskan King Crab Legs",
    description: "Steamed Alaskan king crab with drawn butter and lemon.",
    image: cdn("/images/custom/menu_alaskan_king_crab.webp"),
    price: "310",
    category: "Market Fresh",
    dietary: ["Gluten-Free"],
  },
  {
    id: "sea-bass",
    tag: "Market Fresh",
    name: "Mediterranean Sea Bass",
    description: "Whole-roasted with sea salt and citrus.",
    image: cdn("/images/custom/menu_seabass_mediterranean_1777327177113.webp"),
    price: "185",
    category: "Main Courses",
    dietary: ["Gluten-Free"],
  },
  {
    id: "oysters",
    tag: "Appetizer",
    name: "Finest Selection of Oysters",
    description: "Freshly shucked daily with signature mignonette.",
    image: cdn("/images/custom/menu_fresh_oysters_platter_1777327192111.webp"),
    price: "120",
    category: "Appetizers",
    dietary: ["Gluten-Free"],
    wide: true,
  },
  {
    id: "tiger-prawn",
    tag: "House Favourite",
    name: "Grilled Tiger Prawns",
    description: "Garlic-lemon infusion, signature spice rub.",
    image: cdn("/images/custom/menu_tiger_prawns_grilled_1777327142301.webp"),
    price: "165",
    category: "Main Courses",
    dietary: ["Spicy"],
  },
  {
    id: "calamari-fritti",
    tag: "Classic",
    name: "Crispy Calamari Fritti",
    description: "Lightly battered squid rings with spicy marinara sauce.",
    image: cdn("/images/custom/menu_calamari_fritti.webp"),
    price: "75",
    category: "Appetizers",
  },
  {
    id: "burrata-salad",
    tag: "Fresh",
    name: "Burrata & Heirloom Tomato",
    description: "Creamy burrata, balsamic glaze, fresh basil, extra virgin olive oil.",
    image: cdn("/images/pexels/1211887-800.webp"),
    price: "85",
    category: "Soups & Salads",
    dietary: ["Vegetarian"],
  },
  {
    id: "chocolate-fondant",
    tag: "Sweet",
    name: "Belgian Chocolate Fondant",
    description: "Warm chocolate cake with molten center, vanilla bean gelato.",
    image: cdn("/images/pexels/1126359-800.webp"),
    price: "55",
    category: "Desserts",
    dietary: ["Vegetarian"],
  },
  {
    id: "classic-mojito",
    tag: "Refreshing",
    name: "Classic Mint Mojito",
    description: "Fresh mint, lime juice, sparkling water, splash of cane syrup.",
    image: cdn("/images/pexels/4021983-800.webp"),
    price: "35",
    category: "Beverages",
  },
  {
    id: "passion-fruit-mocktail",
    tag: "Exotic",
    name: "Passion Fruit Fusion",
    description: "Tropical passion fruit, orange zest, pomegranate seeds.",
    image: cdn("/images/custom/menu_passion_fruit_fusion.webp"),
    price: "38",
    category: "Beverages",
  }
];
