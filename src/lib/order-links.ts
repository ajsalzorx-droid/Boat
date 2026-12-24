import 'server-only'
import type { Db } from 'mongodb'
import type { IdDoc } from '@/lib/mongodb'
import { cancelKitchen, kitchenTickets } from '@/lib/kitchen-data'
import { releaseTables } from '@/lib/tables-data'

// A delivery, or a booking's pre-order, is two records: the delivery / booking itself, and its food as
// an order on the dashboard ("orders", with delivery_id / booking_id). These keep the two in step.

// The delivery was handed over, or the guests' visit is over: the food the kitchen finished has been
// served, so its orders are completed and count as revenue (src/lib/revenue.ts), without anyone having
// to press Complete Order as well. The same for an order that never went on the kitchen screen (a table's
// order nobody moved there: the kitchen was told by hand). Food the kitchen has on its screen and has not
// finished is left pending, for staff to look at: it may never have been served.
export async function completeServedOrders(db: Db, of: { booking_id: string } | { delivery_id: string }) {
  const orders = db.collection<IdDoc>('orders')
  const pending = await orders.find({ ...of, status: 'pending' }, { projection: { _id: 1 } }).toArray()
  if (!pending.length) return
  const unfinished = await kitchenTickets(db).find({ _id: { $in: pending.map((o) => o._id) }, status: { $ne: 'done' } }, { projection: { _id: 1 } }).toArray()
  const open = new Set(unfinished.map((t) => t._id))
  const served = pending.map((o) => o._id).filter((id) => !open.has(id))
  if (!served.length) return
  await orders.updateMany({ _id: { $in: served }, status: 'pending' }, { $set: { status: 'completed', completed_at: new Date() } })
}

export type CancelledOrder =
  | { ok: false; error: string }
  // parent: the delivery or booking cancelled with the order (as it was before), null when only the order was
  | { ok: true; order: IdDoc; parent: { collection: 'deliveries' | 'bookings'; doc: IdDoc } | null }

// Cancel on a dashboard order. A delivery's order is the delivery, and a pre-order is part of its
// booking, so that is cancelled with it and the booking's tables are free again. An order guests placed
// at their table is only that order: they are still sitting there, so their booking stays. For the same
// reason a pre-order's booking stays when the guests have other orders at the table.
export async function cancelOrderAndParent(db: Db, id: string, reason: string | null): Promise<CancelledOrder> {
  const gone = { ok: false as const, error: 'Only pending orders can be cancelled. Refresh the list and try again.' }
  const orders = db.collection<IdDoc>('orders')
  const order = await orders.findOne({ _id: id, status: 'pending' })
  if (!order) return gone

  const link =
    order.source === 'delivery' && order.delivery_id
      ? { collection: 'deliveries' as const, id: String(order.delivery_id) }
      : order.source === 'booking' && order.booking_id
        ? { collection: 'bookings' as const, id: String(order.booking_id) }
        : null
  const doc = link ? await db.collection<IdDoc>(link.collection).findOne({ _id: link.id }) : null
  // The customer has their food: a "cancelled" message now would be wrong
  if (link?.collection === 'deliveries' && doc?.complete_notified_at)
    return { ok: false, error: 'The customer already has this order, so it can not be cancelled. Press Complete Order instead.' }

  const cancelled = { status: 'cancelled', cancel_reason: reason }
  const before = await orders.findOneAndUpdate({ _id: id, status: 'pending' }, { $set: cancelled })
  if (!before) return gone
  await cancelKitchen(db, { _id: id })

  if (!link || !doc || (doc.status !== 'new' && doc.status !== 'confirmed')) return { ok: true, order: before, parent: null }
  if (link.collection === 'bookings') {
    const others = await orders.findOne({ booking_id: link.id, _id: { $ne: id }, status: { $ne: 'cancelled' } }, { projection: { _id: 1 } })
    if (others) return { ok: true, order: before, parent: null }
  }
  await db.collection<IdDoc>(link.collection).updateOne({ _id: link.id }, { $set: { ...cancelled, updated_at: new Date() } })
  if (link.collection === 'bookings') await releaseTables(db, link.id)
  return { ok: true, order: before, parent: { collection: link.collection, doc } }
}
