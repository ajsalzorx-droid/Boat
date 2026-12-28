import 'server-only'
import type { Db } from 'mongodb'
import { getDb } from '@/lib/mongodb'
import { addDays, ANY_TABLE, bookingSeated, canOrderAtTable, DEFAULT_TABLES, dubaiNow, guestsAreIn, holdsTableAt, TABLE_AREAS, TABLE_HOLDING_STATUSES, tableIds, visitAt, type Table, type TableArea, type TableStatus } from '@/lib/bookings'

// The restaurant's tables in the database (Admin -> Tables). The first read copies in the tables the
// restaurant started with (Inside 1-10, Outside 1-36), so the booking form never starts empty.

// reserved_by: the booking that set it to reserved by itself (see reserveTables)
export type TableDoc = { _id: string; area: TableArea; number: number; seats: number | null; status: TableStatus; reserved_by?: string | null; updated_at: Date }

export const tablesCollection = (db: Db) => db.collection<TableDoc>('restaurant_tables')

const areaOrder = (a: TableArea) => TABLE_AREAS.findIndex((x) => x.area === a)

export const toTable = (d: TableDoc): Table => ({ id: d._id, area: d.area, number: d.number, seats: d.seats ?? null, status: d.status ?? 'available', reserved_by: d.reserved_by ?? null })

// A customer booked these tables: the ones still available become reserved, and remember the
// booking, so cancelling or deleting it frees them again (releaseTables). A status the admin set
// by hand is left alone.
export async function reserveTables(db: Db, ids: string[], bookingId: string) {
  if (!ids.length) return
  await tablesCollection(db).updateMany({ _id: { $in: ids }, status: 'available' }, { $set: { status: 'reserved', reserved_by: bookingId, updated_at: new Date() } })
}

// The booking was cancelled or deleted: the tables it reserved are available again (unless the
// admin has changed them since)
export async function releaseTables(db: Db, bookingId: string) {
  await tablesCollection(db).updateMany({ reserved_by: bookingId, status: 'reserved' }, { $set: { status: 'available', updated_at: new Date() }, $unset: { reserved_by: '' } })
}

// Every table, by area (Inside first) and number
export async function getTables(db?: Db): Promise<Table[]> {
  const database = db ?? (await getDb())
  const col = tablesCollection(database)
  let docs = await col.find().toArray()
  if (docs.length === 0 && !(await database.collection('site_settings').findOne({ _id: 'tables_seeded' as never }))) {
    // Once: start from the restaurant's tables (a list emptied by the admin stays empty)
    const now = new Date()
    await col
      .bulkWrite(
        DEFAULT_TABLES.map((t) => ({
          updateOne: { filter: { _id: t.id }, update: { $setOnInsert: { area: t.area, number: t.number, seats: null, status: 'available' as const, updated_at: now } }, upsert: true },
        }))
      )
      .catch((e) => console.error('Seeding tables failed:', e))
    await database
      .collection('site_settings')
      .updateOne({ _id: 'tables_seeded' as never }, { $set: { at: now } }, { upsert: true })
      .catch(() => {})
    docs = await col.find().toArray()
  }
  return docs.map(toTable).sort((a, b) => areaOrder(a.area) - areaOrder(b.area) || a.number - b.number)
}

// The tables for the public pages (Our Tables, the booking form, the menu) and /api/tables:
// public facts only. Which booking reserved a table stays out of the page (staff only).
export async function getPublicTables(db?: Db): Promise<Table[]> {
  return (await getTables(db)).map(({ id, area, number, seats, status }) => ({ id, area, number, seats: seats ?? null, status }))
}

// Tables already booked near this time on this date (new or confirmed bookings, within
// TABLE_HOLD_MIN), or whose guests are still sitting there (holdsTableAt, src/lib/bookings.ts).
// except: a booking that doesn't count (the one being confirmed again)
export async function tablesTaken(db: Db, date: string, time: string, except?: string, now = Date.now()): Promise<string[]> {
  const same = await db
    .collection<{ _id: string; table?: string | null; time: string; status: string }>('bookings')
    .find({ type: 'table', date, status: { $in: TABLE_HOLDING_STATUSES }, table: { $nin: [null, ANY_TABLE] } }, { projection: { table: 1, time: 1, status: 1 } })
    .toArray()
  // A booking with several tables ("in-3,in-4") takes each of them
  return [...new Set(same.filter((b) => b._id !== except && b.table && holdsTableAt({ ...b, date }, time, now)).flatMap((b) => tableIds(b.table)))]
}

// here: the guests are in, so the desk can clear the table when they leave
export type TableHolder = { id: string; name: string; time: string; guests: number; tables: string; here: boolean }

// For staff only (it has names): the same bookings tablesTaken counts, as who holds each table, and
// how many bookings around then chose no table (they need one of the free ones). later: the bookings
// further on that day, by table: free now, but the desk must know a table is expected back; laterCount
// counts all of them, with or without a table
export async function tableHolders(db: Db, date: string, time: string, now = Date.now()): Promise<{ byTable: Record<string, TableHolder[]>; noTable: number; later: Record<string, TableHolder[]>; laterCount: number }> {
  const rows = await db
    .collection<{ _id: string; name?: string; guests?: number; table?: string | null; time: string; status: string }>('bookings')
    .find({ type: 'table', date, status: { $in: TABLE_HOLDING_STATUSES } }, { projection: { name: 1, guests: 1, table: 1, time: 1, status: 1 } })
    .toArray()
  const byTable: Record<string, TableHolder[]> = {}
  const later: Record<string, TableHolder[]> = {}
  let noTable = 0
  let laterCount = 0
  for (const b of rows.sort((x, y) => x.time.localeCompare(y.time))) {
    const holds = holdsTableAt({ ...b, date }, time, now)
    if (!holds && b.time <= time) continue // over by then
    if (!holds) laterCount++
    const list = holds ? byTable : later
    if (!b.table || b.table === ANY_TABLE) noTable += holds ? 1 : 0
    else for (const t of tableIds(b.table)) (list[t] ??= []).push({ id: String(b._id), name: String(b.name ?? ''), time: b.time, guests: Number(b.guests) || 0, tables: b.table, here: guestsAreIn({ ...b, date }, now) })
  }
  return { byTable, noTable, later, laterCount }
}

type SeatedDoc = { _id: string; name?: string; phone?: string; date: string; time: string; table: string | null }

// The confirmed table bookings whose visit can be on now: today's, and last night's (a booking after
// midnight is saved on the evening's date, and a late visit runs past midnight)
async function bookingsNow(db: Db) {
  const today = dubaiNow().date
  const rows = await db
    .collection<SeatedDoc>('bookings')
    .find({ type: 'table', date: { $in: [today, addDays(today, -1)] }, status: 'confirmed' }, { projection: { name: 1, phone: 1, date: 1, time: 1, table: 1 } })
    .toArray()
  return rows.filter((b) => b.time && b.table && b.table !== ANY_TABLE)
}

// The booking sitting at this table right now (bookingSeated, src/lib/bookings.ts). Used when an order
// is placed against a table — by the guest from the table itself, or by the desk — so the order is
// filed under the guest who booked it and the visit and what they spent belong together.
// phone: the guest ordering (international digits), so the order goes to their own booking
export async function bookingAtTable(db: Db, table: string, phone?: string): Promise<{ id: string; name: string } | null> {
  const found = bookingSeated(await bookingsNow(db), table, Date.now(), phone)
  return found ? { id: String(found._id), name: String(found.name ?? '') } : null
}

// The confirmed bookings of each table that are on now or still to come today, soonest first, for the
// desk's Table Order: it picks whose food it is. seated: the guests an order goes to by itself
export type TableBooking = { id: string; name: string; time: string; seated: boolean }
export async function bookingsByTable(db: Db, now = Date.now()): Promise<Record<string, TableBooking[]>> {
  const rows = (await bookingsNow(db)).filter((b) => canOrderAtTable({ ...b, type: 'table', status: 'confirmed' }, now) || visitAt(b.date, b.time).getTime() > now)
  const byTable: Record<string, TableBooking[]> = {}
  for (const t of new Set(rows.flatMap((b) => tableIds(b.table)))) {
    const seated = bookingSeated(rows, t, now)
    byTable[t] = rows
      .filter((b) => tableIds(b.table).includes(t))
      .sort((x, y) => visitAt(x.date, x.time).getTime() - visitAt(y.date, y.time).getTime())
      .map((b) => ({ id: String(b._id), name: String(b.name ?? ''), time: b.time, seated: b === seated }))
  }
  return byTable
}

// Every table with a booking sitting at it right now, as { "in-3": "Sam" }
export async function guestsAtTables(db: Db): Promise<Record<string, string>> {
  const rows = await bookingsNow(db)
  const now = Date.now()
  const guestOf: Record<string, string> = {}
  for (const t of new Set(rows.flatMap((b) => tableIds(b.table)))) {
    const seated = bookingSeated(rows, t, now)
    if (seated) guestOf[t] = String(seated.name ?? '')
  }
  return guestOf
}
