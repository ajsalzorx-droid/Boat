import { verifyStaff } from '@/lib/auth'
import { clientIp } from '@/lib/rate-limit'
import { LIVE_TOPICS, STAFF_TOPICS, subscribeLive, type LiveTopic } from '@/lib/live-bus'

// GET /api/live?topics=orders,tables,site: a Server-Sent Events stream of the topics that
// changed (src/lib/live-bus.ts). Each message says only which topic ("orders"), never any data:
// the screen then loads what it shows through its usual, checked request. "orders" needs a staff
// login (admin, kitchen, reception or weight taker); "tables" and "site" are public. A "ping" message
// every 25 s keeps proxies from closing an idle stream AND shows the screen that data really is
// coming through: a proxy that buffers lets the connection open but delivers nothing, and then the
// screen must keep its fast timed check. EventSource reconnects by itself when the stream drops.
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const HEARTBEAT_MS = 25_000
const MAX_OPEN_MS = 10 * 60_000 // reconnects every 10 min: no stream lives forever on a server

// Open streams on this server process: past the cap, new ones are turned away (the screens keep
// their timed checks), so a flood of connections can't tie up the server
const MAX_STREAMS = 1000
// and per visitor (IP): enough for a restaurant's Wi-Fi, where guests share one address
const MAX_STREAMS_PER_IP = 20
const counter = globalThis as unknown as { liveStreams?: number; liveByIp?: Map<string, number> }
const byIp = (counter.liveByIp ??= new Map())

export async function GET(req: Request) {
  const ip = await clientIp()
  const busy = (counter.liveStreams ?? 0) >= MAX_STREAMS || (ip !== 'unknown' && (byIp.get(ip) ?? 0) >= MAX_STREAMS_PER_IP)
  if (busy) return new Response('Busy', { status: 503, headers: { 'Retry-After': '60' } })
  const asked = new URL(req.url).searchParams.get('topics')?.split(',') ?? []
  let topics = LIVE_TOPICS.filter((t) => asked.includes(t))
  if (topics.some((t) => STAFF_TOPICS.includes(t))) {
    try {
      await verifyStaff(['admin', 'kitchen', 'reception', 'weight_taker'])
    } catch {
      topics = topics.filter((t) => !STAFF_TOPICS.includes(t)) // not staff: the public topics only
    }
  }
  if (!topics.length) return new Response('No topics', { status: 400 })

  const encoder = new TextEncoder()
  let cleanup = () => {}
  const stream = new ReadableStream({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          cleanup()
        }
      }
      counter.liveStreams = (counter.liveStreams ?? 0) + 1
      byIp.set(ip, (byIp.get(ip) ?? 0) + 1)
      send(`retry: 5000\nevent: ready\ndata: ok\n\n`)
      const unsubscribe = subscribeLive((topic: LiveTopic) => {
        if (topics.includes(topic)) send(`event: change\ndata: ${topic}\n\n`)
      })
      const beat = setInterval(() => send(`event: ping\ndata: ${Date.now()}\n\n`), HEARTBEAT_MS)
      const limit = setTimeout(() => {
        cleanup()
        try {
          controller.close()
        } catch {}
      }, MAX_OPEN_MS)
      cleanup = () => {
        counter.liveStreams = Math.max(0, (counter.liveStreams ?? 1) - 1)
        const left = (byIp.get(ip) ?? 1) - 1
        if (left > 0) byIp.set(ip, left)
        else byIp.delete(ip)
        unsubscribe()
        clearInterval(beat)
        clearTimeout(limit)
        cleanup = () => {}
      }
      req.signal.addEventListener('abort', () => cleanup())
    },
    cancel() {
      cleanup()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // nginx / CDN: send each event at once
      'X-Robots-Tag': 'noindex',
    },
  })
}
