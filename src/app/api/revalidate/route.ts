import { timingSafeEqual } from 'node:crypto'
import { revalidateTag } from 'next/cache'
import { publishLive } from '@/lib/live-bus'
import { REFRESH_SECRET_HEADER, refreshSecret } from '@/lib/site-refresh-peers'

// POST /api/revalidate {"tags": ["menu"]}: another server of this site (live site / local, same
// database) made an admin change, e.g. deleted an offer. Its caches were cleared there; this
// clears the same tags here at once ({ expire: 0 }: the next visit reads the database, never the
// old copy) and tells the pages open here to reload. Only with the shared secret
// (SITE_REFRESH_SECRET, src/lib/site-refresh-peers.ts); without it set, refused.

const TAG_RE = /^[a-z0-9:_-]{1,64}$/i
const MAX_TAGS = 20

function sameSecret(given: string, expected: string) {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(request: Request) {
  const secret = refreshSecret()
  if (!secret) return Response.json({ ok: false, error: 'Not set up.' }, { status: 404 })
  if (!sameSecret(request.headers.get(REFRESH_SECRET_HEADER) ?? '', secret)) return Response.json({ ok: false }, { status: 401 })

  let tags: unknown
  try {
    tags = ((await request.json()) as { tags?: unknown }).tags
  } catch {
    return Response.json({ ok: false, error: 'Bad body.' }, { status: 400 })
  }
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > MAX_TAGS || !tags.every((t) => typeof t === 'string' && TAG_RE.test(t)))
    return Response.json({ ok: false, error: 'Bad tags.' }, { status: 400 })

  for (const tag of tags as string[]) revalidateTag(tag, { expire: 0 })
  publishLive('site')
  return Response.json({ ok: true, revalidated: tags })
}
