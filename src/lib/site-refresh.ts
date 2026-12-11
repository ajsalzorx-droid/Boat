import 'server-only'
import { updateTag } from 'next/cache'
import { after } from 'next/server'
import { schedulePurge } from '@/lib/cdn-purge'
import { publishLive } from '@/lib/live-bus'
import { notifyPeers } from '@/lib/site-refresh-peers'

// After a staff change that the website shows: expire the server caches for these tags (pages
// rebuild on the next visit), purge the Hostinger CDN, tell the open pages (a "site" event,
// src/lib/live-bus.ts: they fetch the new version at once), and tell the site's other servers
// (same database) to clear the same tags (src/lib/site-refresh-peers.ts; after the response, so
// the save never waits for them). Server Actions only (updateTag).
export function refreshSite(...tags: string[]) {
  for (const tag of tags) updateTag(tag)
  schedulePurge()
  publishLive('site')
  after(() => notifyPeers(tags))
}
