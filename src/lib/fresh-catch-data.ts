import 'server-only'
import type { Db } from 'mongodb'
import {
  catchChoiceProblem,
  catchFishPrice,
  catchLineName,
  catchOrderTotal,
  COOKING_NAME_MAX,
  type CatchChoice,
  type FreshCatchFish,
  type FreshCatchInfo,
} from '@/lib/fresh-catch'
import type { DishChoices } from '@/lib/dish-options'
import { toPlain } from '@/lib/mongodb'
import { discounted, fishOffer, offerStatus, type Offer } from '@/lib/offers'

type CatchDoc = { _id: string; name: string; price: number; cleaning_charge?: number | null; ingredients?: string[]; is_available?: boolean }

export type CatchLine = { name: string; quantity: number; price: number } & DishChoices

// A fish's cleaning charge (Admin -> Fish): null = none
export const cleaningChargeOf = (v: unknown): number | null => {
  const n = Number(v)
  return v == null || !Number.isFinite(n) || n <= 0 ? null : Math.round(n * 100) / 100
}

// The fish chosen on the form, checked against the database: each must still be in Admin -> Fish;
// names, prices per kg and cleaning charges come from there, never from the browser (only the
// weight, one of CATCH_WEIGHTS, and cleaned or unclean do), and only a fish's own ingredients can
// be left out. lines = one dish line per fish (the processing charge, once per order, is in the
// first one's price: the kitchen screen shows no charge line); info = saved for the admin's tag.
export async function freshCatchLines(
  db: Db,
  choice: CatchChoice
): Promise<{ ok: true; lines: CatchLine[]; info: FreshCatchInfo } | { ok: false; error: string }> {
  const problem = catchChoiceProblem(choice)
  if (problem) return { ok: false, error: problem }
  // The fish list on the order form: Admin -> Fish
  const ids = [...new Set(choice.fish.map((f) => String(f.id)))]
  const docs = await db
    .collection<CatchDoc>('fish_list')
    .find({ _id: { $in: ids } }, { projection: { name: 1, price: 1, cleaning_charge: 1, ingredients: 1 } })
    .toArray()
  const byId = new Map(docs.map((d) => [String(d._id), d]))
  if (ids.some((id) => !byId.has(id))) return { ok: false, error: 'A fish you chose is no longer available. Please refresh the page and choose again.' }

  // The cooking style booked from (Admin -> Cooking Styles): its processing charge is added once
  // to the order. Name and charge from the database; a style that no longer exists adds nothing.
  const [cookingStyle, offerDocs] = await Promise.all([
    cookingStyleCharge(db, choice.cooking),
    db.collection('offers').find({ is_active: true, scope: 'fish' }).toArray(),
  ])
  const charge = cookingStyle?.charge ?? 0
  // A live "Fresh catch fish" offer (Admin -> Offers): its % off the fish price, never a charge
  const now = Date.now()
  const live = offerDocs.map((d) => toPlain(d) as unknown as Offer).filter((o) => offerStatus(o, now) === 'live')

  const fish: FreshCatchFish[] = choice.fish.map((f) => {
    const doc = byId.get(String(f.id))!
    const ingredients = Array.isArray(doc.ingredients) ? doc.ingredients.map(String) : []
    const without = ingredients.filter((i) => f.without.includes(i))
    const choices: DishChoices = {}
    if (f.spice) choices.spice = f.spice
    if (without.length) choices.without = without
    const offer = fishOffer(live, String(doc._id))
    const listed = Number(doc.price) || 0 // Admin -> Fish prices are per kg
    const perKg = offer ? discounted(listed, offer.percent) : listed
    const cleaningCharge = cleaningChargeOf(doc.cleaning_charge)
    return {
      name: doc.name,
      kg: f.kg,
      per_kg: perKg, // the weight taker prices the weighed fish at this (src/app/admin/actions.ts, weighAndConfirm)
      cleaning: f.cleaning,
      cleaning_charge: f.cleaning === 'unclean' ? cleaningCharge : null,
      style: f.style,
      discount: offer?.percent ?? null,
      price: catchFishPrice(perKg, f.kg, f.cleaning, cleaningCharge),
      ...choices,
    }
  })
  const lines: CatchLine[] = fish.map(({ name, kg, cleaning, style, price, spice, without }, i) => ({
    name: catchLineName(name, style, cookingStyle?.name, kg, cleaning),
    quantity: 1,
    price: i === 0 ? catchOrderTotal([price], charge) : price,
    ...(spice && { spice }),
    ...(without?.length && { without }),
  }))
  const note = choice.note.trim().replace(/\s+/g, ' ')

  return {
    ok: true,
    lines,
    info: {
      name: fish.map((f) => f.name).join(', '),
      style: [...new Set(fish.map((f) => f.style))].join(' / '),
      price: catchOrderTotal(fish.map((f) => f.price), charge),
      cooking: cookingStyle?.name ?? null,
      charge: cookingStyle?.charge ?? null,
      note: note || null,
      fish,
    },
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
