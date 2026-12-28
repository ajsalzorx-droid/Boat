// Online booking forms (/book): table reservations and fish-preparation requests (the customer
// brings fish from the market, the chefs cook it). Shared by the form in the browser (mistakes
// show right away) and createBooking on the server (the check that counts).

import { countryNumberProblem } from '@/lib/phone-countries'
import { SIGN_OFF } from '@/lib/message-sign-off'
import { formatPrice } from '@/lib/offers'
import { dishWithChoices, type DishChoices } from '@/lib/dish-options'
import { weighedLine } from '@/lib/deliveries'

export type BookingType = 'table' | 'fish'
// completed: the guests have been and gone (the thank-you went, or the desk marked it).
// It is the booking's last step: it frees the table for the next booking (tablesTaken counts only
// 'new' and 'confirmed').
export type BookingStatus = 'new' | 'confirmed' | 'completed' | 'cancelled'

export type BookingInput = {
  type: BookingType
  name: string
  phone: string
  email: string
  date: string // "2026-11-01" (Dubai)
  time: string // "19:30" (Dubai)
  guests: number
  // Table reservations: which table (TABLES id), or ANY_TABLE for the staff to choose
  table: string
  // Fish preparation only
  fish_type: string
  fish_weight: string // kg, "" = not sure
  style: string
  notes: string
  // Dishes pre-ordered from the menu (optional); names and prices are looked up on the server
  items: PreorderLine[]
}

export type PreorderLine = { id: string; quantity: number } & DishChoices // choices: from the cart's dish details

// A pre-ordered dish as saved with the booking (price = one portion, offer applied)
export type PreorderItem = { name: string; quantity: number; price: number; image?: string | null } & DishChoices // image: added for the admin cards, never saved

export const MAX_PREORDER_LINES = 30
export const MAX_PREORDER_QTY = 20

export const MAX_GUESTS = 30
export const BOOK_DAYS_AHEAD = 60
export const SLOT_MINUTES = 30
// Last booking this long before closing (0 = up to closing time: 11 AM to 1 AM); same-day bookings
// at least MIN_NOTICE_MIN ahead
export const LAST_SLOT_BEFORE_CLOSE_MIN = 0
export const MIN_NOTICE_MIN = 30
// Fish preparation bookings ("Fish Preparation" tab on /book): false = hidden, and the server
// refuses them. Set back to true to offer it again.
export const FISH_PREP_ENABLED = false

// The restaurant's tables, kept in the database ("restaurant_tables", Admin -> Tables; read with
// src/lib/tables-data.ts). It starts with DEFAULT_TABLES: Inside 1-10 and Outside 1-36.
// id is what is saved ("in-3", "out-12"); the customer and staff see "Inside 3", "Outside 12".
// seats: the most guests a table takes (not set = any group size). status: set by the admin; only
// an available table can be booked (one booked at the chosen time is left out too).
export type TableArea = 'inside' | 'outside'
export type TableStatus = 'available' | 'reserved' | 'occupied' | 'unavailable'
// reserved_by: the booking that reserved it on its own (a customer booked it while it was available);
// reserved_for: that booking's name and time, for the admin's table cards
export type Table = {
  id: string
  area: TableArea
  number: number
  seats?: number | null
  status: TableStatus
  reserved_by?: string | null
  reserved_for?: { name: string; date: string; time: string } | null
}
export const TABLE_STATUSES: { value: TableStatus; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'reserved', label: 'Reserved' },
  { value: 'occupied', label: 'Occupied' },
  { value: 'unavailable', label: 'Not available' },
]
export const tableStatusLabel = (s: TableStatus) => TABLE_STATUSES.find((x) => x.value === s)?.label ?? s
export const TABLE_AREAS: { area: TableArea; label: string; count: number }[] = [
  { area: 'inside', label: 'Inside', count: 10 },
  { area: 'outside', label: 'Outside', count: 36 },
]
export const tableId = (area: TableArea, number: number) => `${area === 'inside' ? 'in' : 'out'}-${number}`
export const MAX_TABLE_NUMBER = 999
export const MAX_TABLE_SEATS = 50
// The tables the restaurant started with (copied into the database the first time it is read)
export const DEFAULT_TABLES: Table[] = TABLE_AREAS.flatMap(({ area, count }) =>
  Array.from({ length: count }, (_, i) => ({ id: tableId(area, i + 1), area, number: i + 1, status: 'available' as const }))
)
// "Any table": no longer offered on the form; kept so older bookings that chose it still read right
export const ANY_TABLE = 'any'
// The booking statuses that still hold a table. A completed or cancelled booking holds nothing,
// so its table is free for the next booking at that time (see tablesTaken in src/app/book/actions.ts).
// Add a new status here only if a booking in it should keep its table.
export const TABLE_HOLDING_STATUSES: BookingStatus[] = ['new', 'confirmed']
// A booked table is kept this long either side of the booking time: another booking can not take
// the same table within this many minutes. One hour, so a table booked for 4 PM is free to book
// again at 5 PM the same day, while 4:30 PM is still too close to it. Guests who stay longer keep it:
// see holdsTableAt.
export const TABLE_HOLD_MIN = 60
// A booking can take several tables: they are saved together, comma separated ("in-3,in-4")
export const MAX_TABLES_PER_BOOKING = 6
export const tableIds = (value: string | null | undefined) =>
  [...new Set(String(value ?? '').split(',').map((x) => x.trim()).filter(Boolean))]
export const joinTables = (ids: string[]) => ids.join(',')

// "in-3" -> "Inside 3" (read from the id, so it works anywhere, even for a deleted table); several
// tables: "Inside 3 + Inside 4". Older bookings saved "T5" -> "Table T5"
export const tableLabel = (id: string | null | undefined): string => {
  if (!id || id === ANY_TABLE) return 'Any table'
  const ids = tableIds(id)
  if (ids.length > 1) return ids.map((x) => tableLabel(x)).join(' + ')
  const m = /^(in|out)-(\d+)$/.exec(ids[0] ?? id)
  return m ? `${m[1] === 'in' ? 'Inside' : 'Outside'} ${m[2]}` : `Table ${id}`
}
// The restaurant's own name for a table that came with an order: its id from the QR code ("in-3") or its
// label from the menu's list ("Inside 3") -> "in-3", so the order is filed under that table's booking.
// A bare number ("3", an older QR code) is the one table with it; with one inside and one outside it
// stays as it came. null = there is no such table
export function realTable(text: string, tables: Pick<Table, 'id' | 'number'>[]): string | null {
  const t = text.trim().toLowerCase()
  const byName = tables.find((x) => x.id.toLowerCase() === t || tableLabel(x.id).toLowerCase() === t)
  if (byName) return byName.id
  const numbered = /^\d+$/.test(t) ? tables.filter((x) => x.number === Number(t)) : []
  return numbered.length === 1 ? numbered[0].id : numbered.length ? text.trim() : null
}
// Seats of the chosen tables together; null = one of them takes any group size
export const seatsOf = (chosen: Table[]) => (chosen.some((t) => !t.seats) ? null : chosen.reduce((n, t) => n + (t.seats ?? 0), 0))
// A table is for a group that fills at least half of it: 10 seats take 5 to 10 guests, 6 seats 3
// to 6, 4 seats 2 to 4 (a table with no seats set takes any group). So 2 guests can't book a
// 10-seat table and leave it half empty.
export const minGuests = (seats: number | null | undefined) => (seats ? Math.ceil(seats / 2) : 1)
// Too big for the group: they would fill less than half of it
export const tooBigFor = (t: Table, guests: number) => guests < minGuests(t.seats)
// Does the table take a group this size on its own? (enough seats, and not too big)
export const fitsGroup = (t: Table, guests: number) => (!t.seats || t.seats >= guests) && !tooBigFor(t, guests)
// Several tables chosen: one the group doesn't need (the others seat them without it), the biggest
// such one first; null = each one is needed
export function extraTable(chosen: Table[], guests: number): Table | null {
  if (chosen.length < 2) return null
  const biggestFirst = [...chosen].sort((a, b) => (b.seats || Infinity) - (a.seats || Infinity))
  for (const t of biggestFirst) {
    const others = seatsOf(chosen.filter((x) => x !== t))
    if (others === null || others >= guests) return t
  }
  return null
}
const guestsText = (n: number) => `${n} ${n === 1 ? 'guest' : 'guests'}`
// What is wrong with the chosen tables for the group (the booking forms and the server say the
// same), or null: too few seats, one table too big, or a table more than they need
export function tableChoiceProblem(chosen: Table[], guests: number): string | null {
  if (!chosen.length) return null
  const ids = chosen.map((t) => t.id)
  const seats = seatsOf(chosen)
  if (seats !== null && seats < guests)
    return `${tableLabel(joinTables(ids))} ${ids.length > 1 ? 'seat' : 'seats'} up to ${seats}. For ${guestsText(guests)}, please add a table or choose a bigger one.`
  const big = chosen.length === 1 && tooBigFor(chosen[0], guests) ? chosen[0] : null
  if (big) return `${tableLabel(big.id)} is for ${minGuests(big.seats)} to ${big.seats} guests. For ${guestsText(guests)}, please choose a smaller table.`
  const extra = extraTable(chosen, guests)
  if (extra) return `For ${guestsText(guests)}, ${tableLabel(extra.id)} is not needed. Please take it off.`
  return null
}
// Tables that can be booked for the group: available, big enough, and not taken at that time
export const tablesFor = (tables: Table[], guests: number, taken: string[] = []) =>
  tables.filter((t) => t.status === 'available' && fitsGroup(t, guests) && !taken.includes(t.id))
// The tables as they stand on a chosen date. Reserved and occupied, set by hand in Admin -> Tables, are
// about today, so on a later date those tables can be booked; "Not available" takes a table out of use
// on every date.
export const tablesOn = (tables: Table[], date: string, now = Date.now()): Table[] =>
  date > dubaiNow(now).date ? tables.map((t) => (t.status === 'reserved' || t.status === 'occupied' ? { ...t, status: 'available' as const } : t)) : tables
// Two booking times on the same date too close for one table
export const clashes = (a: string, b: string) => Math.abs(toMinutes(a) - toMinutes(b)) < TABLE_HOLD_MIN

// Offered when the customer isn't sure how the fish should be cooked
export const CHEF_CHOICE = "Chef's choice"

const DUBAI_OFFSET_MS = 4 * 60 * 60 * 1000

// Today's date and the minutes since midnight, in Dubai
export function dubaiNow(now = Date.now()) {
  const d = new Date(now + DUBAI_OFFSET_MS)
  return { date: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() }
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
// Minutes -> "HH:MM". Past midnight it keeps counting ("24:30" = 12:30 AM that night), so a late
// booking stays on the evening's date and sorts after 11:30 PM
const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const AFTER_MIDNIGHT = 24 * 60
export const isAfterMidnight = (hhmm: string) => toMinutes(hhmm) >= AFTER_MIDNIGHT

// Booking times from opening to closing, every 30 minutes: with 11:00 to 01:00, 11:00 AM ... 1:00 AM.
// A close after midnight is that night: its times are "24:00", "24:30", "25:00" on the same date.
// On today's date only times at least MIN_NOTICE_MIN from now.
export function timeSlots(opens: string, closes: string, date: string, now = Date.now()) {
  const start = toMinutes(opens)
  let end = toMinutes(closes)
  if (end <= start) end += 24 * 60
  const today = dubaiNow(now)
  const earliest = date === today.date ? today.minutes + MIN_NOTICE_MIN : -1
  const slots: string[] = []
  const last = end - LAST_SLOT_BEFORE_CLOSE_MIN
  for (let m = start; m <= last; m += SLOT_MINUTES) {
    if (m >= earliest) slots.push(toHHMM(m))
  }
  return slots
}

// Every booking time of a day, the ones already past too: staff look back as well as ahead
export const daySlots = (opens: string, closes: string, date: string) => timeSlots(opens, closes, date, 0)

// The booking date and time it is right now, for the staff's view of the tables: the half hour we are
// in (4:40 PM -> "16:30"), or the first time of the day before opening. After midnight, while the
// restaurant is still open, it is still last evening's date ("24:30"), as bookings are saved
export function currentSlot(opens: string, closes: string, now = Date.now()) {
  const { date, minutes } = dubaiNow(now)
  const at = (day: string, m: number) => {
    const slots = daySlots(opens, closes, day)
    return { date: day, time: slots.filter((s) => toMinutes(s) <= m).at(-1) ?? slots[0] ?? '', last: toMinutes(slots.at(-1) ?? '00:00') }
  }
  const lastNight = at(addDays(date, -1), minutes + AFTER_MIDNIGHT)
  const { date: day, time } = minutes + AFTER_MIDNIGHT <= lastNight.last ? lastNight : at(date, minutes)
  return { date: day, time }
}

// Is the restaurant open right now? Closing after midnight counts as that night (11:00 to 01:00: open at
// 12:30 AM). Opening and closing at the same time = open day and night
export function isOpenNow(opens: string, closes: string, now = Date.now()) {
  const start = toMinutes(opens)
  let end = toMinutes(closes)
  if (end <= start) end += AFTER_MIDNIGHT
  const { minutes } = dubaiNow(now)
  return (minutes >= start && minutes < end) || minutes + AFTER_MIDNIGHT < end
}

// The clock right now on that day, to the minute ("13:29"; after midnight "24:40"), never before slot
// (the first time of the day, while still closed). At 1:29 PM a table booked for 2 PM is due in 31
// minutes, which the half hour "13:00" would miss
export function clockOn(slot: { date: string; time: string }, now = Date.now()) {
  const { date, minutes } = dubaiNow(now)
  const m = Math.max(minutes + (date > slot.date ? AFTER_MIDNIGHT : 0), toMinutes(slot.time || '00:00'))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

// "19:30" -> "7:30 PM", "24:30" -> "12:30 AM"
export function formatTime(hhmm: string) {
  const m = toMinutes(hhmm)
  const h = Math.floor(m / 60) % 24
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

// For the time list: after midnight says so, so 12:30 AM isn't read as the morning
export const slotLabel = (hhmm: string) =>
  !isAfterMidnight(hhmm) ? formatTime(hhmm) : toMinutes(hhmm) === AFTER_MIDNIGHT ? `${formatTime(hhmm)} (midnight)` : `${formatTime(hhmm)} (after midnight)`

// The calendar day of the visit: a time after midnight is the next day ("2026-11-21" + "24:30" -> 22 Nov)
export const visitDate = (date: string, hhmm: string) => (isAfterMidnight(hhmm) ? addDays(date, 1) : date)

// The exact moment of the visit. Counted from midnight in Dubai, so "24:30" is 12:30 AM the next day
// (a time after midnight can't be put in a date text: "T24:30" is not a time)
export const visitAt = (date: string, hhmm: string) => new Date(Date.parse(`${date}T00:00:00+04:00`) + toMinutes(hhmm) * 60_000)

// "2026-11-01" -> "Sun, 1 Nov 2026"
export function formatDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

// A UAE mobile typed locally ("050 123 4567") -> international digits for WhatsApp ("971501234567")
export function whatsappDigits(phone: string) {
  const digits = phone.replace(/\D/g, '')
  if (phone.trim().startsWith('+')) return digits
  if (digits.startsWith('00')) return digits.slice(2)
  if (digits.startsWith('0') && digits.length === 10) return `971${digits.slice(1)}`
  if (digits.startsWith('5') && digits.length === 9) return `971${digits}` // typed without the 0: "50 123 4567"
  return digits
}

// Returns a message for the customer, or null when the booking is fine
// tables: the restaurant's tables (src/lib/tables-data.ts on the server; the page's list in the form)
export function checkBooking(b: BookingInput, hours: { opens: string; closes: string }, tables: Table[], now = Date.now()): string | null {
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  if (b?.type !== 'table' && b?.type !== 'fish') return 'Please choose what you would like to book.'
  if (b.type === 'fish' && !FISH_PREP_ENABLED) return 'Fish preparation bookings are not open right now. Please book a table.'

  const name = s(b.name)
  if (name.length < 2) return 'Please enter your name.'
  if (name.length > 60 || /[<>]/.test(name)) return 'Please enter a shorter name, letters only.'

  const phone = s(b.phone)
  const digits = phone.replace(/\D/g, '')
  if (!phone) return 'Please enter your phone number.'
  if (!/^\+?[\d\s()-]+$/.test(phone) || digits.length < 7 || digits.length > 15)
    return 'Please enter a valid phone number, e.g. 050 123 4567.'
  const wrongCountry = countryNumberProblem(phone) // e.g. an Indian number typed while UAE was chosen
  if (wrongCountry) return wrongCountry

  const email = s(b.email)
  if (email && (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return 'Please enter a valid email address, or leave it empty.'

  const date = s(b.date)
  const today = dubaiNow(now).date
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return 'Please choose a date.'
  if (date < today) return 'Please choose today or a later date.'
  if (date > addDays(today, BOOK_DAYS_AHEAD)) return `Bookings open up to ${BOOK_DAYS_AHEAD} days ahead.`

  const time = s(b.time)
  if (!time) return 'Please choose a time.'
  if (!timeSlots(hours.opens, hours.closes, date, now).includes(time))
    return date === today ? 'That time has passed or is too soon. Please choose a later time.' : 'Please choose one of the times shown.'

  const guests = Number(b.guests)
  if (!Number.isInteger(guests) || guests < 1 || guests > MAX_GUESTS)
    return `Number of guests must be 1 to ${MAX_GUESTS}. For bigger groups please call us.`

  if (b.type === 'table') {
    // One table or several (a big group): each must be available, and together seat the group
    const ids = tableIds(s(b.table))
    if (!ids.length) return 'Please choose a table.'
    if (ids.length > MAX_TABLES_PER_BOOKING) return `Please choose at most ${MAX_TABLES_PER_BOOKING} tables. For a bigger party please call us.`
    const chosen: Table[] = []
    const onDate = tablesOn(tables, date, now)
    for (const id of ids) {
      const t = onDate.find((x) => x.id === id)
      if (!t) return 'Please choose one of the tables shown.'
      if (t.status !== 'available') return `${tableLabel(t.id)} is ${tableStatusLabel(t.status).toLowerCase()} right now. Please choose another table.`
      chosen.push(t)
    }
    // Enough seats, not a big table for a small group, no table more than needed
    const problem = tableChoiceProblem(chosen, guests)
    if (problem) return problem
  }

  if (b.type === 'fish') {
    const fish = s(b.fish_type)
    if (fish.length < 2) return 'Please tell us which fish you are bringing.'
    if (fish.length > 60 || /[<>]/.test(fish)) return 'Please enter a shorter fish name.'
    const weight = s(b.fish_weight)
    if (weight && !(Number(weight) > 0 && Number(weight) <= 50)) return 'Weight must be a number of kg up to 50, or leave it empty.'
    const style = s(b.style)
    if (!style) return 'Please choose how you would like it cooked.'
    if (style.length > 40) return 'Please choose a cooking style from the list.'
  }

  const items = b.items ?? []
  if (!Array.isArray(items) || items.length > MAX_PREORDER_LINES) return `You can pre-order up to ${MAX_PREORDER_LINES} different dishes.`
  for (const line of items) {
    if (typeof line?.id !== 'string' || !line.id) return 'Please choose the dishes again.'
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_PREORDER_QTY)
      return `Each dish can be ordered 1 to ${MAX_PREORDER_QTY} times.`
  }

  if (s(b.notes).length > 500) return 'Notes are too long (max 500 characters).'
  return null
}

// "out-6" -> "Outside Table No. 6", as the WhatsApp messages say it
const tableNo = (id: string) => tableIds(id).map((x) => tableLabel(x).replace(/^(.+) (\d+)$/, '$1 Table No. $2')).join(' + ')

// Sent on WhatsApp right after the customer books, before staff confirm it. Values for the
// approved booking_received template (src/lib/whatsapp-api.ts): customer_name, booking, date, time
// booking = "Outside Table No. 6 for 2 guests" ("a table for 2 guests" when none was chosen)
export function receivedMessage(b: { type: BookingType; name: string; guests: number; table?: string | null; fish_type: string | null; date: string; time: string }) {
  const guests = `${b.guests} ${b.guests === 1 ? 'guest' : 'guests'}`
  const what =
    b.type === 'fish'
      ? `fish preparation (${b.fish_type})`
      : b.table && b.table !== ANY_TABLE
        ? `${tableNo(b.table)} for ${guests}`
        : `a table for ${guests}`
  return [b.name, what, formatDate(visitDate(b.date, b.time)), formatTime(b.time)]
}

// The confirmation sent when staff confirm the booking, with any pre-ordered dishes and prices.
// text = the whole message written out (tap-to-send fallback).
// parts = values for the approved templates (src/lib/whatsapp-api.ts):
//   booking_confirmed:          customer_name, table_no, guests, date, time
//   booking_confirmed_preorder: the same, then dishes, total   (when dishes were pre-ordered)
// table_no = "Outside Table No. 6" ("Any available table" when none was chosen); guests = "2".
// Template values can't hold line breaks, so there the dishes are one line, comma separated.
export function confirmationMessage(b: {
  type: BookingType
  name: string
  guests: number
  table?: string | null
  fish_type: string | null
  date: string
  time: string
  items?: PreorderItem[] | null
  items_total?: number | null
  fresh_catch?: { weighed_at?: string | Date | null; table_charge?: number | null } | null
}, cookingTime?: string | null, note?: string | null) {
  const items = b.items ?? []
  // A fresh catch order: when its fish was weighed, under the fish and their prices (text only)
  const weighed = weighedLine(b.fresh_catch?.weighed_at)
  const table =
    b.type === 'fish' ? `Fish preparation (${b.fish_type})` : b.table && b.table !== ANY_TABLE ? tableNo(b.table) : 'Any available table'
  const base = [b.name, table, String(b.guests), formatDate(visitDate(b.date, b.time)), formatTime(b.time)]
  // The cooking time chosen when confirming (text only; the templates have their own variable)
  const cooking = cookingTime
    ? items.length
      ? `\nCooking time: ${cookingTime} (we start your dishes before you arrive)`
      : `\nCooking time: ${cookingTime}`
    : ''
  // The admin's short note, typed when confirming (the text only: the templates have none)
  const noted = note ? `\n\nNote from Boat: ${note}` : ''
  const say = (extra = '') =>
    `Dear ${base[0]},\n\nThank you for choosing Boat Seafood Restaurant. We are delighted to confirm your booking.\n\nTable: ${base[1]}\nGuests: ${base[2]}\nDate: ${base[3]}\nTime: ${base[4]}${extra}${weighed}${cooking}${noted}\n\nWe look forward to welcoming you. Should you need any help, please contact us on the numbers below.\n\n${SIGN_OFF}`
  if (!items.length) return { parts: base, preorderParts: null, text: say() }

  const lineTotal = (i: PreorderItem) => `AED ${formatPrice(Math.round(i.price * i.quantity * 100) / 100)}`
  const total = `AED ${formatPrice(b.items_total ?? Math.round(items.reduce((s, i) => s + i.price * i.quantity, 0) * 100) / 100)}`
  const dishes = items.map((i) => `${i.quantity} x ${dishWithChoices(i)} (${lineTotal(i)})`).join(', ')
  const count = items.reduce((s, i) => s + i.quantity, 0)
  // The weight taker's table charge: its own line, so the dishes and the total add up
  const tableCharge = b.fresh_catch?.table_charge ? `AED ${formatPrice(b.fresh_catch.table_charge)}` : ''
  return {
    // Basic template only (no pre-order template set up): the dishes are mentioned briefly
    parts: [base[0], `${table} (${count} pre-ordered ${count === 1 ? 'dish' : 'dishes'}, total ${total})`, ...base.slice(2)],
    preorderParts: [...base, tableCharge ? `${dishes}, Table charge (${tableCharge})` : dishes, total],
    text: say(`\n\nYour pre-order:\n${items.map((i) => `• ${i.quantity} x ${dishWithChoices(i)} – ${lineTotal(i)}`).join('\n')}${tableCharge ? `\nTable charge: ${tableCharge}` : ''}\nTotal: ${total}`),
  }
}

// A visit is on from just under an hour before its time (guests come early) until this long after it,
// or until the desk marks the booking completed, whichever is first
export const AT_TABLE_MAX_MIN = 4 * 60
// Guests who sit down this early are taken for the coming booking's own
const EARLY_ARRIVAL_MIN = 15
const visitIsOn = (b: { date: string; time: string }, now: number) => {
  const minutes = (now - visitAt(b.date, b.time).getTime()) / 60_000
  return minutes > -TABLE_HOLD_MIN && minutes < AT_TABLE_MAX_MIN
}

// The guests are at their table: a confirmed booking whose time has come, until the desk clears it
// (marks it completed). Forgotten, it clears itself after AT_TABLE_MAX_MIN
export const guestsAreIn = (b: { date: string; time: string; status: string }, now = Date.now()) =>
  b.status === 'confirmed' && visitIsOn(b, now) && visitAt(b.date, b.time).getTime() <= now

// Does this booking (new or confirmed) keep its table from someone who wants it at this time, the same
// date? Near its own time, always. And while its guests are still in, for the next TABLE_HOLD_MIN from
// now too: a 4 PM table not cleared at 5:20 PM can't be booked for 5:30 or 6 PM, but can for 7 PM
export function holdsTableAt(b: { date: string; time: string; status: string }, time: string, now = Date.now()) {
  if (clashes(b.time, time)) return true
  if (!guestsAreIn(b, now)) return false
  const wanted = visitAt(b.date, time).getTime()
  return wanted > visitAt(b.date, b.time).getTime() && wanted < now + TABLE_HOLD_MIN * 60_000
}

// Whose visit an order at this table belongs to, out of the confirmed table bookings given.
// phone (international digits): the guest ordering; their own booking at the table comes first.
// Otherwise the guests who came last (at 5:30, with bookings at 5 and 6: the 5 PM one); if none has
// started yet, the next one due.
export function bookingSeated<T extends { date: string; time: string; table: string | null; phone?: string | null }>(bookings: T[], table: string, now = Date.now(), phone?: string): T | null {
  const at = (b: T) => visitAt(b.date, b.time).getTime()
  const on = bookings.filter((b) => tableIds(b.table).includes(table) && visitIsOn(b, now)).sort((a, b) => at(a) - at(b))
  const own = phone ? on.filter((b) => whatsappDigits(String(b.phone ?? '')) === phone) : []
  // Someone else's order counts for a booking only from a little before its time: at 4:15 PM the table of
  // a 5 PM booking has other guests, and their food is not on the 5 PM bill
  const from = own.length ? own : on.filter((b) => at(b) - now <= EARLY_ARRIVAL_MIN * 60_000)
  return from.filter((b) => at(b) <= now).at(-1) ?? from[0] ?? null
}

// Can the guests at this booking order food themselves, from their own phone, against their table?
// Yes while the visit is on: the booking is a confirmed table booking for a real table (not "any
// table") — the same window in which an order placed against that table is filed under this booking
// (bookingSeated above, used by bookingAtTable in src/lib/tables-data.ts).
export function canOrderAtTable(
  b: { type: string; status: string; table: string | null; date: string; time: string },
  now = Date.now(),
): string | null {
  if (b.type !== 'table' || b.status !== 'confirmed') return null
  const ids = tableIds(b.table)
  if (!ids.length || b.table === ANY_TABLE) return null
  if (!visitIsOn(b, now)) return null
  return ids[0] // one table to order against; a booking of several is ordered under its first
}

// Can this booking's customer add food to it from My Orders?
//   'now'    = the visit is on: an order at their table (canOrderAtTable above)
//   'before' = the visit is still to come and no food was chosen yet: it becomes the booking's pre-order
//   null     = no (over, cancelled, no table chosen yet, or the pre-order is already made)
export function bookingFood(
  b: { type: string; status: string; table: string | null; date: string; time: string; items?: unknown[] | null },
  now = Date.now(),
): 'now' | 'before' | null {
  if (canOrderAtTable(b, now)) return 'now'
  if (b.type !== 'table' || (b.status !== 'new' && b.status !== 'confirmed')) return null
  if (!tableIds(b.table).length || b.table === ANY_TABLE || b.items?.length) return null
  return visitAt(b.date, b.time).getTime() > now ? 'before' : null
}

// What a table is at one chosen date and time, for Our Tables (/tables).
// A status the restaurant set by hand in Admin -> Tables (reserved, occupied, not available) takes
// the table out of use at every time of the dates it counts for (tablesOn), so it wins. Otherwise the table is booked only if a booking
// holds it at this moment (takenTables), and free at every other time that day.
export type ShownTableStatus = TableStatus | 'booked'
export const shownTableStatus = (status: TableStatus, id: string, takenNow: string[]): ShownTableStatus =>
  status !== 'available' ? status : takenNow.includes(id) ? 'booked' : 'available'
