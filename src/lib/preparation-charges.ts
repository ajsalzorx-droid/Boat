// The preparation charges card (the printed price list), shown by "Processing Charges" on the
// Your Fish page (src/components/ProcessingCharges.tsx). AED: kg = per kg of fish, min = the
// minimum charge. note: the small line under a name. gapBefore: a space above it, as printed.
// To change a price, change it here.

export type ChargeRow = { name: string; note?: string; kg: number; min: number; gapBefore?: boolean };
export type ChargeGroup = { title: string; rows: ChargeRow[] };

export const ARABIC: ChargeGroup = {
  title: "Arabic",
  rows: [
    { name: "Rada / Arabic", kg: 20, min: 10 },
    { name: "Fry", kg: 20, min: 10 },
    { name: "Grill", kg: 20, min: 10 },
    { name: "Grill Lemon Oil", kg: 23, min: 13 },
    { name: "Butter Garlic Grill", kg: 25, min: 15 },
    { name: "Khalta Alexandrian", kg: 25, min: 15 },
    { name: "Fajita", kg: 27, min: 18 },
    { name: "Tagine White", kg: 35, min: 25 },
    { name: "Tagine Red", kg: 35, min: 25 },
    { name: "Cheese", kg: 35, min: 25 },
    { name: "Shrimp Butterfly", kg: 35, min: 25 },
    { name: "Dynamic", kg: 27, min: 18 },
    { name: "Arabic Cajun", kg: 35, min: 25 },
    { name: "Potato Tray", note: "red sauce / white sauce / lemon oil", kg: 35, min: 25 },
    { name: "Cream Soup", kg: 40, min: 25, gapBefore: true },
    { name: "Red Soup / Clear", kg: 30, min: 15 },
    { name: "Pan", note: "butter and garlic · red sauce · garlic and celery · oil and lemon cream", kg: 25, min: 15 },
  ],
};

export const INDIAN: ChargeGroup = {
  title: "Indian",
  rows: [
    { name: "Steam", kg: 25, min: 15 },
    { name: "Indian Fry", kg: 20, min: 10 },
    { name: "Tawa", note: "red, green, mango", kg: 27, min: 19 },
    { name: "Indian Curry", note: "mango, spicy", kg: 37, min: 20 },
    { name: "Roast", kg: 35, min: 22 },
    { name: "Indian Bucket", note: "with sweet corn", kg: 35, min: 25 },
  ],
};

export const SPECIAL_SAUCE: ChargeGroup = {
  title: "Our Special Sauce",
  rows: [
    { name: "Cajun", kg: 35, min: 20 },
    { name: "Sinigang Soup", kg: 35, min: 20 },
    { name: "Creamy Butter", kg: 30, min: 20 },
    { name: "Jalapeño", kg: 30, min: 20 },
    { name: "Soya Sauce", kg: 25, min: 15 },
    { name: "Sweet and Sour", kg: 25, min: 15 },
  ],
};

export const PREPARATION_TIME_NOTE =
  "Preparation time depends on the kitchen's current workload and order queue. We appreciate your patience and understanding.";
