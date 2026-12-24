// My Orders (src/app/my-orders): the status a customer sees for a booking or delivery, and the
// notifications when it changes (the navbar's My Orders icon, src/components/MyOrdersBell.tsx).
// Safe in client components.

import type { KitchenStatus } from '@/lib/kitchen'

export type OrderKind = 'booking' | 'delivery' | 'takeaway' // takeaway: collected at the restaurant

// One status line: confirmed by the restaurant, then what the kitchen is doing
export function orderStatusText(status: string, kitchen: KitchenStatus | null, kind: OrderKind) {
  if (status === 'cancelled') return 'Cancelled'
  if (status === 'new') return kind === 'booking' ? 'Waiting for confirmation' : 'Received · waiting for confirmation'
  if (kitchen === 'done' && kind === 'takeaway') return 'Ready to collect'
  if (kitchen === 'done') return kind === 'delivery' ? 'Ready · on its way soon' : 'Your food is ready'
  if (kitchen === 'cooking') return 'Confirmed · being cooked'
  if (kitchen === 'waiting') return 'Confirmed · in the kitchen'
  return 'Confirmed'
}

// What a notification says when the status changes
export function orderUpdateText(kind: OrderKind, text: string) {
  return `Your ${kind === 'booking' ? 'table booking' : kind === 'takeaway' ? 'take away' : 'delivery'}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`
}

// A status as one value, to tell when it changed
export const statusKey = (status: string, kitchen: KitchenStatus | null) => `${status}|${kitchen ?? ''}`

// The statuses this device last saw, by order ("booking:<id>" -> statusKey)
export const SEEN_KEY = 'my-orders-seen'
export const SEEN_EVENT = 'my-orders:seen' // My Orders was opened: the badge clears

export function readSeen(): Record<string, string> | null {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null')
    return v && typeof v === 'object' ? v : null
  } catch {
    return null
  }
}

export function writeSeen(seen: Record<string, string>) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen))
  } catch {}
}
