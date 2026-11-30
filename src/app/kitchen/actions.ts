'use server'

import { AuthError, verifyStaff } from '@/lib/auth'
import { toPlain, type IdDoc } from '@/lib/mongodb'
import type { Role } from '@/lib/session'
import type { Chef, KitchenItem, KitchenStatus } from '@/lib/kitchen'
import { dishImages, kitchenChefs, kitchenTickets } from '@/lib/kitchen-data'

// The kitchen screen's own actions: kitchen accounts and admins may use them. The kitchen sees only
// the orders the admin moved there (src/lib/kitchen.ts), with what the cooks need: no prices, no
// revenue. A chef starts an order under their name (no one else can take it), then completes it.

export type KitchenOrder = {
  id: string
  table: string
  name?: string | null
  items: KitchenItem[]
  status: KitchenStatus
  chef: string | null
  source?: 'booking' | 'delivery' | null // a confirmed table booking's pre-order, a delivery (otherwise a table's order)
  location?: string | null // delivery: the address
  cooking_minutes?: number | null // cooking time set when confirmed (deliveries, booking pre-orders)
  ready_at?: string | null // delivery: confirmed + cooking time
  cook_at?: string | null // booking pre-order: when to start (cooking time before the guests come)
  booking_date?: string | null // when the guests come, e.g. "Fri, 20 Nov 2026"
  booking_time?: string | null // e.g. "5:00 PM"
  sent_at: string
  started_at: string | null
  completed_at?: string | null // done: when the chef pressed Complete
}

// Completed orders the kitchen screen still lists (the Completed tab), newest first
const DONE_SHOWN = 50

type Result<T> = { ok: true; data: T } | { ok: false; error: string; status?: number }

const KITCHEN_ROLES: Role[] = ['kitchen', 'admin']

async function withKitchen<T>(fn: (db: Awaited<ReturnType<typeof verifyStaff>>['db'], role: Role) => Promise<T>): Promise<Result<T>> {
  try {
    const { db, user } = await verifyStaff(KITCHEN_ROLES)
    return { ok: true, data: await fn(db, user.role) }
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message, status: e.status }
    console.error('Kitchen action failed:', e)
    return { ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' }
  }
}

// Orders to cook (waiting and cooking), oldest first (the first one in is the first one out), then
// the latest completed ones (the Completed tab; not those an admin deleted from this screen), and
// the chefs who can take them
export async function kitchenOrders() {
  return withKitchen(async (db, role) => {
    const [active, done, chefs] = await Promise.all([
      kitchenTickets(db).find({ status: { $in: ['waiting', 'cooking'] } }).sort({ sent_at: 1, _id: 1 }).limit(200).toArray(),
      kitchenTickets(db).find({ status: 'done', hidden_in_kitchen: { $ne: true } }).sort({ completed_at: -1, _id: 1 }).limit(DONE_SHOWN).toArray(),
      kitchenChefs(db).find().sort({ name: 1 }).toArray(),
    ])
    const rows = [...active, ...done]
    const images = await dishImages(db, rows.flatMap((r) => r.items.filter((i) => !i.image).map((i) => i.name)))
    return {
      // A photo missing on the record (saved before it had one) comes from the menu now
      orders: rows.map((d) => {
        const o = toPlain(d) as unknown as KitchenOrder
        return { ...o, items: o.items.map((i) => (i.image ? i : { ...i, image: images.get(i.name.trim().toLowerCase()) ?? null })) }
      }),
      chefs: chefs.map((c): Chef => ({ id: c._id, name: c.name })),
      role,
    }
  })
}

// "Start processing": the chef takes the order. Only a waiting order can be taken, so when two
// chefs tap at once, the first one gets it and the other is told who has it.
export async function kitchenStartOrder(id: string, chefId: string) {
  return withKitchen(async (db) => {
    const chef = await kitchenChefs(db).findOne({ _id: String(chefId) })
    if (!chef) throw new Error('Please choose your name.')
    const res = await kitchenTickets(db).updateOne({ _id: String(id), status: 'waiting' }, { $set: { status: 'cooking', chef: chef.name, started_at: new Date() } })
    if (res.matchedCount) return { chef: chef.name }
    const now = await kitchenTickets(db).findOne({ _id: String(id) }, { projection: { status: 1, chef: 1 } })
    if (now?.status === 'cooking') throw new Error(`${now.chef ?? 'Another chef'} is already cooking this order.`)
    throw new Error('This order is no longer waiting. Please refresh.')
  })
}

// "Complete": the order is done, on the dashboard too
// "Delete" on a completed order: admins only, completed orders only. It leaves the kitchen screen;
// the record stays (the dashboard still needs it for "Complete Order", and for its history).
export async function kitchenDeleteDone(id: string) {
  return withKitchen(async (db, role) => {
    if (role !== 'admin') throw new Error('Only an admin can delete orders from the kitchen screen.')
    const res = await kitchenTickets(db).updateOne({ _id: String(id), status: 'done' }, { $set: { hidden_in_kitchen: true } })
    if (!res.matchedCount) throw new Error('Only completed orders can be deleted. Please refresh.')
    return null
  })
}

export async function kitchenCompleteOrder(id: string) {
  return withKitchen(async (db) => {
    const now = new Date()
    const res = await kitchenTickets(db).updateOne({ _id: String(id), status: 'cooking' }, { $set: { status: 'done', completed_at: now } })
    if (!res.matchedCount) throw new Error('Only an order being cooked can be completed. Please refresh.')
    // The food is ready; the order itself stays pending until the admin presses Complete Order on
    // the dashboard (served / handed over), which shows only from now on
    return null
  })
}

