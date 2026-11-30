import 'server-only'
import { updateTag } from 'next/cache'
import { schedulePurge } from '@/lib/cdn-purge'
import { publishLive } from '@/lib/live-bus'

// After a staff change that the website shows: expire the server caches for these tags (pages
// rebuild on the next visit), purge the Hostinger CDN, and tell the open pages (a "site" event,
// src/lib/live-bus.ts: they fetch the new version at once). Server Actions only (updateTag).
export function refreshSite(...tags: string[]) {
  for (const tag of tags) updateTag(tag)
  schedulePurge()
  publishLive('site')
}
