// Fresh catch orders: one or more fish from Admin -> Fish, ordered on /fresh-catch (from a cooking
// style's "Book", src/components/StyleDetail.tsx). The customer chooses a table booking (saved in
// Admin -> Table Booking) or takeaway (saved with the deliveries, shown in Admin -> Take Away); for each fish its weight,
// cleaned or unclean, the style, how spicy and which ingredients to leave out; and can add a short
// note. Both are tagged "Fresh Catch" there.
// Safe in client components (no database here); the server check is src/lib/fresh-catch-data.ts.

import { SPICE_LEVELS, type DishChoices, type SpiceLevel } from '@/lib/dish-options'
import { formatPrice } from '@/lib/offers'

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

// The fish itself is never charged, only its processing and cleaning (catchFishPrice). The customer types the weight, within
// the weight taker's limits (WEIGH_MIN_KG to WEIGH_MAX_KG) and to the gram
export const CATCH_DEFAULT_KG = 1
export const isCatchWeight = (v: unknown): v is number => isWeighedKg(v) && roundKg(v) === v
export const kgLabel = (kg: number) => `${kg} kg`

// Cleaned or unclean: "Unclean" adds the fish's cleaning charge (Admin -> Fish, flat, once per fish)
export const CATCH_CLEANING = ['cleaned', 'unclean'] as const
export type CatchCleaning = (typeof CATCH_CLEANING)[number]
export const isCatchCleaning = (v: unknown): v is CatchCleaning => (CATCH_CLEANING as readonly unknown[]).includes(v)
export const cleaningLabel = (c: CatchCleaning) => (c === 'unclean' ? 'Unclean' : 'Cleaned')

const round2 = (n: number) => Math.round(n * 100) / 100
// What one fish adds to the order: its processing charge for the weight (processingPerKg) and its
// cleaning charge when "Unclean". The fish itself is not charged. The cooking style's
// separate charges are added once per order, not here. The weight taker screen and the server work
// it out the same way.
export const catchFishPrice = (kg: number, cleaning: CatchCleaning, cleaningCharge: number | null | undefined, processing: number | null | undefined, minimum?: number | null) =>
  round2((cleaning === 'unclean' ? cleaningCharge ?? 0 : 0) + processingFor(processing, kg, minimum))
// The processing charge for a fish's weight: AED 20 per kg, 1.5 kg = AED 30. minimum: never less than
// this for one fish (AED 20 per kg with a minimum of 10: 0.25 kg = AED 10); no rate = no charge at all
export const processingFor = (perKg: number | null | undefined, kg: number, minimum?: number | null) => (perKg ? round2(Math.max(perKg * kg, minimum ?? 0)) : 0)
// An amount added to an order (AED), as saved or typed: null = none
export const chargeAmount = (v: unknown): number | null => {
  const n = Number(v)
  return v == null || !Number.isFinite(n) || n <= 0 ? null : round2(n)
}

// A fish's own processing charge per kg (Admin -> Fish), used for that fish instead of the cooking style's.
// null = not set: the cooking style's applies; 0 = no processing charge for this fish
export const fishProcessing = (v: unknown): number | null => {
  const n = Number(v)
  return v == null || v === '' || !Number.isFinite(n) || n < 0 ? null : round2(n)
}
// The processing charge per kg for one fish: its own (fishProcessing), or else the cooking style's;
// null = none
export const processingPerKg = (own: number | null | undefined, style: number | null | undefined) => chargeAmount(own ?? style)
// The minimum that goes with that rate: the fish's own when the fish has its own rate, or else the
// cooking style's; null = none
export const processingMinimum = (own: number | null | undefined, ownMin: unknown, styleMin: unknown) => chargeAmount(own == null ? styleMin : ownMin)

// A cooking style's separate charges (Admin -> Cooking Styles): one for Indian, one for Arabic, on
// top of its processing charge. Which one is added depends on the style the customer picks for the
// fish: once per order whatever the weight (Indian and Arabic fish together: each once).
export type StyleCharges = Partial<Record<CatchStyle, number | null>>
export type StyleCharge = { style: CatchStyle; charge: number }
export const styleChargesFor = (charges: StyleCharges | null | undefined, styles: readonly string[]): StyleCharge[] =>
  CATCH_STYLES.flatMap((style) => {
    const charge = styles.includes(style) ? chargeAmount(charges?.[style]) : null
    return charge ? [{ style, charge }] : []
  })
// "Arabic +AED 15 · Indian +AED 10"; "" when neither has one
export const styleChargesText = (charges: StyleCharges | null | undefined) =>
  styleChargesFor(charges, CATCH_STYLES).map((c) => `${c.style} +AED ${formatPrice(c.charge)}`).join(' · ')
// Everything added once per order: the separate charges of the styles used, and the processing charge
// of an order from before it was per kg (FreshCatchInfo.charge)
export const orderCharges = (processing: number | null | undefined, styleCharges: StyleCharge[] | null | undefined) =>
  round2((processing ?? 0) + (styleCharges ?? []).reduce((sum, c) => sum + c.charge, 0))

// The whole fresh catch order: every fish, plus the charges once (orderCharges)
export const catchOrderTotal = (fishPrices: number[], charge = 0) => round2(fishPrices.reduce((sum, p) => sum + p, 0) + charge)

// One fish the customer chose (sent from the form; checked again on the server)
export type CatchFishChoice = {
  id: string // the fish's id (Admin -> Fish)
  kg: number // typed by the customer (isCatchWeight)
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
  // charges are added once to the order, looked up on the server, never from the browser.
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
  cleaning: CatchCleaning
  cleaning_charge?: number | null // added (when "Unclean"), included in price
  processing_per_kg?: number | null // its processing charge per kg (processingPerKg), for its weight included in price; null = none
  processing_min?: number | null // the least that charge can be for this fish (processingMinimum); null = no minimum
  style: string
  discount?: number | null // older orders (when the fish itself was charged): an offer's % off it
  price: number // its processing and cleaning charge (not the order's charges); older orders: the fish itself too
} & DishChoices

// Saved with the booking or delivery, so the admin cards can tag it and show the choices.
// Orders since several fish could be ordered have them in fish; older ones have a single fish in
// name, style, kg, discount and the choices.
export type FreshCatchInfo = {
  name: string // the fish (several: "Hammour, Kingfish")
  style: string
  kg?: number | null // older orders: the weight ordered (orders saved before fish were priced per kg have none)
  price: number // every fish, with cleaning and the charges (and the table charge)
  cooking?: string | null // the cooking style (Admin -> Cooking Styles)
  charge?: number | null // older orders (before it was per kg, see fish): its processing charge, once per order, included in price
  style_charges?: StyleCharge[] // its separate charges for the styles ordered (each once per order), included in price
  // A table booking's table charge, typed by the weight taker when confirming (null = none): included
  // in price and the booking's total, shown as its own line (it is in no dish's price)
  table_charge?: number | null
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
// A fresh catch order that waits for the weight taker (orders with fish, not weighed yet)
export const needsWeighing = (fc: FreshCatchInfo | null | undefined) => !!fc?.fish?.length && !fc.weighed_at

// The table charge typed on the weight taker screen: AED 0 to 10,000
export const TABLE_CHARGE_MAX = 10_000
export const isTableCharge = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= TABLE_CHARGE_MAX

// The order once weighed (kgs: each fish's weight on the scale, in the order's fish order): each
// fish with its processing charge for that weight and its cleaning charge as ordered (an order
// placed when the fish itself was charged: no longer); its dish line
// (the order's first lines are its fish, see freshCatchLines) renamed and repriced, the charges
// still once, in the first; the order's total changed by the difference only, so its other
// dishes stay as they are. tableCharge: on top of it all, in no dish's price. null when the order's lines don't start with its fish.
type CatchItem = { name: string; quantity: number; price: number } & DishChoices
export function weighCatch(fc: FreshCatchInfo, items: CatchItem[], itemsTotal: number | null | undefined, kgs: number[], tableCharge = 0) {
  const fish = fc.fish ?? []
  if (!fish.length || kgs.length !== fish.length || items.length < fish.length) return null
  const charge = orderCharges(fc.charge, fc.style_charges)
  const weighed: FreshCatchFish[] = fish.map((f, i) => {
    return { ...f, kg: kgs[i], ordered_kg: f.ordered_kg ?? f.kg, discount: null, price: catchFishPrice(kgs[i], f.cleaning, f.cleaning_charge, f.processing_per_kg, f.processing_min) }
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
    itemsTotal: round2(totalBefore - before + sum(lines.slice(0, fish.length)) + tableCharge),
    total: catchOrderTotal(weighed.map((f) => f.price), round2(charge + tableCharge)),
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
    if (!isCatchWeight(f.kg)) return `Please enter the weight${which} in kg (${WEIGH_MIN_KG} to ${WEIGH_MAX_KG}).`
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
