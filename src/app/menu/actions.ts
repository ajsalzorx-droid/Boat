'use server'

import type { Db } from 'mongodb'
import { after } from 'next/server'
import { getDb, newId, toPlain, type IdDoc } from '@/lib/mongodb'
import { whatsappDigits } from '@/lib/bookings'
import { countryNumberProblem } from '@/lib/phone-countries'
import { deliveryMessageParams, type DeliveryItem } from '@/lib/deliveries'
import { sendDeliveryReceived } from '@/lib/whatsapp-api'
import { giveBackFreshCode, hasFreshCode, spendFreshCode, verifiedPhone, VERIFY_FIRST } from '@/lib/phone-verify'
import { bestOffer, offerStatus, unitPrice, type Offer } from '@/lib/offers'
import { clientIp, hit, looksLikeBot, type FormGuard } from '@/lib/rate-limit'
import { choiceKey, cleanChoices, savedChoices, type DishChoices } from '@/lib/dish-options'
import { freshCatchLines } from '@/lib/fresh-catch-data'
import type { CatchChoice } from '@/lib/fresh-catch'

// choices (spice level, ingredients left out) are checked against the dish (src/lib/dish-options.ts)
export type OrderLine = { id: string; quantity: number } & DishChoices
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
const MAX_ORDERS_PER_IP = 3 // per minute
const MAX_ORDERS_SITE = 120 // per 10 minutes, all visitors together
// Table orders need no WhatsApp code (a guest at the table just orders). Past a few, per table or
// per phone number typed, the WhatsApp code is asked for (as for delivery) instead: the real guest
// proves their number and goes on ordering; a prank sender, without that phone, can't
const MAX_ORDERS_PER_TABLE = 5 // per 15 minutes
const MAX_ORDERS_PER_PHONE = 5 // per 15 minutes
const TOO_MANY = 'Too many orders. Please wait a minute and try again.'

// Bots, then the per-visitor and whole-site limits; null = may go on
async function orderRefused(guard?: FormGuard): Promise<string | null> {
  // Bots: a hidden field was filled, or the order was sent instantly
  if (looksLikeBot(guard)) return GENERIC_ERROR
  if (await hit(`order-ip:${await clientIp()}`, MAX_ORDERS_PER_IP, 60_000)) return TOO_MANY
  if (await hit('order-site', MAX_ORDERS_SITE, 10 * 60_000)) return TOO_MANY
  return null
}

export async function placeOrder(table: string | null, lines: OrderLine[], guard?: FormGuard, customer?: OrderCustomer): Promise<PlaceOrderResult> {
  const refused = await orderRefused(guard)
  if (refused) return { ok: false, error: refused }

  const problem = customerProblem(customer)
  if (problem) return { ok: false, error: problem }

  // Table comes from the QR code (?table=), or is typed in the order form; none = takeaway
  const tableName = table?.trim() || 'Takeaway'
  if (!/^[A-Za-z0-9 -]{1,10}$/.test(tableName)) {
    return { ok: false, error: 'Invalid table number.' }
  }

  const phoneDigits = whatsappDigits(customer!.phone)
  const proved = (await verifiedPhone().catch(() => null)) === phoneDigits // proved on this device
  if (!proved) {
    const span = 15 * 60_000
    const [tableBusy, phoneBusy] = await Promise.all([
      tableName === 'Takeaway' ? false : hit(`order-table:${tableName.toLowerCase()}`, MAX_ORDERS_PER_TABLE, span),
      hit(`order-phone:${phoneDigits}`, MAX_ORDERS_PER_PHONE, span),
    ])
    if (tableBusy || phoneBusy) return { ok: false, error: VERIFY_FIRST, verify: true }
  }

  return saveOrder(lines, { table: tableName, name: customer!.name.trim(), phone: customer!.phone.trim() })
}

// Delivery: where to bring the food. location = the address as typed; map = a pin from the
// customer's phone ("Use my location"), optional
// takeaway: the cart's Take Away (collected at the restaurant): no location; shown in Admin -> Take Away
export type DeliveryDetails = OrderCustomer & { location: string; map?: { lat: number; lng: number } | null; takeaway?: boolean }
// What a take away's location says (the admin's card and the "we have your order" WhatsApp)
const TAKEAWAY_LOCATION = 'Take away: collect at Boat Seafood'
const DELIVERY_LOCATION_MAX = 200 // the form's maxLength matches (DishDetail.tsx)

// catchChoice: a fresh catch takeaway (/fresh-catch): the fish is the order (menu dishes may be
// none), and it is tagged "Fresh Catch" in Admin -> Delivery (fresh_catch)
export async function placeDeliveryOrder(lines: OrderLine[], guard: FormGuard | undefined, details: DeliveryDetails, catchChoice?: CatchChoice): Promise<PlaceOrderResult> {
  const refused = await orderRefused(guard)
  if (refused) return { ok: false, error: refused }

  const problem = customerProblem(details)
  if (problem) return { ok: false, error: problem }
  const takeaway = details?.takeaway === true && !catchChoice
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
      const sent = await sendDeliveryReceived(whatsappDigits(phone), params)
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

type Priced = { ok: true; items: DeliveryItem[]; total: number } | { ok: false; error: string }

type DishDoc = { _id: string; name: string; price: number; category: string; ingredients?: string[]; spice_choice?: boolean }

// One item per dish and choices, in the order the lines came. quantity is summed (max 50).
function mergeLines(lines: OrderLine[], menu: DishDoc[], priceOf: (m: DishDoc) => number): DeliveryItem[] {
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
async function priceLines(db: Db, lines: OrderLine[]): Promise<Priced> {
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

// A table / takeaway order from the menu's order form: straight to the kitchen screen
async function saveOrder(lines: OrderLine[], fields: Record<string, unknown>): Promise<PlaceOrderResult> {
  try {
    const db = await getDb()
    const priced = await priceLines(db, lines)
    if (!priced.ok) return priced
    await db.collection<IdDoc>('orders').insertOne({
      _id: newId(),
      ...fields,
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
