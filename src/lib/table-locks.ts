import 'server-only'
import { randomBytes } from 'node:crypto'
import type { Db } from 'mongodb'

// One booking at a time per table and date. Looking whether a table is free and then saving the
// booking are two steps: two people booking the same table at the same moment could both see it free.
// The second one waits here until the first is saved, then looks again.
//
// A lock is one document in "table_locks" ("2026-12-25:in-3"); MongoDB never lets two have the same
// _id, so it holds across every server. A server that stops halfway leaves its lock for LOCK_MS only.

type LockDoc = { _id: string; owner: string; expires_at: Date }
const LOCK_MS = 15_000
const WAIT_MS = 8_000 // how long to wait for someone else's booking to finish
const RETRY_MS = 100

export async function withTablesLocked<T>(db: Db, date: string, tables: string[], work: () => Promise<T>): Promise<T> {
  const col = db.collection<LockDoc>('table_locks')
  const owner = randomBytes(12).toString('hex')
  const ids = [...new Set(tables)].sort().map((t) => `${date}:${t}`) // always in the same order, so two bookings never wait for each other
  const until = Date.now() + WAIT_MS
  try {
    for (const _id of ids) {
      while (!(await take(_id))) {
        if (Date.now() > until) throw new Error(`Table lock busy: ${_id}`)
        await new Promise((r) => setTimeout(r, RETRY_MS))
      }
    }
    return await work()
  } finally {
    if (ids.length) await col.deleteMany({ _id: { $in: ids }, owner }).catch((e) => console.error('Releasing the table lock failed:', e))
  }

  async function take(_id: string) {
    const now = new Date()
    try {
      // New, or left behind and expired. Held by someone: the insert is refused (same _id)
      await col.updateOne({ _id, expires_at: { $lt: now } }, { $set: { owner, expires_at: new Date(now.getTime() + LOCK_MS) } }, { upsert: true })
      return true
    } catch (e) {
      if ((e as { code?: number }).code === 11000) return false
      throw e
    }
  }
}
