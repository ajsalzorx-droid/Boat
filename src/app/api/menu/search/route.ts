import { NextResponse } from 'next/server'
import { getDb } from '@/lib/mongodb'
import { smartSearch } from '@/lib/admin-lists'
import { cleanSearch } from '@/lib/search-match'
import { clientIp, hit } from '@/lib/rate-limit'

// The dish search on the customer pages (the booking form's "Pre-order dishes"): GET ?q=text ->
// { ok, data: ids of the dishes on the menu whose name or category matches }. The rule (a typo
// still finds words starting with its first two letters): src/lib/search-match.ts. Only ids go out:
// the page already has the dishes, with their offer prices.
const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }

export async function GET(request: Request) {
  const q = cleanSearch(new URL(request.url).searchParams.get('q'))
  if (!q) return NextResponse.json({ ok: true, data: [] }, { headers })
  if (await hit(`menu-search-ip:${await clientIp()}`, 90, 60_000))
    return NextResponse.json({ ok: false, error: 'Too many searches. Please wait a moment.' }, { status: 429, headers })
  try {
    const items = (await getDb()).collection('menu_items')
    const find = { is_active: true, ...(await smartSearch(items, q, ['name', 'category'], { is_active: true })) }
    const docs = await items.find(find, { projection: { _id: 1 } }).limit(500).toArray()
    return NextResponse.json({ ok: true, data: docs.map((d) => String(d._id)) }, { headers })
  } catch (e) {
    console.error('Menu search failed:', e)
    return NextResponse.json({ ok: false, error: 'Could not search. Please try again.' }, { status: 500, headers })
  }
}
