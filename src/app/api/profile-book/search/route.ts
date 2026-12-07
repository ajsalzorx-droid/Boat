import { NextResponse } from 'next/server'
import { PROFILE_PAGES } from '@/data/profile-book'
import { flatText } from '@/lib/node-text'
import { cleanSearch, searchPages } from '@/lib/search-match'
import { clientIp, hit } from '@/lib/rate-limit'

// The company profile book's search (/profile, src/components/FlipBook.tsx): GET ?q=text ->
// { ok, data: the pages containing it, with a piece of text around the match }. At least 2 letters;
// a typo still finds words starting with its first two letters (src/lib/search-match.ts).
const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
// The words of each page, as the book shows them (a text page also carries the site address and,
// on some, the brand line)
const TEXTS = PROFILE_PAGES.map((p) =>
  [p.layout && 'boatseafood.com', p.layout?.brand && 'BOAT SEAFOOD RESTAURANT', flatText(p.text)].filter(Boolean).join(' '),
)

export async function GET(request: Request) {
  const q = cleanSearch(new URL(request.url).searchParams.get('q'))
  if (q.length < 2) return NextResponse.json({ ok: true, data: [] }, { headers })
  if (await hit(`book-search-ip:${await clientIp()}`, 90, 60_000))
    return NextResponse.json({ ok: false, error: 'Too many searches. Please wait a moment.' }, { status: 429, headers })
  return NextResponse.json({ ok: true, data: searchPages(TEXTS, q).hits }, { headers })
}
