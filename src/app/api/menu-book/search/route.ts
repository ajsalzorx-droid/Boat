import { NextResponse } from 'next/server'
import { MENU_BOOK_PAGES } from '@/data/menu-book'
import { cleanSearch, searchList } from '@/lib/search-match'
import { clientIp, hit } from '@/lib/rate-limit'

// The menu book's search (src/components/MenuBookPanels.tsx): GET ?q=text -> { ok, data: the
// sections and dishes that match, with their page }. At least 2 letters; a typo still finds words
// starting with its first two letters (src/lib/search-match.ts).
const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
const ENTRIES = MENU_BOOK_PAGES.flatMap((p, page) => p.sections.flatMap((s) => [s.name, ...s.dishes].map((text) => ({ page, section: s.name, text }))))

export type MenuBookHit = (typeof ENTRIES)[number]

export async function GET(request: Request) {
  const q = cleanSearch(new URL(request.url).searchParams.get('q'))
  if (q.length < 2) return NextResponse.json({ ok: true, data: [] }, { headers })
  if (await hit(`book-search-ip:${await clientIp()}`, 90, 60_000))
    return NextResponse.json({ ok: false, error: 'Too many searches. Please wait a moment.' }, { status: 429, headers })
  return NextResponse.json({ ok: true, data: searchList(ENTRIES, q, (e) => [e.text]).items }, { headers })
}
