'use server'

import { after } from 'next/server'
import { getDb, newId, type IdDoc } from '@/lib/mongodb'
import { formatTime, isOpenNow, realTable, whatsappDigits } from '@/lib/bookings'
import { getBusinessInfo } from '@/lib/seo-data'
import { countryNumberProblem } from '@/lib/phone-countries'
import { deliveryMessageParams } from '@/lib/deliveries'
import { sendDeliveryReceived } from '@/lib/whatsapp-api'
import { giveBackFreshCode, hasFreshCode, spendFreshCode, verifiedPhone, VERIFY_FIRST } from '@/lib/phone-verify'
import { clientIp, hit, looksLikeBot, type FormGuard } from '@/lib/rate-limit'
import { savedChoices } from '@/lib/dish-options'
// Pricing lives in one place, shared with the desk's own table orders (src/lib/order-pricing.ts)
import { priceLines, type OrderLine, type Priced } from '@/lib/order-pricing'
import { freshCatchLines } from '@/lib/fresh-catch-data'
import { bookingAtTable, getTables } from '@/lib/tables-data'
import { addPreorder, bookingForFood } from '@/lib/preorder'
import type { CatchChoice } from '@/lib/fresh-catch'

// Who ordered: shown on the Admin and Kitchen order cards
export type OrderCustomer = { name: string; phone: string }

// A message for the customer, or null when the name and number are fine
function customerProblem(c: OrderCustomer | null | undefined): string | null {
  const name = String(c?.name ?? '').trim()
  if (name.length < 2) return 'Please enter your name.'
  if (name.length > 60 || /[<>]/.test(name)) return 'Please enter a shorter name, letters only.'
  const phone = String(c?.phone ?? '').trim()
  const digits = phone.replace(/[^0-9]/g, '')
  if (!phone) return 'Please enter your phone number.'
  if (!/^[+]?[0-9\s()-]+$/.test(phone) || digits.length < 7 || digits.length > 15) return 'Please enter a valid phone number, e.g. 050 123 4567.'
  return countryNumberProblem(phone) // e.g. an Indian number typed while UAE was chosen
}
// verify: the number isn't proved on this device yet: the form asks for the WhatsApp code
export type PlaceOrderResult = { ok: true } | { ok: false; error: string; verify?: true }

const GENERIC_ERROR = 'Could not send your order. Please try again or ask a waiter.'

// Limits, counted in the database so they hold on every server: per visitor, and for the whole
// site (so a bot that fakes its IP still can't flood the kitchen screen)
const MAX_ORDERS_PER_IP = 10 // delivery and take away, per minute (one order is sent twice: once to be asked for the WhatsApp code, and homes and offices share an IP)
// Every guest on the restaurant's Wi-Fi shares one IP, so table orders get a higher limit: several
// tables can order in the same minute (each table and phone still has its own limit below)
const MAX_TABLE_ORDERS_PER_IP = 20 // per minute
const MAX_ORDERS_SITE = 120 // per 10 minutes, all visitors together
const SITE_WINDOW_MS = 10 * 60_000
// Table orders need no WhatsApp code (a guest at the table just orders). Past a few, per table or
// per phone number typed, or when the whole site is flooded with unproved orders, the WhatsApp code is asked for (as for delivery) instead: the real guest
// proves their number and goes on ordering; a prank sender, without that phone, can't
const MAX_ORDERS_PER_TABLE = 5 // per 15 minutes
const MAX_ORDERS_PER_PHONE = 5 // per 15 minutes
const TOO_MANY = 'Too many orders. Please wait a minute and try again.'

// Bots, then the per-visitor limit; null = may go on. The whole-site limits come later, where a bot
// without a proved number can't use them up for everyone else
async function orderRefused(guard: FormGuard | undefined, atTable: boolean): Promise<string | null> {
  // Bots: a hidden field was filled, or the order was sent instantly
  if (looksLikeBot(guard)) return GENERIC_ERROR
  const ip = await clientIp()
  if (atTable ? await hit(`order-table-ip:${ip}`, MAX_TABLE_ORDERS_PER_IP, 60_000) : await hit(`order-ip:${ip}`, MAX_ORDERS_PER_IP, 60_000)) return TOO_MANY
  return null
}

// Delivery and take away are cooked right away, so they are taken only while the restaurant is open
// (the hours in the SEO Studio, as for bookings); null = open
async function closedNow(): Promise<string | null> {
  const { opens, closes } = await getBusinessInfo()
  if (isOpenNow(opens, closes)) return null
  return `Sorry, we are closed right now. You can order from ${formatTime(opens)} to ${formatTime(closes)}.`
}

export async function placeOrder(table: string | null, lines: OrderLine[], guard?: FormGuard, customer?: OrderCustomer): Promise<PlaceOrderResult> {
  // Table comes from the QR code (?table=), or is typed in the order form; none = takeaway
  let tableName = table?.trim() || 'Takeaway'
  const refused = await orderRefused(guard, tableName !== 'Takeaway')
  if (refused) return { ok: false, error: refused }

  const problem = customerProblem(customer)
  if (problem) return { ok: false, error: problem }

  if (!/^[A-Za-z0-9 -]{1,10}$/.test(tableName)) {
    return { ok: false, error: 'Invalid table number.' }
  }
  if (tableName === 'Takeaway') {
    const closed = await closedNow()
    if (closed) return { ok: false, error: closed }
  } else {
    const known = realTable(tableName, await getTables())
    if (!known) return { ok: false, error: 'We could not find that table. Please scan the QR code on your table again, or ask a waiter.' }
    tableName = known
  }

  const phoneDigits = whatsappDigits(customer!.phone)
  const proved = (await verifiedPhone().catch(() => null)) === phoneDigits // proved on this device
  if (!proved) {
    const span = 15 * 60_000
    const [tableBusy, phoneBusy, siteBusy] = await Promise.all([
      tableName === 'Takeaway' ? false : hit(`order-table:${tableName.toLowerCase()}`, MAX_ORDERS_PER_TABLE, span),
      hit(`order-phone:${phoneDigits}`, MAX_ORDERS_PER_PHONE, span),
      hit('order-site', MAX_ORDERS_SITE, SITE_WINDOW_MS),
    ])
    if (tableBusy || phoneBusy || siteBusy) return { ok: false, error: VERIFY_FIRST, verify: true }
  }

  return saveOrder(lines, { table: tableName, name: customer!.name.trim(), phone: customer!.phone.trim() })
}

// Food for a customer's own table booking (My Orders, a booking without food): on their visit it is an
// order at that table, filed under the booking; before it, the food becomes the booking's pre-order.
// Only for the number proved on this device, so the name, number and table come from the booking.
export async function placeBookingOrder(bookingId: string, table: string, lines: OrderLine[], guard?: FormGuard): Promise<PlaceOrderResult> {
  const refused = await orderRefused(guard, true)
  if (refused) return { ok: false, error: refused }
  try {
    const db = await getDb()
    const found = await bookingForFood(db, String(bookingId), await verifiedPhone(), String(table))
    if (!found) return { ok: false, error: 'Food can not be added to this booking now. Please open My Orders again, or call us.' }
    const { booking: b, when } = found
    if (when === 'now') return saveOrder(lines, { table: found.table, name: b.name, phone: b.phone, booking_id: b.id })

    const priced = await priceLines(db, lines)
    if (!priced.ok) return priced
    // Confirmed already: it is on the dashboard now, for the desk to move to the kitchen like any order
    // from the menu
    if (!(await addPreorder(db, b, priced.items, priced.total, true))) return { ok: false, error: 'Your booking has just changed. Please open My Orders and look again.' }
  } catch (e) {
    console.error('placeBookingOrder failed:', e)
    return { ok: false, error: GENERIC_ERROR }
  }
  return { ok: true }
}

// Delivery: where to bring the food. location = the address as typed; map = a pin from the
// customer's phone ("Use my location"), optional
// takeaway: the cart's or fresh catch's Take Away (collected at the restaurant): no location; shown in Admin -> Take Away
export type DeliveryDetails = OrderCustomer & { location: string; map?: { lat: number; lng: number } | null; takeaway?: boolean }
// What a take away's location says (the admin's card and the "we have your order" WhatsApp)
const TAKEAWAY_LOCATION = 'Take away: collect at Boat Seafood'
const DELIVERY_LOCATION_MAX = 200 // the form's maxLength matches (DishDetail.tsx)

// catchChoice: a fresh catch takeaway (/fresh-catch): the fish is the order (menu dishes may be
// none), and it is tagged "Fresh Catch" in Admin -> Delivery (fresh_catch)
export async function placeDeliveryOrder(lines: OrderLine[], guard: FormGuard | undefined, details: DeliveryDetails, catchChoice?: CatchChoice): Promise<PlaceOrderResult> {
  const refused = await orderRefused(guard, false)
  if (refused) return { ok: false, error: refused }

  const problem = customerProblem(details)
  if (problem) return { ok: false, error: problem }
  const closed = await closedNow()
  if (closed) return { ok: false, error: closed }
  const takeaway = details?.takeaway === true || !!catchChoice // a fresh catch order here is always collected
  const location = takeaway ? TAKEAWAY_LOCATION : String(details?.location ?? '').trim().replace(/\s+/g, ' ')
  if (location.length < 5) return { ok: false, error: 'Please enter the delivery location (area, building, flat).' }
  if (location.length > DELIVERY_LOCATION_MAX || /[<>]/.test(location)) return { ok: false, error: 'Please enter a shorter location.' }
  let map: string | null = null
  if (details.map && !takeaway) {
    const lat = Number(details.map.lat)
    const lng = Number(details.map.lng)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { ok: false, error: 'Could not read your location. Please type the address.' }
    map = `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`
  }

  const name = details.name.trim()
  const phone = details.phone.trim()
  // Only with a new WhatsApp code for this number, one code per order (src/lib/phone-verify.ts):
  // our WhatsApp messages about the order can only ever reach the person who ordered
  const phoneDigits = whatsappDigits(phone)
  if (!(await hasFreshCode(phoneDigits).catch(() => false))) return { ok: false, error: VERIFY_FIRST, verify: true }
  if (await hit('delivery-site', MAX_ORDERS_SITE, SITE_WINDOW_MS)) return { ok: false, error: TOO_MANY }
  let codeUsed = false // the code was used up, but the order is not saved yet
  try {
    const db = await getDb()
    const fc = catchChoice ? await freshCatchLines(db, catchChoice) : null
    if (fc && !fc.ok) return fc
    const priced: Priced = fc && !lines?.length ? { ok: true, items: [], total: 0 } : await priceLines(db, lines)
    if (!priced.ok) return priced
    if (fc?.ok) {
      priced.items = [...fc.lines, ...priced.items]
      priced.total = Math.round((priced.total + fc.lines.reduce((sum, l) => sum + l.price, 0)) * 100) / 100
    }

    // Every check passed: the code is used up now, so a refused cart doesn't cost a new one
    if (!(await spendFreshCode(phoneDigits))) return { ok: false, error: VERIFY_FIRST, verify: true }
    codeUsed = true
    // Saved for Admin -> Delivery; the kitchen gets it when the admin confirms (with a cooking time)
    const id = newId()
    await db.collection<IdDoc>('deliveries').insertOne({
      _id: id,
      name,
      phone,
      location,
      location_map: map,
      items: priced.items,
      items_total: priced.total,
      ...(fc?.ok && { fresh_catch: fc.info }),
      ...(takeaway && { takeaway: true }),
      status: 'new',
      created_at: new Date(),
    })
    codeUsed = false

    // "We have your order" on WhatsApp from Boat's number, after the customer already sees the
    // thank-you screen (a slow or failed send never holds up or fails the order)
    const params = deliveryMessageParams({ name, items: priced.items, items_total: priced.total, location, fresh_catch: fc?.ok ? fc.info : null })
    after(async () => {
      const sent = await sendDeliveryReceived(whatsappDigits(phone), params, takeaway)
      if (!sent) return
      if (!sent.ok) console.error('Delivery received message not sent:', sent.error)
      await db
        .collection<IdDoc>('deliveries')
        .updateOne({ _id: id }, { $set: sent.ok ? { received_sent_at: new Date() } : { received_error: sent.error } })
        .catch((e) => console.error('Saving the received-message result failed:', e))
    })
  } catch (e) {
    console.error('placeDeliveryOrder failed:', e)
    // Not saved after the code was used up: it still works for the next try
    if (codeUsed) await giveBackFreshCode().catch(() => {})
    return { ok: false, error: GENERIC_ERROR }
  }
  return { ok: true }
}

// A table / takeaway order from the menu's order form: straight to the kitchen screen
async function saveOrder(lines: OrderLine[], fields: Record<string, unknown>): Promise<PlaceOrderResult> {
  try {
    const db = await getDb()
    const priced = await priceLines(db, lines)
    if (!priced.ok) return priced
    // Ordered from a table a booking is sitting at: the order is filed under that booking too, so
    // the visit and what the guests spent belong together (the desk's own table order does the same)
    const tableNow = String(fields.table ?? '')
    const booking = !fields.booking_id && tableNow && tableNow !== 'Takeaway' ? await bookingAtTable(db, tableNow, whatsappDigits(String(fields.phone ?? ''))) : null
    await db.collection<IdDoc>('orders').insertOne({
      _id: newId(),
      ...fields,
      ...(booking && { booking_id: booking.id }),
      items: priced.items.map((i) => ({ name: i.name, quantity: i.quantity, ...savedChoices(i) })),
      total: priced.total,
      status: 'pending',
      timestamp: new Date(),
    })
  } catch (e) {
    console.error('placeOrder failed:', e)
    return { ok: false, error: GENERIC_ERROR }
  }

  return { ok: true }
}
