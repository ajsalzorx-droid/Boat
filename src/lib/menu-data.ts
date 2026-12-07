import 'server-only'
import { safeCache } from '@/lib/safe-cache'
import { getDb, toPlain } from '@/lib/mongodb'
import type { Db } from 'mongodb'
import { MENU_CATEGORIES, type MenuItem } from '@/data/menu'
import { bestOffer, offerStatus, type Offer, type OfferBanner } from '@/lib/offers'

// Dishes, the daily catch and offers, loaded on the server so Google gets them in the page HTML.
// Cached under MENU_TAG; the admin Menu / Daily Catch actions call updateTag(MENU_TAG), so
// staff changes show on the next visit (no publish step, unlike the SEO Studio).
export const MENU_TAG = 'menu'

export type MenuCategory = { id: string; name: string; sort: number }

type CategoryDoc = { _id: string; name: string; sort: number; created_at: Date }

// The menu categories (menu tabs, the admin dish form's dropdown), in display order.
// An empty collection is filled with the starting list (src/data/menu.ts) first.
export async function readMenuCategories(db: Db): Promise<MenuCategory[]> {
  const col = db.collection<CategoryDoc>('menu_categories')
  let docs = await col.find({}).sort({ sort: 1, _id: 1 }).toArray()
  if (!docs.length) {
    // Upsert by name, so two first visits at once don't add the list twice
    await col.bulkWrite(
      MENU_CATEGORIES.map((name, i) => ({
        updateOne: {
          filter: { name },
          update: { $setOnInsert: { _id: crypto.randomUUID(), name, sort: i, created_at: new Date() } },
          upsert: true,
        },
      }))
    )
    docs = await col.find({}).sort({ sort: 1, _id: 1 }).toArray()
  }
  const seen = new Set<string>()
  return docs
    .filter((d) => {
      const key = d.name.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map((d) => ({ id: String(d._id), name: d.name, sort: d.sort }))
}

export const getMenuCategories = safeCache(
  async (): Promise<string[]> => (await readMenuCategories(await getDb())).map((c) => c.name),
  () => [...MENU_CATEGORIES],
  ['menu-categories'],
  { tags: [MENU_TAG] },
  'menu categories'
)

export type DailyCatchItem = {
  id: string
  name: string
  origin: string
  price: number
  description: string
  image_url: string
  ingredients?: string[] // Admin -> Daily Catch; the customer can take any out on the order form
}

export const getActiveMenuItems = safeCache(
  async (): Promise<MenuItem[]> => {
    const db = await getDb()
    const docs = await db
      .collection('menu_items')
      .find({ is_active: true })
      .sort({ created_at: 1, _id: 1 }) // stable order when created_at ties
      .toArray()
    return docs.map((d) => {
      const item = toPlain(d)
      return { ...item, image: d.image_url ?? '' } as unknown as MenuItem
    })
  },
  () => [],
  ['menu-items'],
  { tags: [MENU_TAG] },
  'menu'
)

// Offers switched on in the admin. The date window is checked outside the cache (getLiveOffers),
// so an offer starts and ends on time without an admin change.
const getActiveOffers = safeCache(
  async (): Promise<Offer[]> => {
    const db = await getDb()
    const docs = await db.collection('offers').find({ is_active: true }).sort({ percent: -1, _id: 1 }).toArray()
    return docs.map((d) => toPlain(d) as unknown as Offer)
  },
  () => [],
  ['offers'],
  { tags: [MENU_TAG] },
  'offers'
)

export async function getLiveOffers() {
  const now = Date.now()
  return (await getActiveOffers()).filter((o) => offerStatus(o, now) === 'live')
}

// Dishes with their offer (if any) attached
export function withOffers(items: MenuItem[], offers: Offer[]): MenuItem[] {
  return items.map((item) => {
    const offer = bestOffer(offers, item)
    return offer ? { ...item, discount: offer.percent, offer_title: offer.title } : item
  })
}

// An offer with only a phone (tall) banner: for wide screens Cloudinary pads it out to 16:9,
// filled with the banner's own border colour so the sides blend into it. Other addresses
// are used unchanged.
function padToWide(url: string) {
  return url.replace(
    /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)/,
    '$1c_pad,ar_16:9,h_1080,b_auto:border/'
  )
}

// Homepage banner slides: each live offer that has a banner, biggest discount first.
// wide = for landscape screens (the desktop banner as uploaded, else the phone one padded to 16:9);
// tall = for portrait screens (the phone banner, else the desktop one).
// The homepage section takes the shape of whichever image it shows (OfferBanners.tsx).
export function offerBanners(offers: Offer[]): OfferBanner[] {
  return offers.flatMap((o) => {
    const wide = o.banner_url || (o.banner_mobile_url ? padToWide(o.banner_mobile_url) : '')
    const tall = o.banner_mobile_url || o.banner_url
    return wide && tall ? [{ id: o.id, title: o.title, wide, tall, endsAt: o.ends_at }] : []
  })
}

// The fish on the fresh catch order form (Admin -> Fish), by name. Cached until Admin -> Fish
// saves or deletes one (refreshSite(FISH_TAG) in src/app/admin/actions.ts): then the next visit
// reads the database again, and open pages are told to reload it.
export const FISH_TAG = 'fish'
export type FishItem = { id: string; name: string; price: number; image_url: string }
export const getFishList = safeCache(
  async (): Promise<FishItem[]> => {
    const db = await getDb()
    const docs = await db.collection('fish_list').find({}).sort({ name: 1 }).toArray()
    return docs.map((d) => toPlain(d) as unknown as FishItem)
  },
  () => [],
  ['fish-list', 'v2'],
  { tags: [FISH_TAG] },
  'fish list'
)

// Cooking styles on the Your Fish page (Admin -> Cooking Styles), in the order they were added.
// Cached until a style is saved or deleted (refreshSite(STYLES_TAG)).
export const STYLES_TAG = 'cooking-styles'
export type CookingStyleItem = { id: string; name: string; description?: string; image_url: string; charge: number | null }
export const getCookingStyles = safeCache(
  async (): Promise<CookingStyleItem[]> => {
    const db = await getDb()
    const docs = await db.collection('cooking_styles').find({}).sort({ created_at: 1, _id: 1 }).toArray()
    return docs.map((d) => toPlain(d) as unknown as CookingStyleItem)
  },
  () => [],
  ['cooking-styles', 'v2'], // v2: a copy cached before the styles were added is not used
  { tags: [STYLES_TAG] },
  'cooking styles'
)

export const getAvailableCatch = safeCache(
  async (): Promise<DailyCatchItem[]> => {
    const db = await getDb()
    const docs = await db.collection('daily_catch').find({ is_available: true }).sort({ updated_at: -1 }).toArray()
    return docs.map((d) => toPlain(d) as unknown as DailyCatchItem)
  },
  () => [],
  ['daily-catch'],
  { tags: [MENU_TAG] },
  'daily catch'
)
