// Delivery orders: placed from a dish's "Add to order" -> Delivery (src/components/DishDetail.tsx),
// saved in the "deliveries" collection, handled in Admin -> Delivery. Confirming one asks for the
// cooking time, sends the food to the kitchen screen and tells the customer on WhatsApp.
// Also the cooking time asked when confirming a table booking with pre-ordered dishes.
// Safe in client components (no database here).

import { formatPrice } from '@/lib/offers'
import { dishWithChoices, type DishChoices } from '@/lib/dish-options'
import { needsWeighing, type FreshCatchInfo } from '@/lib/fresh-catch'

export type DeliveryStatus = 'new' | 'confirmed' | 'cancelled'

// A dish as saved with the delivery (price = one portion, offer applied when ordered)
export type DeliveryItem = { name: string; quantity: number; price: number } & DishChoices // spice, ingredients left out

// The choices when confirming (minutes)
export const COOKING_TIMES = [10, 15, 20, 25, 30, 40, 45, 60, 75, 90, 120]
export const DEFAULT_COOKING_MIN = 30
export const isCookingTime = (n: unknown): n is number => typeof n === 'number' && COOKING_TIMES.includes(n)

// 30 -> "30 minutes", 60 -> "1 hour", 90 -> "1 hour 30 minutes"
export function cookingLabel(min: number) {
  const h = Math.floor(min / 60)
  const m = min % 60
  const hours = h ? `${h} ${h === 1 ? 'hour' : 'hours'}` : ''
  const mins = m ? `${m} minutes` : ''
  return [hours, mins].filter(Boolean).join(' ')
}

// A time of day in Dubai: "7:45 PM". Every time in the admin and kitchen is shown in Dubai time
// (the restaurant's clock, as the booking times and WhatsApp messages are), whatever the device's
// own time zone, so the same moment never shows as two different times.
export const dubaiClock = (d: Date | string) =>
  new Date(d).toLocaleTimeString('en-US', { timeZone: 'Asia/Dubai', hour: 'numeric', minute: '2-digit' })

// "\nWeight taken: 11:07 AM, 14 Dec 2026": the line the WhatsApp confirmation of a weighed fresh
// catch order gets (booking and take away), with when the weight taker weighed the fish, in Dubai
// time. The full date, as the message may be read (or sent again) on another day. '' when not weighed
export function weighedLine(at: Date | string | null | undefined) {
  if (!at || Number.isNaN(new Date(at).getTime())) return ''
  const date = new Date(at).toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', day: 'numeric', month: 'short', year: 'numeric' })
  return `\nWeight taken: ${dubaiClock(at)}, ${date}`
}

// "Today, 9:23 AM", "Yesterday, 11:05 PM" or "28 Nov, 9:23 AM": a date and time in Dubai
export function dubaiDateTime(d: Date | string, now: Date = new Date()) {
  const day = (x: Date) => x.toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' }) // 2026-11-30
  const at = new Date(d)
  const today = day(now)
  const yesterday = day(new Date(now.getTime() - 86_400_000))
  const date =
    day(at) === today ? 'Today' : day(at) === yesterday ? 'Yesterday' : at.toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', day: 'numeric', month: 'short' })
  return `${date}, ${dubaiClock(at)}`
}

const lineTotal = (i: DeliveryItem) => `AED ${formatPrice(Math.round(i.price * i.quantity * 100) / 100)}`

// Values for the WhatsApp templates (src/lib/whatsapp-api.ts). Template values can't hold line
// breaks, so the dishes are one line, comma separated.
// A fresh catch order not weighed yet: no price on its fish (its first lines) and no total, as on
// the order form; the confirmation has them once the weight taker has weighed the fish.
export function deliveryMessageParams(d: { name: string; items: DeliveryItem[]; items_total: number; location: string; fresh_catch?: FreshCatchInfo | null }) {
  const unpriced = needsWeighing(d.fresh_catch) ? d.fresh_catch!.fish!.length : 0
  return {
    customer_name: d.name,
    dishes: d.items.map((i, idx) => `${i.quantity} x ${dishWithChoices(i)}${idx < unpriced ? '' : ` (${lineTotal(i)})`}`).join(', '),
    total: unpriced ? 'we will send it to you after weighing your fish' : `AED ${formatPrice(d.items_total)}`,
    location: d.location,
  }
}
