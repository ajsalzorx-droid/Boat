'use server'

import { after } from 'next/server'
import { getDb, newId, toPlain, type IdDoc } from '@/lib/mongodb'
import { sendBookingReceived } from '@/lib/whatsapp-api'
import { giveBackFreshCode, hasFreshCode, spendFreshCode, VERIFY_FIRST } from '@/lib/phone-verify'
import { bestOffer, offerStatus, unitPrice, type Offer } from '@/lib/offers'
import { getBusinessInfo } from '@/lib/seo-data'
import { getTables, tablesTaken } from '@/lib/tables-data'
import { withTablesLocked } from '@/lib/table-locks'
import { clientIp, hit, looksLikeBot, type FormGuard } from '@/lib/rate-limit'
import { choiceKey, cleanChoices } from '@/lib/dish-options'
import { freshCatchLines } from '@/lib/fresh-catch-data'
import type { CatchChoice, FreshCatchInfo } from '@/lib/fresh-catch'
import { ANY_TABLE, checkBooking, joinTables, tableIds, MAX_PREORDER_QTY, receivedMessage, tableLabel, whatsappDigits, type BookingInput, type PreorderItem } from '@/lib/bookings'

// verify: the number isn't proved on this device yet: the form asks for the WhatsApp code
export type CreateBookingResult = { ok: true } | { ok: false; error: string; verify?: true }

const GENERIC_ERROR = 'Could not send your booking. Please try again or call us.'

// Limits, counted in the database so they hold on every server: per visitor, and for the whole
// site (so a bot that fakes its IP still can't flood Admin -> Bookings). The whole-site one counts only
// bookings with a proved WhatsApp number: a bot without one can't use it up for everyone else
const WINDOW_MS = 10 * 60_000
// Every guest on the restaurant's Wi-Fi shares one IP, and a booking is sent twice (once to be asked for
// the WhatsApp code). Each booking needs its own code, so this only stops a flood
const MAX_BOOKINGS_PER_IP = 20
const MAX_BOOKINGS_SITE = 40
const TOO_MANY = 'Too many bookings right now. Please wait a few minutes or call us.'

// The tables already booked near this time on this date (src/lib/tables-data.ts): the booking forms
// leave them out, and createBooking refuses them
// null = could not be read just now: the page says so and asks again, never "all free"
export async function takenTables(date: string, time: string): Promise<string[] | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !/^\d{2}:\d{2}$/.test(String(time))) return []
  try {
    return await tablesTaken(await getDb(), date, time)
  } catch (e) {
    console.error('takenTables failed:', e)
    return null
  }
}

// Saves a table reservation or fish-preparation request; staff see it in Admin -> Bookings.
// catchChoice: a fresh catch order with a table (/fresh-catch): the fish go first in the
// pre-order, and the booking is tagged "Fresh Catch" in the admin (fresh_catch)
export async function createBooking(input: BookingInput, guard?: FormGuard, catchChoice?: CatchChoice): Promise<CreateBookingResult> {
  // Bots: a hidden field was filled, or the form was sent instantly
  if (looksLikeBot(guard)) return { ok: false, error: GENERIC_ERROR }
  if (await hit(`booking-ip:${await clientIp()}`, MAX_BOOKINGS_PER_IP, WINDOW_MS)) return { ok: false, error: TOO_MANY }

  // Opening hours come from the SEO Studio (business info), the same ones the form shows
  // The tables (and their status) from Admin -> Tables
  const [business, tables] = await Promise.all([getBusinessInfo(), getTables()])
  const problem = checkBooking(input, { opens: business.opens, closes: business.closes }, tables)
  if (problem) return { ok: false, error: problem }
  // checkBooking reads them without the spaces around them: saved and compared the same way, or a date
  // sent as " 2026-12-24" would not count as the same day
  input = { ...input, date: input.date.trim(), time: input.time.trim() }
  // Only with a new WhatsApp code for this number, one code per booking (src/lib/phone-verify.ts):
  // the WhatsApp messages about the booking can only ever reach the person who booked
  const phoneDigits = whatsappDigits(input.phone.trim())
  if (!(await hasFreshCode(phoneDigits).catch(() => false))) return { ok: false, error: VERIFY_FIRST, verify: true }
  if (await hit('booking-site', MAX_BOOKINGS_SITE, WINDOW_MS)) return { ok: false, error: TOO_MANY }

  const fish = input.type === 'fish'
  const table = fish ? null : joinTables(tableIds(input.table))
  let codeUsed = false // the code was used up, but the booking is not saved yet
  try {
    const db = await getDb()
    const wanted = table && table !== ANY_TABLE ? tableIds(table) : []
    // A message when a chosen table is already booked near this time, or null
    const tableGone = async () => {
      if (!wanted.length) return null
      const taken = await tablesTaken(db, input.date, input.time)
      const gone = wanted.filter((id) => taken.includes(id))
      return gone.length ? `${tableLabel(joinTables(gone))} ${gone.length > 1 ? 'have' : 'has'} just been booked for that time. Please choose another table.` : null
    }
    const goneNow = await tableGone()
    if (goneNow) return { ok: false, error: goneNow }

    // Pre-ordered dishes: names and prices come from the database (offers running now applied),
    // never from the browser. Same line merged; dishes no longer on the menu are refused.
    // The choices (spice, ingredients left out) are kept only where the dish allows them; the same
    // dish with the same choices is one line.
    const lines = input.items ?? []
    const ids = new Set(lines.map((l) => l.id))
    let items: PreorderItem[] = []
    if (ids.size) {
      const [menu, offerDocs] = await Promise.all([
        db
          .collection<{ _id: string; name: string; price: number; category: string; ingredients?: string[]; spice_choice?: boolean }>('menu_items')
          .find({ is_active: true, _id: { $in: [...ids] } }, { projection: { name: 1, price: 1, category: 1, ingredients: 1, spice_choice: 1 } })
          .toArray(),
        db.collection('offers').find({ is_active: true }).toArray(),
      ])
      if (menu.length !== ids.size) {
        return { ok: false, error: 'Some dishes you chose are no longer on the menu. Please refresh the page and choose again.' }
      }
      const now = Date.now()
      const offers = offerDocs.map((d) => toPlain(d) as unknown as Offer).filter((o) => offerStatus(o, now) === 'live')
      const byId = new Map(menu.map((m) => [m._id, m]))
      const merged = new Map<string, PreorderItem>()
      for (const line of lines) {
        const m = byId.get(line.id)!
        const choices = cleanChoices(line, m)
        const key = `${m._id}#${choiceKey(choices)}`
        const same = merged.get(key)
        if (same) same.quantity = Math.min(same.quantity + line.quantity, MAX_PREORDER_QTY)
        else
          merged.set(key, {
            name: m.name,
            quantity: line.quantity,
            price: unitPrice({ price: m.price, discount: bestOffer(offers, { id: m._id, category: m.category })?.percent }),
            ...choices,
          })
      }
      items = [...merged.values()]
    }
    // The fresh catch, checked against today's catch (name and price from the database)
    let freshCatch: FreshCatchInfo | null = null
    if (catchChoice) {
      if (input.type !== 'table') return { ok: false, error: 'Please choose a table booking.' }
      const fc = await freshCatchLines(db, catchChoice)
      if (!fc.ok) return { ok: false, error: fc.error }
      items = [...fc.lines, ...items]
      freshCatch = fc.info
    }
    const itemsTotal = Math.round(items.reduce((sum, i) => sum + i.price * i.quantity, 0) * 100) / 100

    const id = newId()
    // One booking at a time for these tables on this date (src/lib/table-locks.ts): looked at once
    // more now, so two people booking the same table at the same moment can't both get it
    const refused = await withTablesLocked(db, input.date, wanted, async (): Promise<CreateBookingResult | null> => {
      const goneSince = await tableGone()
      if (goneSince) return { ok: false, error: goneSince }

      // Every check passed: the code is used up now, so a failed check above doesn't cost a new one
      if (!(await spendFreshCode(phoneDigits))) return { ok: false, error: VERIFY_FIRST, verify: true }
      codeUsed = true
      await db.collection<IdDoc>('bookings').insertOne({
        _id: id,
        type: input.type,
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: input.email.trim() || null,
        date: input.date,
        time: input.time,
        guests: Number(input.guests),
        table,
        fish_type: fish ? input.fish_type.trim() : null,
        fish_weight: fish && input.fish_weight.trim() ? Number(input.fish_weight) : null,
        style: fish ? input.style.trim() : null,
        notes: input.notes.trim() || null,
        items: items.length ? items : null,
        items_total: items.length ? itemsTotal : null,
        ...(freshCatch && { fresh_catch: freshCatch }),
        status: 'new',
        created_at: new Date(),
      })
      codeUsed = false
      return null
    })
    if (refused) return refused
    // The booking holds its tables for its own date and time only: nothing lasting is written on
    // the table itself, so the same table is free to book at another time that day (tablesTaken).
    // Only a status the restaurant sets by hand in Admin -> Tables takes a table out of use.

    // "We have your request" on WhatsApp from Boat's number, sent after the customer already sees
    // the thank-you screen (a slow or failed send never holds up or fails the booking)
    const phone = input.phone.trim()
    const parts = receivedMessage({ ...input, name: input.name.trim(), table, fish_type: fish ? input.fish_type.trim() : null })
    after(async () => {
      const sent = await sendBookingReceived(whatsappDigits(phone), parts)
      if (!sent) return
      if (!sent.ok) console.error('Booking received message not sent:', sent.error)
      await db
        .collection<IdDoc>('bookings')
        .updateOne({ _id: id }, { $set: sent.ok ? { received_sent_at: new Date() } : { received_error: sent.error } })
        .catch((e) => console.error('Saving the received-message result failed:', e))
    })
  } catch (e) {
    console.error('createBooking failed:', e)
    // Not saved after the code was used up: it still works for the next try
    if (codeUsed) await giveBackFreshCode().catch(() => {})
    return { ok: false, error: GENERIC_ERROR }
  }
  return { ok: true }
}
