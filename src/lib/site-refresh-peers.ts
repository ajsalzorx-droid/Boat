import 'server-only'

// The other servers of this site that share its database (e.g. the live site and a local copy).
// After an admin change here, they are told to clear the same caches at once (POST
// /api/revalidate, src/app/api/revalidate/route.ts), so a deleted offer is gone there too.
//
// Optional, in each server's environment (.env.local / hosting panel):
//   SITE_REFRESH_SECRET  the same long random text on every server (never NEXT_PUBLIC_, never in git)
//   SITE_REFRESH_PEERS   the other servers' addresses, comma separated, e.g. https://boatseafood.com
// Without them nothing is sent, and the other servers still read offers again within a minute.

export const REFRESH_SECRET_HEADER = 'x-site-refresh-secret'
const TIMEOUT_MS = 8_000
const MIN_SECRET = 24

export function refreshSecret() {
  const s = process.env.SITE_REFRESH_SECRET?.trim()
  return s && s.length >= MIN_SECRET ? s : null
}

function peers() {
  return (process.env.SITE_REFRESH_PEERS ?? '')
    .split(',')
    .map((p) => p.trim().replace(/\/+$/, ''))
    .filter((p) => /^https?:\/\/[^\s/]+$/i.test(p))
}

// Tell every peer to clear these tags. Never throws: a peer that is down only logs a line.
export async function notifyPeers(tags: string[]) {
  const secret = refreshSecret()
  const list = peers()
  if (!secret || list.length === 0 || tags.length === 0) return
  await Promise.all(
    list.map(async (base) => {
      try {
        const res = await fetch(`${base}/api/revalidate`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', [REFRESH_SECRET_HEADER]: secret },
          body: JSON.stringify({ tags }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
          cache: 'no-store',
        })
        if (!res.ok) console.error(`Cache refresh on ${base} refused (HTTP ${res.status}).`)
      } catch {
        console.error(`Cache refresh on ${base} failed (not reachable).`)
      }
    })
  )
}
