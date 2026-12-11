import { getDb, toPlain } from '@/lib/mongodb'
import { offerStatus, type Offer } from '@/lib/offers'

// GET /api/offers/live: the ids of the offers that are live right now, read straight from the
// database (no cache anywhere). The homepage banner asks this just before it shows, so an offer
// deleted or switched off in the admin never pops up from an old copy of the page (an open tab,
// the browser's cache, a CDN copy or another server's cache).
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const db = await getDb()
    const docs = await db.collection('offers').find({ is_active: true }).toArray()
    const now = Date.now()
    const ids = docs.map((d) => toPlain(d) as unknown as Offer).filter((o) => offerStatus(o, now) === 'live').map((o) => o.id)
    return Response.json({ ids }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (e) {
    console.error('Error reading live offers:', e)
    return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
