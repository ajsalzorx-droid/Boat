'use server'

import { savedChoices, type DishChoices } from '@/lib/dish-options'
import { getDb } from '@/lib/mongodb'
import type { Document, WithId } from 'mongodb'
import { forgetPhone, verifiedPhone } from '@/lib/phone-verify'
import { whatsappDigits, type BookingStatus, type BookingType } from '@/lib/bookings'
import { isTakeaway, type DeliveryStatus } from '@/lib/deliveries'
import { needsWeighing } from '@/lib/fresh-catch'
import type { KitchenStatus } from '@/lib/kitchen'
import { customerDeliveryStatus, type OrderKind } from '@/lib/my-orders'
import { dishImages, kitchenTickets, withImages } from '@/lib/kitchen-data'

// My Orders (/my-orders): a customer's own table bookings and deliveries, found by their WhatsApp
// number. Only for the number proved on this device (src/lib/phone-verify.ts, the same check the
// booking and delivery forms use), so nobody can look up someone else's orders by typing a number.

type Item = { name: string; quantity: number; image?: string | null } & DishChoices

export type MyBooking = {
  id: string
  type: BookingType
  date: string
  time: string
  guests: number
  table: string | null
  fish_type: string | null
  status: BookingStatus
  items: Item[]
  ordered: boolean // food was ordered at the table during the visit
  items_total: number | null // null also while a fresh catch order waits for weighing
  table_charge: number | null // added by the weight taker, included in items_total
  cooking_minutes: number | null
  kitchen: KitchenStatus | null // the pre-ordered food in the kitchen
  note: string | null // the restaurant's note, written when confirming
  created_at: string
}

export type MyDelivery = {
  id: string
  items: Item[]
  items_total: number | null // null while a fresh catch order waits for weighing
  location: string
  takeaway: boolean // the customer collects it
  status: DeliveryStatus | 'completed' // completed: delivered or collected
  cooking_minutes: number | null
  ready_at: string | null
  kitchen: KitchenStatus | null
  note: string | null // the restaurant's note, written when confirming
  created_at: string
}

export type MyOrders = { phone: null } | { phone: string; bookings: MyBooking[]; deliveries: MyDelivery[] }

const LIMIT = 50

// Orders save the number as typed ("+971 50 123 4567"): the last digits find them (in any spacing),
// then the whole number is compared
function numberPattern(digits: string) {
  return digits.slice(-8).split('').join('\\D*') + '\\D*$'
}

const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null)

export async function myOrders(): Promise<MyOrders> {
  const phone = await verifiedPhone().catch(() => null)
  if (!phone) return { phone: null }
  const db = await getDb()
  const pattern = { $regex: numberPattern(phone) }
  const [bookingDocs, deliveryDocs] = await Promise.all([
    db.collection('bookings').find({ phone: pattern, hidden_by_customer_at: { $exists: false } }).sort({ created_at: -1, _id: 1 }).limit(LIMIT * 2).toArray(),
    db.collection('deliveries').find({ phone: pattern, hidden_by_customer_at: { $exists: false } }).sort({ created_at: -1, _id: 1 }).limit(LIMIT * 2).toArray(),
  ])
  const mine = (docs: WithId<Document>[]) => docs.filter((d) => whatsappDigits(String(d.phone ?? '')) === phone).slice(0, LIMIT)
  const bookings = mine(bookingDocs)
  const deliveries = mine(deliveryDocs)

  // What the kitchen is doing with the food, and the dish photos
  const ticketIds = [...bookings.map((b) => `booking-${b._id}`), ...deliveries.map((d) => `delivery-${d._id}`)]
  const allItems = [...bookings, ...deliveries].flatMap((d) => ((d.items ?? []) as Item[]).map((i) => i.name))
  const [tickets, images, tableOrders] = await Promise.all([
    kitchenTickets(db).find({ _id: { $in: ticketIds } }, { projection: { status: 1 } }).toArray(),
    dishImages(db, allItems),
    db.collection('orders').find({ booking_id: { $in: bookings.map((b) => String(b._id)) }, status: { $ne: 'cancelled' } }, { projection: { booking_id: 1 } }).toArray(),
  ])
  const orderedFor = new Set(tableOrders.map((o) => String(o.booking_id)))
  const kitchenOf = new Map(tickets.map((t) => [t._id, t.status]))
  const items = (list: unknown) => withImages(((list ?? []) as Item[]).map((i) => ({ name: i.name, quantity: i.quantity, ...savedChoices(i) })), images)

  return {
    phone,
    bookings: bookings.map((b) => ({
      id: String(b._id),
      type: b.type,
      date: b.date,
      time: b.time,
      guests: b.guests,
      table: b.table ?? null,
      fish_type: b.fish_type ?? null,
      status: b.status,
      items: items(b.items),
      ordered: orderedFor.has(String(b._id)),
      items_total: needsWeighing(b.fresh_catch) ? null : (b.items_total ?? null),
      table_charge: b.fresh_catch?.table_charge ?? null,
      cooking_minutes: b.cooking_minutes ?? null,
      kitchen: kitchenOf.get(`booking-${b._id}`) ?? null,
      // confirmed: the restaurant's note; cancelled: the reason given
      note: b.status === 'confirmed' || b.status === 'completed' ? (b.customer_note ?? null) : b.status === 'cancelled' ? (b.cancel_reason ?? null) : null,
      created_at: iso(b.created_at) ?? '',
    })),
    deliveries: deliveries.map((d) => ({
      id: String(d._id),
      items: items(d.items),
      items_total: needsWeighing(d.fresh_catch) ? null : d.items_total,
      location: d.location,
      takeaway: isTakeaway(d),
      status: customerDeliveryStatus(d),
      cooking_minutes: d.cooking_minutes ?? null,
      ready_at: iso(d.ready_at),
      kitchen: kitchenOf.get(`delivery-${d._id}`) ?? null,
      note: d.status === 'confirmed' ? (d.customer_note ?? null) : d.status === 'cancelled' ? (d.cancel_reason ?? null) : null,
      created_at: iso(d.created_at) ?? '',
    })),
  }
}

// "Remove" on a card: the order leaves the customer's My Orders list (hidden_by_customer_at). The
// restaurant's own record stays (Admin keeps the booking or delivery, its history and revenue).
// Only the verified number's own orders, and only once done with: cancelled, or the food ready.
export async function removeMyOrder(kind: 'booking' | 'delivery', id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const phone = await verifiedPhone().catch(() => null)
  if (!phone) return { ok: false, error: 'Please verify your number again.' }
  if (kind !== 'booking' && kind !== 'delivery') return { ok: false, error: 'Invalid order.' }
  const db = await getDb()
  const col = db.collection<{ _id: string; phone?: string; status?: string; complete_notified_at?: Date | null }>(kind === 'booking' ? 'bookings' : 'deliveries')
  const doc = await col.findOne({ _id: String(id) }, { projection: { phone: 1, status: 1, complete_notified_at: 1 } })
  if (!doc || whatsappDigits(String(doc.phone ?? '')) !== phone) return { ok: false, error: 'This order was not found. Please refresh.' }
  const ticket = await kitchenTickets(db).findOne({ _id: `${kind}-${doc._id}` }, { projection: { status: 1 } })
  // The same rule as the button (MyOrdersClient.tsx): cancelled, the visit is over, or the food is ready
  if (doc.status !== 'cancelled' && doc.status !== 'completed' && !doc.complete_notified_at && ticket?.status !== 'done') return { ok: false, error: 'Only finished or cancelled orders can be removed.' }
  await col.updateOne({ _id: doc._id }, { $set: { hidden_by_customer_at: new Date() } })
  return { ok: true }
}

// "Use another number": this device forgets the number (the next one is verified again)
export async function forgetMyNumber() {
  await forgetPhone().catch((e) => console.error('forgetPhone failed:', e))
  return { ok: true }
}

// For the notifications (src/components/MyOrdersBell.tsx): each order's status only, for the
// number proved on this device. Light enough to ask every half minute.
export type OrderStatusRow = { key: string; kind: OrderKind; status: string; kitchen: KitchenStatus | null }

export async function myOrderStatuses(): Promise<{ statuses: OrderStatusRow[] } | null> {
  const phone = await verifiedPhone().catch(() => null)
  if (!phone) return null
  const db = await getDb()
  const pattern = { $regex: numberPattern(phone) }
  const projection = { phone: 1, status: 1, takeaway: 1, fresh_catch: 1, complete_notified_at: 1 }
  const [bookingDocs, deliveryDocs] = await Promise.all([
    db.collection('bookings').find({ phone: pattern, hidden_by_customer_at: { $exists: false } }, { projection }).sort({ created_at: -1, _id: 1 }).limit(LIMIT).toArray(),
    db.collection('deliveries').find({ phone: pattern, hidden_by_customer_at: { $exists: false } }, { projection }).sort({ created_at: -1, _id: 1 }).limit(LIMIT).toArray(),
  ])
  const own = (docs: WithId<Document>[]) => docs.filter((d) => whatsappDigits(String(d.phone ?? '')) === phone)
  const bookings = own(bookingDocs)
  const deliveries = own(deliveryDocs)
  const tickets = await kitchenTickets(db)
    .find({ _id: { $in: [...bookings.map((b) => `booking-${b._id}`), ...deliveries.map((d) => `delivery-${d._id}`)] } }, { projection: { status: 1 } })
    .toArray()
  const kitchenOf = new Map(tickets.map((t) => [t._id, t.status]))
  return {
    statuses: [
      ...bookings.map((b) => ({ key: `booking:${b._id}`, kind: 'booking' as const, status: String(b.status), kitchen: kitchenOf.get(`booking-${b._id}`) ?? null })),
      ...deliveries.map((d) => ({ key: `delivery:${d._id}`, kind: isTakeaway(d) ? ('takeaway' as const) : ('delivery' as const), status: String(customerDeliveryStatus(d)), kitchen: kitchenOf.get(`delivery-${d._id}`) ?? null })),
    ],
  }
}
