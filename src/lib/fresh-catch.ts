// Fresh catch orders: one or more fish from Admin -> Fish, ordered on /fresh-catch (from a cooking
// style's "Book", src/components/StyleDetail.tsx). The customer chooses a table booking (saved in
// Admin -> Table Booking) or takeaway (saved in Admin -> Delivery); for each fish its weight,
// cleaned or unclean, the style, how spicy and which ingredients to leave out; and can add a short
// note. Both are tagged "Fresh Catch" there.
// Safe in client components (no database here); the server check is src/lib/fresh-catch-data.ts.

import { SPICE_LEVELS, type DishChoices, type SpiceLevel } from '@/lib/dish-options'

export const CATCH_STYLES = ['Arabic', 'Indian'] as const
export type CatchStyle = (typeof CATCH_STYLES)[number]

export type CatchOrderType = 'table' | 'takeaway'
export const CATCH_ORDER_TYPES: { value: CatchOrderType; label: string }[] = [
  { value: 'table', label: 'Table Booking' },
  { value: 'takeaway', label: 'Take Away' },
]

export const CATCH_NOTE_MAX = 300
// Fish in one order (more: call us)
export const MAX_CATCH_FISH = 5

// The fish is priced per kg (Admin -> Fish); the customer picks one of these weights
export const CATCH_WEIGHTS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5] as const
export const CATCH_DEFAULT_KG = 1
export const isCatchWeight = (v: unknown): v is number => (CATCH_WEIGHTS as readonly unknown[]).includes(v)
export const kgLabel = (kg: number) => `${kg} kg`

// Cleaned or unclean: "Unclean" adds the fish's cleaning charge (Admin -> Fish, flat, once per fish)
export const CATCH_CLEANING = ['cleaned', 'unclean'] as const
export type CatchCleaning = (typeof CATCH_CLEANING)[number]
export const isCatchCleaning = (v: unknown): v is CatchCleaning => (CATCH_CLEANING as readonly unknown[]).includes(v)
export const cleaningLabel = (c: CatchCleaning) => (c === 'unclean' ? 'Unclean' : 'Cleaned')

const round2 = (n: number) => Math.round(n * 100) / 100
// One fish: its price per kg (offer already taken off) for the weight, plus its cleaning charge
// when "Unclean". The cooking style's processing charge is added once per order, not here.
// The order form and the server work it out the same way.
export const catchFishPrice = (perKg: number, kg: number, cleaning: CatchCleaning, cleaningCharge: number | null | undefined) =>
  round2(perKg * kg + (cleaning === 'unclean' ? cleaningCharge ?? 0 : 0))
// The whole fresh catch order: every fish, plus the processing charge once
export const catchOrderTotal = (fishPrices: number[], charge = 0) => round2(fishPrices.reduce((sum, p) => sum + p, 0) + charge)

// One fish the customer chose (sent from the form; checked again on the server)
export type CatchFishChoice = {
  id: string // the fish's id (Admin -> Fish)
  kg: number // one of CATCH_WEIGHTS
  cleaning: CatchCleaning
  style: string
  spice: SpiceLevel | '' // '' = as the chef makes it
  without: string[] // ingredients to leave out
}

// What the customer chose (sent from the form; checked again on the server)
export type CatchChoice = {
  fish: CatchFishChoice[] // 1 to MAX_CATCH_FISH
  note: string
  // The cooking style the customer booked from (Admin -> Cooking Styles, its name; "" = none). Its
  // processing charge is added once to the order, looked up on the server, never from the browser.
  cooking?: string
}

export const COOKING_NAME_MAX = 60
// A cooking style's short ingredients note (Admin -> Fresh Catch), shown on the Your Fish page
export const STYLE_INGREDIENTS_MAX = 150
// A cooking style's cuisine: one of CATCH_STYLES, or "" (styles saved before it was asked)
export const isCatchStyle = (v: unknown): v is CatchStyle => (CATCH_STYLES as readonly unknown[]).includes(v)

// One fish of an order, as saved
export type FreshCatchFish = {
  name: string
  kg: number // the weight ordered; once weighed, the weight on the scale
  ordered_kg?: number | null // once weighed: the weight the customer chose
  per_kg?: number | null // its price per kg when ordered, offer taken off (older orders: none)
  cleaning: CatchCleaning
  cleaning_charge?: number | null // added (when "Unclean"), included in price
  style: string
  discount?: number | null // a "Fresh catch fish" offer's % off the fish, included in price
  price: number // the fish for its weight, with its cleaning charge (not the processing charge)
} & DishChoices

// Saved with the booking or delivery, so the admin cards can tag it and show the choices.
// Orders since several fish could be ordered have them in fish; older ones have a single fish in
// name, style, kg, discount and the choices.
export type FreshCatchInfo = {
  name: string // the fish (several: "Hammour, Kingfish")
  style: string
  kg?: number | null // older orders: the weight ordered (orders saved before fish were priced per kg have none)
  price: number // every fish, with cleaning and the processing charge
  cooking?: string | null // the cooking style (Admin -> Cooking Styles)
  charge?: number | null // its processing charge (once per order), included in price
  discount?: number | null // older orders: a "Fresh catch fish" offer's % off the fish
  note?: string | null
  fish?: FreshCatchFish[]
  // Orders with fish: the weight taker weighs them and confirms (/weight-taker); until then admin
  // and reception can't confirm them
  weighed_at?: string | Date | null
  weighed_by?: string | null // the weight taker's username
} & DishChoices

// The actual weight typed on the weight taker screen: 50 g to 50 kg, to the gram
export const WEIGH_MIN_KG = 0.05
export const WEIGH_MAX_KG = 50
export const isWeighedKg = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= WEIGH_MIN_KG && v <= WEIGH_MAX_KG
export const roundKg = (kg: number) => Math.round(kg * 1000) / 1000
// A fish's price per kg: saved with the order, or (orders from before it was saved) worked back
// from its price for the weight ordered
export const perKgOf = (f: Pick<FreshCatchFish, 'per_kg' | 'price' | 'kg' | 'ordered_kg' | 'cleaning_charge'>) =>
  f.per_kg ?? round2((f.price - (f.cleaning_charge ?? 0)) / (f.ordered_kg ?? f.kg))
// A fresh catch order that waits for the weight taker (orders with fish, not weighed yet)
export const needsWeighing = (fc: FreshCatchInfo | null | undefined) => !!fc?.fish?.length && !fc.weighed_at

// The order once weighed (kgs: each fish's weight on the scale, in the order's fish order): each
// fish at its price per kg for that weight, with its cleaning charge as ordered; its dish line
// (the order's first lines are its fish, see freshCatchLines) renamed and repriced, the processing
// charge still once, in the first; the order's total changed by the difference only, so its other
// dishes stay as they are. null when the order's lines don't start with its fish.
type CatchItem = { name: string; quantity: number; price: number } & DishChoices
export function weighCatch(fc: FreshCatchInfo, items: CatchItem[], itemsTotal: number | null | undefined, kgs: number[]) {
  const fish = fc.fish ?? []
  if (!fish.length || kgs.length !== fish.length || items.length < fish.length) return null
  const charge = fc.charge ?? 0
  const weighed: FreshCatchFish[] = fish.map((f, i) => {
    const perKg = perKgOf(f)
    return { ...f, kg: kgs[i], ordered_kg: f.ordered_kg ?? f.kg, per_kg: perKg, price: catchFishPrice(perKg, kgs[i], f.cleaning, f.cleaning_charge) }
  })
  const sum = (lines: CatchItem[]) => lines.reduce((s, l) => s + l.price * l.quantity, 0)
  const lines = items.map((i) => ({ ...i }))
  const before = sum(lines.slice(0, fish.length))
  weighed.forEach((f, i) => {
    lines[i] = { ...lines[i], name: catchLineName(f.name, f.style, fc.cooking, f.kg, f.cleaning), quantity: 1, price: i === 0 ? catchOrderTotal([f.price], charge) : f.price }
  })
  const totalBefore = typeof itemsTotal === 'number' ? itemsTotal : sum(items)
  return {
    fish: weighed,
    items: lines,
    itemsTotal: round2(totalBefore - before + sum(lines.slice(0, fish.length))),
    total: catchOrderTotal(weighed.map((f) => f.price), charge),
    changed: weighed.filter((f) => f.kg !== f.ordered_kg), // weighed differently from what was chosen
  }
}

// A fish as a dish line ("Hammour · 1.5 kg · Unclean · Arabic style · Grilled"), so the kitchen
// screen, WhatsApp messages and totals show it like any other dish
export const catchLineName = (fish: string, style: string, cooking?: string | null, kg?: number | null, cleaning?: CatchCleaning) =>
  `${fish}${kg ? ` · ${kgLabel(kg)}` : ""}${cleaning ? ` · ${cleaningLabel(cleaning)}` : ""} · ${style} style${cooking ? ` · ${cooking}` : ""}`

// A message for the customer, or null when the choice is fine
export function catchChoiceProblem(c: CatchChoice | null | undefined): string | null {
  if (!c || !Array.isArray(c.fish) || c.fish.length === 0) return 'Please choose a fish.'
  if (c.fish.length > MAX_CATCH_FISH) return `You can order up to ${MAX_CATCH_FISH} fish at once. For more please call us.`
  for (const [i, f] of c.fish.entries()) {
    const which = c.fish.length > 1 ? ` for fish ${i + 1}` : ''
    if (!f || typeof f.id !== 'string' || !f.id) return `Please choose a fish${which}.`
    if (!isCatchWeight(f.kg)) return `Please choose the weight${which}.`
    if (!isCatchCleaning(f.cleaning)) return `Please choose cleaned or unclean${which}.`
    if (!(CATCH_STYLES as readonly string[]).includes(f.style)) return `Please choose a style (Arabic or Indian)${which}.`
    if (f.spice && !(SPICE_LEVELS as readonly string[]).includes(f.spice)) return `Please choose a spice level from the list${which}.`
    if (!Array.isArray(f.without) || f.without.length > 30) return `Please choose the ingredients again${which}.`
  }
  if (typeof c.note !== 'string' || c.note.trim().length > CATCH_NOTE_MAX) return `The note is too long (max ${CATCH_NOTE_MAX} characters).`
  if (/[<>]/.test(c.note)) return 'Please remove < and > from the note.'
  if (c.cooking !== undefined && (typeof c.cooking !== 'string' || c.cooking.length > COOKING_NAME_MAX)) return 'Please choose the cooking style again.'
  return null
}
