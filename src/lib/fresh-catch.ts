// Fresh catch orders: a fish from Admin -> Fish, ordered on /fresh-catch (from a cooking style's
// "Book", src/components/StyleDetail.tsx). The customer chooses a table booking (saved in
// Admin -> Table Booking) or takeaway (saved in Admin -> Delivery), the cooking style, how spicy,
// which ingredients to leave out, and can add a short note. Both are tagged "Fresh Catch" there.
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

// What the customer chose for the fish (sent from the form; checked again on the server)
export type CatchChoice = {
  id: string // the fish's id (Admin -> Fish)
  style: string
  spice: SpiceLevel | '' // '' = as the chef makes it
  without: string[] // ingredients to leave out
  note: string
  // The cooking style the customer booked from (Admin -> Cooking Styles, its name; "" = none). Its
  // processing charge is added to the fish's price, looked up on the server, never from the browser.
  cooking?: string
}

export const COOKING_NAME_MAX = 60
// A cooking style's short ingredients note (Admin -> Fresh Catch), shown on the Your Fish page
export const STYLE_INGREDIENTS_MAX = 150
// A cooking style's cuisine: one of CATCH_STYLES, or "" (styles saved before it was asked)
export const isCatchStyle = (v: unknown): v is CatchStyle => (CATCH_STYLES as readonly unknown[]).includes(v)

// Saved with the booking or delivery, so the admin cards can tag it and show the choices
export type FreshCatchInfo = {
  name: string // the fish
  style: string
  price: number // the fish with the processing charge
  cooking?: string | null // the cooking style (Admin -> Cooking Styles)
  charge?: number | null // its processing charge, included in price
  discount?: number | null // a "Fresh catch fish" offer's % off the fish (not the charge), included in price
  note?: string | null
} & DishChoices

// The fish as a dish line ("Hammour · Arabic style · Grilled"), so the kitchen screen, WhatsApp
// messages and totals show it like any other dish
export const catchLineName = (fish: string, style: string, cooking?: string | null) =>
  `${fish} · ${style} style${cooking ? ` · ${cooking}` : ""}`

// A message for the customer, or null when the choice is fine
export function catchChoiceProblem(c: CatchChoice | null | undefined): string | null {
  if (!c || typeof c.id !== 'string' || !c.id) return 'Please choose a fish.'
  if (!(CATCH_STYLES as readonly string[]).includes(c.style)) return 'Please choose a style (Arabic or Indian).'
  if (c.spice && !(SPICE_LEVELS as readonly string[]).includes(c.spice)) return 'Please choose a spice level from the list.'
  if (!Array.isArray(c.without) || c.without.length > 30) return 'Please choose the ingredients again.'
  if (typeof c.note !== 'string' || c.note.trim().length > CATCH_NOTE_MAX) return `The note is too long (max ${CATCH_NOTE_MAX} characters).`
  if (/[<>]/.test(c.note)) return 'Please remove < and > from the note.'
  if (c.cooking !== undefined && (typeof c.cooking !== 'string' || c.cooking.length > COOKING_NAME_MAX)) return 'Please choose the cooking style again.'
  return null
}
