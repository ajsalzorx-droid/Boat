import 'server-only'
import type { Db } from 'mongodb'
import type { IdDoc } from '@/lib/mongodb'
import { ANY_TABLE, bookingFood, formatDate, formatTime, tableIds, tableLabel, visitAt, visitDate, whatsappDigits, type BookingStatus, type PreorderItem } from '@/lib/bookings'
import { savedChoices } from '@/lib/dish-options'

// A table booking's food as a kitchen order, and finding the booking a customer adds food to
// (My Orders -> "Go to the menu" / "Scan table QR").

export type PreorderBooking = {
  id: string
  name: string
  phone: string
  date: string
  time: string
  table?: string | null
  items?: PreorderItem[] | null
  items_total?: number | null
  cooking_minutes?: number | null
}

// The pre-order's cooking time, and when the kitchen starts it: that long before the guests come
// (the visit is a Dubai date and time; a visit after midnight is on the next day, see visitDate)
function preorderTiming(b: PreorderBooking) {
  if (!b.cooking_minutes) return { cooking_minutes: null, cook_at: null }
  const visit = visitAt(b.date, b.time)
  return { cooking_minutes: b.cooking_minutes, cook_at: new Date(visit.getTime() - b.cooking_minutes * 60_000) }
}

// A confirmed booking's pre-order as a kitchen order (source 'booking', with when the guests come).
// Keyed by the booking, so confirming again never adds it twice; a cancelled one comes back, a
// completed one (already cooked) stays done.
// addedLater: the customer added the food after the booking was confirmed (the desk is told, see
// newOrderCounts in src/app/admin/actions.ts)
export async function sendPreorderToKitchen(db: Db, b: PreorderBooking, addedLater = false) {
  const items = b.items ?? []
  const orders = db.collection<IdDoc>('orders')
  const id = `booking-${b.id}`
  const existing = await orders.findOne({ _id: id }, { projection: { status: 1 } })
  if (existing) {
    if (existing.status === 'cancelled') await orders.updateOne({ _id: id }, { $set: { status: 'pending', timestamp: new Date(), ...preorderTiming(b) } })
    return
  }
  await orders.updateOne(
    { _id: id },
    {
      $set: { status: 'pending' },
      $setOnInsert: {
        booking_id: b.id,
        source: 'booking',
        table: b.table && b.table !== ANY_TABLE ? tableLabel(b.table) : 'Booking',
        name: b.name,
        phone: b.phone,
        items: items.map((i) => ({ name: i.name, quantity: i.quantity, ...savedChoices(i) })),
        total: b.items_total ?? Math.round(items.reduce((s, i) => s + i.price * i.quantity, 0) * 100) / 100,
        booking_date: formatDate(visitDate(b.date, b.time)),
        booking_time: formatTime(b.time),
        ...preorderTiming(b),
        ...(addedLater && { added_later: true }),
        timestamp: new Date(),
      },
    },
    { upsert: true }
  )
}

// Food for a booking that has none yet, before the visit: it becomes the booking's pre-order, and for a
// confirmed booking also an order on the dashboard. false = the booking has changed since it was read
// (a second tap, or the desk confirming or cancelling it at this moment): nothing is lost or doubled.
export async function addPreorder(db: Db, b: PreorderBooking & { status: BookingStatus }, items: PreorderItem[], total: number, addedLater = false): Promise<boolean> {
  const bookings = db.collection<IdDoc>('bookings')
  const food = { items, items_total: total }
  const saved = await bookings.updateOne({ _id: b.id, status: b.status, $or: [{ items: null }, { items: { $size: 0 } }] }, { $set: { ...food, updated_at: new Date() } })
  if (!saved.modifiedCount) return false
  // Not confirmed yet: the food goes on when the desk confirms the booking
  if (b.status !== 'confirmed') return true
  try {
    await sendPreorderToKitchen(db, { ...b, ...food }, addedLater)
  } catch (e) {
    await bookings.updateOne({ _id: b.id }, { $set: { items: null, items_total: null } }).catch(() => {}) // so it can be tried again
    throw e
  }
  return true
}

// The customer's own booking they can add food to, with the table it goes to; null = not theirs, or
// not possible (any more). phone: the number proved on this device. wanted: the table whose QR code
// was scanned, for a booking of several tables.
export async function bookingForFood(db: Db, id: string, phone: string | null, wanted?: string | null) {
  if (!phone || !id) return null
  const doc = await db.collection<IdDoc>('bookings').findOne({ _id: String(id) })
  if (!doc || whatsappDigits(String(doc.phone ?? '')) !== phone) return null
  const b = { ...doc, id: doc._id } as unknown as PreorderBooking & { type: string; status: BookingStatus; table: string | null }
  const when = bookingFood({ ...b, table: b.table ?? null })
  if (!when) return null
  const ids = tableIds(b.table)
  return { booking: b, when, table: wanted && ids.includes(wanted) ? wanted : ids[0] }
}
