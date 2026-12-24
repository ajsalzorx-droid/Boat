import 'server-only'
import type { Db } from 'mongodb'
import {
  catchChoiceProblem,
  catchFishPrice,
  catchLineName,
  catchOrderTotal,
  chargeAmount,
  COOKING_NAME_MAX,
  fishProcessing,
  orderCharges,
  processingMinimum,
  processingPerKg,
  styleChargesFor,
  type CatchChoice,
  type FreshCatchFish,
  type FreshCatchInfo,
  type StyleCharges,
} from '@/lib/fresh-catch'
import type { DishChoices } from '@/lib/dish-options'

type CatchDoc = { _id: string; name: string; cleaning_charge?: number | null; processing_charge?: number | null; processing_min?: number | null; ingredients?: string[]; is_available?: boolean }

export type CatchLine = { name: string; quantity: number; price: number } & DishChoices

// A fish's cleaning charge (Admin -> Fish): null = none
export const cleaningChargeOf = chargeAmount

// The fish chosen on the form, checked against the database: each must still be in Admin -> Fish;
// names and charges come from there, never from the browser (only the
// weight, checked by isCatchWeight, and cleaned or unclean do), and only a fish's own ingredients can
// be left out. lines = one dish line per fish (the charges, once per order, are in the first
// one's price: the kitchen screen shows no charge line); info = saved for the admin's tag.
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
    .find({ _id: { $in: ids } }, { projection: { name: 1, cleaning_charge: 1, processing_charge: 1, processing_min: 1, ingredients: 1 } })
    .toArray()
  const byId = new Map(docs.map((d) => [String(d._id), d]))
  if (ids.some((id) => !byId.has(id))) return { ok: false, error: 'A fish you chose is no longer available. Please refresh the page and choose again.' }

  // The cooking style booked from (Admin -> Cooking Styles): its processing charge is per kg of each
  // fish (a fish with its own has that instead); its separate charge for each style ordered (Indian,
  // Arabic) is added once to the order. Name and charges from the database; a style that no longer
  // exists adds nothing.
  const cookingStyle = await cookingStyleCharge(db, choice.cooking)
  const styleCharges = styleChargesFor(cookingStyle?.styleCharges, choice.fish.map((f) => f.style))

  const fish: FreshCatchFish[] = choice.fish.map((f) => {
    const doc = byId.get(String(f.id))!
    const ingredients = Array.isArray(doc.ingredients) ? doc.ingredients.map(String) : []
    const without = ingredients.filter((i) => f.without.includes(i))
    const choices: DishChoices = {}
    if (f.spice) choices.spice = f.spice
    if (without.length) choices.without = without
    const cleaningCharge = cleaningChargeOf(doc.cleaning_charge)
    const own = fishProcessing(doc.processing_charge)
    const processing = processingPerKg(own, cookingStyle?.charge)
    const minimum = processing ? processingMinimum(own, doc.processing_min, cookingStyle?.chargeMin) : null
    return {
      name: doc.name,
      kg: f.kg,
      cleaning: f.cleaning,
      cleaning_charge: f.cleaning === 'unclean' ? cleaningCharge : null,
      processing_per_kg: processing,
      processing_min: minimum,
      style: f.style,
      price: catchFishPrice(f.kg, f.cleaning, cleaningCharge, processing, minimum),
      ...choices,
    }
  })
  const charge = orderCharges(null, styleCharges)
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
      ...(styleCharges.length > 0 && { style_charges: styleCharges }),
      note: note || null,
      fish,
    },
  }
}

// A cooking style by its name (as on the Your Fish page), with its processing charge per kg and its
// separate charges for Indian and Arabic: null when there is no such style. charge: null = the
// style shows no charge (Admin -> Cooking Styles).
export async function cookingStyleCharge(db: Db, name: unknown): Promise<{ name: string; charge: number | null; chargeMin: number | null; styleCharges: StyleCharges } | null> {
  const wanted = typeof name === 'string' ? name.trim() : ''
  if (!wanted || wanted.length > COOKING_NAME_MAX) return null
  const style = await db
    .collection<{ _id: string; name: string; charge?: number | null; charge_min?: number | null; style_charges?: StyleCharges | null }>('cooking_styles')
    .findOne({ name: wanted }, { projection: { name: 1, charge: 1, charge_min: 1, style_charges: 1 }, collation: { locale: 'en', strength: 2 } }) // any letter case
  if (!style) return null
  return { name: style.name, charge: chargeAmount(style.charge), chargeMin: chargeAmount(style.charge_min), styleCharges: style.style_charges ?? {} }
}
