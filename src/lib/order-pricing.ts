import 'server-only'
import type { Db } from 'mongodb'
import { toPlain } from '@/lib/mongodb'
import { bestOffer, offerStatus, unitPrice, type Offer } from '@/lib/offers'
import { choiceKey, cleanChoices, type DishChoices } from '@/lib/dish-options'
import type { DeliveryItem } from '@/lib/deliveries'

// Pricing an order, in one place. Every order — a guest's own order at a table or for delivery
// (src/app/menu/actions.ts), and one the desk takes for a table (src/app/admin/actions.ts) — is
// priced here, so a price or offer only ever has to change in one place and the two can not drift
// apart. The prices come from the menu in the database with the offers running now; what the
// browser sent is only the dish id and how many.

// choices (spice level, ingredients left out) are checked against the dish (src/lib/dish-options.ts)
export type OrderLine = { id: string; quantity: number } & DishChoices
export type Priced = { ok: true; items: DeliveryItem[]; total: number } | { ok: false; error: string }
export type DishDoc = { _id: string; name: string; price: number; category: string; ingredients?: string[]; spice_choice?: boolean }

// One item per dish and choices, in the order the lines came. quantity is summed (max 50).
export function mergeLines(lines: OrderLine[], menu: DishDoc[], priceOf: (m: DishDoc) => number): DeliveryItem[] {
  const byId = new Map(menu.map((m) => [m._id, m]))
  const merged = new Map<string, DeliveryItem>()
  for (const line of lines) {
    const m = byId.get(String(line.id))!
    const choices = cleanChoices(line, m)
    const key = `${m._id}#${choiceKey(choices)}`
    const same = merged.get(key)
    if (same) same.quantity = Math.min(50, same.quantity + Number(line.quantity))
    else merged.set(key, { name: m.name, quantity: Number(line.quantity), price: priceOf(m), ...choices })
  }
  return [...merged.values()]
}

// The dishes with their names and prices from the database (offers running now applied), never
// from the browser. The choices (spice, ingredients left out) are kept only where the dish allows
// them. Same dish with the same choices is merged; dishes no longer on the menu are refused.
export async function priceLines(db: Db, lines: OrderLine[]): Promise<Priced> {
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 50) {
    return { ok: false, error: 'Your cart is empty or too large.' }
  }

  // Validate quantities
  const ids = new Set<string>()
  for (const line of lines) {
    const id = String(line?.id ?? '')
    const qty = Number(line?.quantity)
    if (!id || !Number.isInteger(qty) || qty < 1 || qty > 50) {
      return { ok: false, error: 'Invalid item quantity.' }
    }
    ids.add(id)
  }

  const [menu, offerDocs] = await Promise.all([
    db
      .collection<DishDoc>('menu_items')
      .find({ is_active: true, _id: { $in: [...ids] } }, { projection: { name: 1, price: 1, category: 1, ingredients: 1, spice_choice: 1 } })
      .toArray(),
    db.collection('offers').find({ is_active: true }).toArray(),
  ])

  if (menu.length !== ids.size) {
    return { ok: false, error: 'Some items in your cart are no longer available. Please refresh the menu.' }
  }

  // Offers running right now (read fresh, not from the page cache)
  const now = Date.now()
  const offers = offerDocs.map((d) => toPlain(d) as unknown as Offer).filter((o) => offerStatus(o, now) === 'live')
  const items = mergeLines(lines, menu, (m) => unitPrice({ price: m.price, discount: bestOffer(offers, { id: m._id, category: m.category })?.percent }))
  const total = Math.round(items.reduce((sum, i) => sum + i.price * i.quantity, 0) * 100) / 100
  return { ok: true, items, total }
}
