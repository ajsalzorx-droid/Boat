import 'server-only'
import type { Db, Filter } from 'mongodb'
import type { IdDoc } from '@/lib/mongodb'
import type { KitchenItem, KitchenStatus } from '@/lib/kitchen'

// Server side of the kitchen screen (src/lib/kitchen.ts): the "kitchen" and "kitchen_chefs"
// collections, and the dish photos shown on the order cards.

export type KitchenDoc = {
  _id: string // the order's id
  order_id: string
  booking_id?: string | null
  delivery_id?: string | null
  source?: 'booking' | 'delivery' | null
  table: string
  name?: string | null
  location?: string | null
  items: KitchenItem[]
  cooking_minutes?: number | null
  ready_at?: Date | null
  cook_at?: Date | null
  booking_date?: string | null
  booking_time?: string | null
  status: KitchenStatus
  chef: string | null
  sent_at: Date
  started_at: Date | null
  completed_at: Date | null
  in_kitchen_notified_at?: Date | null // "in the kitchen" sent
  customer_notified_at: Date | null
  ready_notified_at?: Date | null // delivery: "ready and on its way" sent
  hidden_in_kitchen?: boolean // a completed order an admin deleted from the kitchen screen (the record stays)
}

export type ChefDoc = { _id: string; name: string; created_at: Date }

export const kitchenTickets = (db: Db) => db.collection<KitchenDoc>('kitchen')
export const kitchenChefs = (db: Db) => db.collection<ChefDoc>('kitchen_chefs')

// The dish photos, by dish name (orders keep only the name): name in lower case -> photo
export async function dishImages(db: Db, names: string[]) {
  const wanted = [...new Set(names.map((n) => n.trim()).filter(Boolean))]
  const map = new Map<string, string>()
  if (!wanted.length) return map
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // (the menu keeps the photo as image_url; an active dish wins over a hidden one of the same name)
  const rows = await db
    .collection<IdDoc & { name: string; image_url?: string | null; is_active?: boolean }>('menu_items')
    .find({ name: { $in: wanted.map((n) => new RegExp(`^\\s*${escape(n)}\\s*$`, 'i')) }, image_url: { $nin: [null, ''] } }, { projection: { name: 1, image_url: 1, is_active: 1 } })
    .sort({ is_active: -1 })
    .toArray()
  for (const r of rows) if (r.image_url && !map.has(r.name.trim().toLowerCase())) map.set(r.name.trim().toLowerCase(), r.image_url)
  return map
}

export function withImages<T extends { name: string }>(items: T[], images: Map<string, string>) {
  return items.map((i) => ({ ...i, image: images.get(i.name.trim().toLowerCase()) ?? null }))
}

// The order left the kitchen (cancelled or deleted) before it was done
export async function cancelKitchen(db: Db, filter: Filter<KitchenDoc>) {
  await kitchenTickets(db).updateMany({ ...filter, status: { $in: ['waiting', 'cooking'] } }, { $set: { status: 'cancelled' } })
}
