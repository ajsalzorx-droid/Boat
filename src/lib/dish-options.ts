// A customer's choices for one dish line: how spicy, and which ingredients to leave out.
// Picked in the dish's details (src/components/DishDetail.tsx), kept on the cart line, checked
// again on the server against the dish (src/app/menu/actions.ts, src/app/book/actions.ts) and
// saved with the order, so the admin cards and the kitchen screen show them.
// Safe in client components (no database here).

export const SPICE_LEVELS = ['No Spicy', 'Mild', 'Medium', 'Spicy', 'Extra Spicy'] as const
export type SpiceLevel = (typeof SPICE_LEVELS)[number]

export type DishChoices = {
  spice?: SpiceLevel | null // null / missing = as the chef makes it
  without?: string[] // ingredients to leave out (names from the dish's ingredients)
}

const isSpice = (v: unknown): v is SpiceLevel => typeof v === 'string' && (SPICE_LEVELS as readonly string[]).includes(v)

// Can the customer pick a spice level for this dish? Admin -> Menu sets it per dish
// (spice_choice); dishes saved before that had it on, except desserts and drinks.
export function hasSpiceChoice(dish: { spice_choice?: boolean | null; category?: string | null }) {
  if (typeof dish.spice_choice === 'boolean') return dish.spice_choice
  return !/dessert|beverage|drink|juice|mocktail/i.test(dish.category ?? '')
}

// The choices kept only where the dish allows them; empty ones dropped. Used on the server with
// the dish from the database, so a changed browser can't send made-up ingredients.
export function cleanChoices(
  input: unknown,
  dish: { ingredients?: unknown; spice_choice?: boolean | null; category?: string | null }
): DishChoices {
  const c = (input && typeof input === 'object' ? input : {}) as { spice?: unknown; without?: unknown }
  const out: DishChoices = {}
  if (isSpice(c.spice) && hasSpiceChoice(dish)) out.spice = c.spice
  const ingredients = Array.isArray(dish.ingredients) ? dish.ingredients.map(String) : []
  if (Array.isArray(c.without)) {
    const without = ingredients.filter((ing) => (c.without as unknown[]).includes(ing))
    if (without.length) out.without = without
  }
  return out
}

// The same choices in any order give the same key (cart lines, merging on the server)
export function choiceKey(c: DishChoices | null | undefined) {
  return `${c?.spice ?? ''}|${[...(c?.without ?? [])].sort().join(',')}`
}

export const hasChoices = (c: DishChoices | null | undefined) => !!(c?.spice || c?.without?.length)

// "Mild · No Garlic, Lemon" (or "" when nothing was chosen)
export function choiceText(c: DishChoices | null | undefined) {
  const parts: string[] = []
  if (c?.spice) parts.push(c.spice)
  if (c?.without?.length) parts.push(`No ${c.without.join(', ')}`)
  return parts.join(' · ')
}

// "Grilled Hammour (Mild · No Garlic)": a dish in a one-line message (WhatsApp, notices)
export function dishWithChoices(item: { name: string } & DishChoices) {
  const t = choiceText(item)
  return t ? `${item.name} (${t})` : item.name
}

// Only the choices that are set, to save with an order line (no empty fields in the database)
export function savedChoices(c: DishChoices | null | undefined): DishChoices {
  const out: DishChoices = {}
  if (c?.spice) out.spice = c.spice
  if (c?.without?.length) out.without = [...c.without]
  return out
}
