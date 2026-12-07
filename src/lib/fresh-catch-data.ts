import 'server-only'
import type { Db } from 'mongodb'
import { catchChoiceProblem, catchLineName, type CatchChoice, type FreshCatchInfo } from '@/lib/fresh-catch'
import type { DishChoices } from '@/lib/dish-options'

type CatchDoc = { _id: string; name: string; price: number; ingredients?: string[]; is_available?: boolean }

export type CatchLine = { name: string; quantity: number; price: number } & DishChoices

// The fish chosen on the form, checked against the database: it must still be in Admin -> Fish;
// its name and price come from there, never from the browser, and only its own
// ingredients can be left out. line = the fish as a dish line; info = saved for the admin's tag.
export async function freshCatchLine(
  db: Db,
  choice: CatchChoice
): Promise<{ ok: true; line: CatchLine; info: FreshCatchInfo } | { ok: false; error: string }> {
  const problem = catchChoiceProblem(choice)
  if (problem) return { ok: false, error: problem }
  // The fish list on the order form: Admin -> Fish
  const fish = await db
    .collection<CatchDoc>('fish_list')
    .findOne({ _id: String(choice.id) }, { projection: { name: 1, price: 1, ingredients: 1 } })
  if (!fish) return { ok: false, error: 'This fish is no longer available. Please refresh the page and choose another.' }

  const ingredients = Array.isArray(fish.ingredients) ? fish.ingredients.map(String) : []
  const without = ingredients.filter((i) => choice.without.includes(i))
  const choices: DishChoices = {}
  if (choice.spice) choices.spice = choice.spice
  if (without.length) choices.without = without
  const price = Math.round((Number(fish.price) || 0) * 100) / 100
  const note = choice.note.trim().replace(/\s+/g, ' ')

  return {
    ok: true,
    line: { name: catchLineName(fish.name, choice.style), quantity: 1, price, ...choices },
    info: { name: fish.name, style: choice.style, price, ...choices, note: note || null },
  }
}
