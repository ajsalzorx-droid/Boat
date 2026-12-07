import 'server-only'
import type { Db } from 'mongodb'
import { catchChoiceProblem, catchLineName, COOKING_NAME_MAX, type CatchChoice, type FreshCatchInfo } from '@/lib/fresh-catch'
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
  // The cooking style booked from (Admin -> Cooking Styles): its processing charge is added to the
  // fish. Name and charge from the database; a style that no longer exists adds nothing.
  const cookingStyle = await cookingStyleCharge(db, choice.cooking)
  const charge = cookingStyle?.charge ?? 0
  const price = Math.round(((Number(fish.price) || 0) + charge) * 100) / 100
  const note = choice.note.trim().replace(/\s+/g, ' ')

  return {
    ok: true,
    line: { name: catchLineName(fish.name, choice.style, cookingStyle?.name), quantity: 1, price, ...choices },
    info: { name: fish.name, style: choice.style, price, cooking: cookingStyle?.name ?? null, charge: cookingStyle?.charge ?? null, ...choices, note: note || null },
  }
}

// A cooking style by its name (as on the Your Fish page), with its processing charge: null when
// there is no such style. charge: null = the style shows no charge (Admin -> Cooking Styles).
export async function cookingStyleCharge(db: Db, name: unknown): Promise<{ name: string; charge: number | null } | null> {
  const wanted = typeof name === 'string' ? name.trim() : ''
  if (!wanted || wanted.length > COOKING_NAME_MAX) return null
  const style = await db
    .collection<{ _id: string; name: string; charge?: number | null }>('cooking_styles')
    .findOne({ name: wanted }, { projection: { name: 1, charge: 1 }, collation: { locale: 'en', strength: 2 } }) // any letter case
  if (!style) return null
  const charge = Number(style.charge)
  return { name: style.name, charge: style.charge == null || !Number.isFinite(charge) || charge <= 0 ? null : Math.round(charge * 100) / 100 }
}
