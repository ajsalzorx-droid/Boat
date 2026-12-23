// The kitchen screen (/kitchen): the confirmed food. Deliveries and booking pre-orders go there when
// the admin confirms them; a table's order from the menu when the admin presses "Move to kitchen"
// (Admin -> Dashboard). One record each in the "kitchen" collection, keyed by the order's id.
//   waiting -> a chef taps "Start processing" and picks their name (only one chef can take it)
//   cooking -> that chef taps "Complete"
//   done    -> the food is ready; the admin then presses Complete Order on the dashboard
// cancelled: the order was cancelled (or deleted) before it was done.
// The chefs to pick from are kept in "kitchen_chefs" (Admin -> Chefs).
// Safe in client components (no database here).

import type { DishChoices } from '@/lib/dish-options'

export type KitchenStatus = 'waiting' | 'cooking' | 'done' | 'cancelled'

export const KITCHEN_STATUS_LABEL: Record<KitchenStatus, string> = {
  waiting: 'Waiting for a chef',
  cooking: 'Cooking',
  done: 'Done',
  cancelled: 'Cancelled',
}

// spice / without: the customer's choices (src/lib/dish-options.ts)
export type KitchenItem = { name: string; quantity: number; image?: string | null } & DishChoices

// What the dashboard shows of an order's kitchen record
export type KitchenInfo = {
  status: KitchenStatus
  chef: string | null
  sent_at: string
  started_at: string | null
  completed_at: string | null
  in_kitchen_notified_at?: string | null // "in the kitchen" sent to the customer on WhatsApp
  customer_notified_at: string | null // "cooking started" sent to the customer on WhatsApp
  ready_notified_at?: string | null // delivery: "ready and on its way" sent on WhatsApp
}

export type Chef = { id: string; name: string }

export const CHEF_NAME_MAX = 40
