import 'server-only'
import type { Db } from 'mongodb'
import { getDb } from '@/lib/mongodb'
import { DEFAULT_TABLES, TABLE_AREAS, type Table, type TableArea, type TableStatus } from '@/lib/bookings'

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
