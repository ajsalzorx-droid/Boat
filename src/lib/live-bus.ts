import 'server-only'
import { EventEmitter } from 'node:events'
import type { ChangeStream } from 'mongodb'
import { getDb } from '@/lib/mongodb'

// Event-driven live updates. The database is the source of events: one MongoDB change stream per
// server process watches the collections a screen shows, and every insert or change becomes a
// "topic" event here. /api/live streams those to the open screens (Server-Sent Events), and each
// screen reloads only what it shows, at once, instead of waiting for its next timed check.
//
//   orders: a booking, delivery, menu order, kitchen ticket or game claim (admin, kitchen)
//   tables: a table's status (the booking form, Our Tables)
//   site:   website content saved in Admin or the SEO Studio (refreshSite -> publishLive)
//
// Nothing on the website depends on it: pages are still built and cached the same way (SEO
// unchanged), and every screen keeps its timed check as the fallback (a database without change
// streams, a dropped connection, a proxy that buffers the stream).

export type LiveTopic = 'orders' | 'tables' | 'site'
export const LIVE_TOPICS: LiveTopic[] = ['orders', 'tables', 'site']
export const STAFF_TOPICS: LiveTopic[] = ['orders'] // only for a staff login (they say when orders come in)

// Collection -> topic
const WATCHED: Record<string, LiveTopic> = {
  bookings: 'orders',
  deliveries: 'orders',
  orders: 'orders',
  kitchen: 'orders',
  restaurant_tables: 'tables',
  live_events: 'site', // written by publishLive (content saved), so every server process hears it
}

// game_claims changes every 30 s while somebody plays (the heartbeat): only a new claim, a
// customer pressing Claim, or staff applying it is an event
const CLAIM_FIELDS = ['redeem_requested_at', 'status']

const g = globalThis as unknown as { liveBus?: { emitter: EventEmitter; stream: ChangeStream | null; starting: boolean } }
const bus = (g.liveBus ??= { emitter: new EventEmitter().setMaxListeners(0), stream: null, starting: false })

// Several changes in a moment (a booking writes its tables too) become one event per topic
const pending = new Map<LiveTopic, ReturnType<typeof setTimeout>>()
function emit(topic: LiveTopic) {
  if (pending.has(topic)) return
  pending.set(
    topic,
    setTimeout(() => {
      pending.delete(topic)
      bus.emitter.emit('change', topic)
    }, 250)
  )
}

async function startWatching() {
  if (bus.stream || bus.starting) return
  bus.starting = true
  try {
    const db = await getDb()
    const stream = db.watch(
      [
        {
          $match: {
            operationType: { $in: ['insert', 'update', 'replace', 'delete'] },
            $or: [
              { 'ns.coll': { $in: Object.keys(WATCHED) } },
              { 'ns.coll': 'game_claims', operationType: 'insert' },
              ...CLAIM_FIELDS.map((f) => ({ 'ns.coll': 'game_claims', [`updateDescription.updatedFields.${f}`]: { $exists: true } })),
            ],
          },
        },
        { $project: { ns: 1 } }, // only which collection: no customer data travels here
      ],
      { maxAwaitTimeMS: 10_000 }
    )
    stream.on('change', (c: { ns?: { coll?: string } }) => {
      const coll = c.ns?.coll ?? ''
      emit(coll === 'game_claims' ? 'orders' : WATCHED[coll])
    })
    // Closed or failed (no change streams on this database, a network drop): try again later.
    // Until then the screens' timed checks carry on as before
    const restart = (e?: unknown) => {
      if (e) console.error('live-bus change stream:', e instanceof Error ? e.message : e)
      if (bus.stream === stream) bus.stream = null
      stream.close().catch(() => {})
      setTimeout(() => bus.emitter.listenerCount('change') > 0 && startWatching(), 30_000)
    }
    stream.on('error', restart)
    stream.on('close', () => bus.stream === stream && restart())
    bus.stream = stream
  } catch (e) {
    console.error('live-bus: change streams unavailable, screens keep their timed checks:', e instanceof Error ? e.message : e)
    setTimeout(() => bus.emitter.listenerCount('change') > 0 && startWatching(), 60_000)
  } finally {
    bus.starting = false
  }
}

// Listen for topics; returns the unsubscribe. The change stream starts with the first listener
export function subscribeLive(listener: (topic: LiveTopic) => void) {
  bus.emitter.on('change', listener)
  void startWatching()
  return () => {
    bus.emitter.off('change', listener)
  }
}

// Content was saved (refreshSite): this process hears it at once; the others through the
// live_events collection (kept one hour: a TTL index)
export function publishLive(topic: LiveTopic) {
  emit(topic)
  void (async () => {
    const col = (await getDb()).collection<{ topic: string; at: Date }>('live_events')
    await col.createIndex({ at: 1 }, { expireAfterSeconds: 3600 }).catch(() => {})
    await col.insertOne({ topic, at: new Date() })
  })().catch((e) => console.error('publishLive:', e instanceof Error ? e.message : e))
}
