// The "weighed" notification for the reception desk and the admin (the bell and a pop-up with a
// chime). The weight taker confirming a fresh catch order moves it from the New tab to Confirmed and
// sends it to the kitchen; without a notification it simply disappeared from the desk's screen.
import { formatDate, formatTime, visitDate } from '@/lib/bookings'

export type WeighedDoc = {
  _id: unknown
  name?: unknown
  status?: unknown
  date?: unknown
  time?: unknown
  fresh_catch?: { weighed_at?: Date | string | null } | null
}

// Where the bell's link opens: the list with its Confirmed tab, where the message buttons are
// (src/app/admin/OpenConfirmedFromLink.tsx)
export const SHOW_CONFIRMED = '?show=confirmed'

// One event per weighed order; null when it is not one to tell (not weighed, or cancelled since)
export function weighedEvent(doc: WeighedDoc, from: 'booking' | 'delivery') {
  const at = doc.fresh_catch?.weighed_at
  if (!at || doc.status === 'cancelled') return null
  const visit = doc.date && doc.time ? `${formatDate(visitDate(String(doc.date), String(doc.time)))} at ${formatTime(String(doc.time))}` : 'Table booking'
  return {
    key: `${from}:${String(doc._id)}:weighed`,
    kind: 'weighed' as const,
    at: new Date(at).toISOString(),
    name: String(doc.name ?? ''),
    chef: '',
    detail: from === 'booking' ? visit : 'Fresh Catch take away',
    href: `${from === 'booking' ? '/admin/bookings' : '/admin/take-away'}${SHOW_CONFIRMED}`,
  }
}

// The notifications link to admin pages: on the reception desk they open the desk's own page
// instead, with the same tab
export function deskHref(href: string) {
  const [path, query] = href.split('?')
  const pages: Record<string, string> = {
    '/admin/bookings': '/reception/bookings',
    '/admin/deliveries': '/reception/deliveries',
    '/admin/take-away': '/reception/take-away',
  }
  const page = pages[path]
  return page ? `${page}${query ? `?${query}` : ''}` : '/reception'
}
