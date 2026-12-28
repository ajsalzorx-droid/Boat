'use server'

import type { Collection, Db, Document, Filter, WithId } from 'mongodb'
import { v2 as cloudinary } from 'cloudinary'
import { refreshSite } from '@/lib/site-refresh'
import { AuthError, verifyAdmin, verifyStaff } from '@/lib/auth'
import { deleteSessionsFor, hashPassword, type Role } from '@/lib/session'
import { newId, toPlain, type IdDoc, type Plain } from '@/lib/mongodb'
import { DEFAULT_BUSINESS, SEO_PAGES, SEO_TAG, type BusinessInfo } from '@/lib/seo'
import { formatHeadingStyle, isHeadingTag, parseHeadingStyle } from '@/lib/heading-style'
import { CONTENT_TAG, getSectionDef, type FieldType, type SectionData } from '@/lib/content'
import { getSiteContent } from '@/lib/content-data'
import { BLOG_LIMITS, BLOG_TAG, isBlogLevel, publishProblems, SLUG_RE, type BlogBlock, type BlogPostInput, type BlogStatus } from '@/lib/blog'
import { toPost } from '@/lib/blog-data'
import { EVENT_LIMITS, EVENT_VIDEO_PLAY, EVENT_VIDEO_POSTER, EVENTS_TAG, isEventImage, isEventVideoUpload, YOUTUBE_ID, type EventPhoto, type EventVideo, type SiteEventInput } from '@/lib/events'
import { newestFirst, toEvent } from '@/lib/events-data'
import { deliveryAppProblem, DELIVERY_LIMITS, DELIVERY_TAG, type DeliveryApp } from '@/lib/delivery'
import { DELIVERY_DOC, savedApps, type DeliverySettings } from '@/lib/delivery-data'
import { FISH_TAG, MENU_TAG, STYLES_TAG, getActiveMenuItems, getLiveOffers, readMenuCategories, withOffers } from '@/lib/menu-data'
import { dubaiDay, MAX_OFFER_PERCENT, unitPrice, type Offer, type OfferScope } from '@/lib/offers'
import { markPlayed } from '@/lib/game-played'
import { isGameTablet, setGameTablet } from '@/lib/game-tablet'
import { addDays, joinTables, MAX_TABLE_NUMBER, MAX_TABLE_SEATS, tableId, tableIds, type TableArea, type TableStatus, ANY_TABLE, bookingFood, confirmationMessage, clockOn, currentSlot, daySlots, dubaiNow, shownTableStatus, tablesOn, formatDate, formatTime, tableLabel, tableStatusLabel, TABLE_AREAS, TABLE_HOLDING_STATUSES, visitAt, visitDate, whatsappDigits, type BookingStatus, type BookingType, type PreorderItem } from '@/lib/bookings'
import { broadcastOffer, offerBroadcastReady, subscriberCount } from '@/lib/offer-broadcast'
import { deliveryWhatsappReady, sendConfirmation, sendDeliveryConfirmation, sendGameClaimed, sendText, whatsappApiReady, whatsappChatReady } from '@/lib/whatsapp-api'
import { CHEF_NAME_MAX, type Chef, type KitchenInfo, type KitchenItem } from '@/lib/kitchen'
import {
  CATCH_STYLES,
  isCatchStyle,
  isTableCharge,
  isWeighedKg,
  kgLabel,
  needsWeighing,
  roundKg,
  STYLE_INGREDIENTS_MAX,
  TABLE_CHARGE_MAX,
  weighCatch,
  WEIGH_MAX_KG,
  WEIGH_MIN_KG,
  type CatchCleaning,
  type FreshCatchInfo,
  type StyleCharge,
  type StyleCharges,
} from '@/lib/fresh-catch'
import { cancelKitchen, dishImages, kitchenChefs, kitchenTickets, withImages } from '@/lib/kitchen-data'
import { bookingAtTable, bookingsByTable, getPublicTables, getTables, guestsAtTables, releaseTables, tableHolders, tablesCollection, tablesTaken } from '@/lib/tables-data'
import { getBusinessInfo } from '@/lib/seo-data'
import { withTablesLocked } from '@/lib/table-locks'
import { SIGN_OFF } from '@/lib/message-sign-off'
import { cookingLabel, DEFAULT_COOKING_MIN, deliveryMessageParams, dubaiClock, isCookingTime, isTakeaway, orderWords, type DeliveryItem, type DeliveryStatus } from '@/lib/deliveries'
import { formatPercent, type ClaimStatus, type RaceScore } from '@/lib/game-claims'
import { formatPrice } from '@/lib/offers'
import type { ClaimDoc } from '@/components/catbo-race/claims'
import { dishWithChoices, savedChoices, type DishChoices } from '@/lib/dish-options'
import { priceLines, type OrderLine } from '@/lib/order-pricing'
import { addPreorder, sendPreorderToKitchen, type PreorderBooking } from '@/lib/preorder'
import { orderTotals } from '@/lib/revenue'
import { cancelOrderAndParent, completeServedOrders } from '@/lib/order-links'
import { weighedEvent, type WeighedDoc } from '@/lib/desk-events'
import { claimRow, queryGameClaims, queryMenuItems, smartSearch } from '@/lib/admin-lists'
import { cleanSearch, searchList } from '@/lib/search-match'

// Every admin write goes through here: verify the token first, then touch the database.
// Server Actions are reachable by direct POST, so the check must live inside each action.

export type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string; status?: number }

// role 'seo' = SEO Studio actions, also allowed for SEO accounts (admin_users role "seo")
async function withAdmin<T>(
  fn: (db: Db, role: Role) => Promise<T>,
  role: 'admin' | 'seo' | Role[] = 'admin'
): Promise<ActionResult<T>> {
  try {
    // One role, or (a list) any of several: the first one this browser is logged in as
    const { db, user } = Array.isArray(role) ? await verifyStaff(role) : await verifyAdmin(role)
    return { ok: true, data: await fn(db, user.role) }
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message, status: e.status }
    console.error('Admin action failed:', e)
    return { ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' }
  }
}

// For the reception desk too (/reception): table orders, table bookings, deliveries and their
// WhatsApp messages. Deleting, revenue and everything else stay admin-only.
const DESK: Role[] = ['admin', 'reception']
function withDesk<T>(fn: (db: Db, role: Role) => Promise<T>) {
  return withAdmin(fn, DESK)
}

// The admin's note to the customer (confirming a booking or delivery): one line, at most 200
// characters, or null when empty
const CUSTOMER_NOTE_MAX = 200
function customerNoteText(value: unknown) {
  const s = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (s.length > CUSTOMER_NOTE_MAX) fail(`The note is too long (max ${CUSTOMER_NOTE_MAX} characters).`)
  if (/[<>]/.test(s)) fail('The note can not contain < or >.')
  return s || null
}

function fail(message: string): never {
  throw new Error(message)
}

function text(value: unknown, field: string, max: number, required = false) {
  const s = typeof value === 'string' ? value.trim() : ''
  if (required && !s) fail(`${field} is required.`)
  if (s.length > max) fail(`${field} is too long (max ${max} characters).`)
  return s
}

function price(value: unknown) {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n < 0 || n > 100000) fail('Price must be a number between 0 and 100000.')
  return Math.round(n * 100) / 100
}

function imageUrl(value: unknown) {
  const s = text(value, 'Image URL', 1000)
  if (s && !s.startsWith('/') && !s.startsWith('https://')) fail('Image URL must start with / or https://')
  return s
}

// Update/delete by id: fail if the record is gone (e.g. deleted in another tab)
function found(res: { matchedCount?: number; deletedCount?: number }) {
  if ((res.matchedCount ?? res.deletedCount) === 0) fail('This item no longer exists. Please refresh.')
}

// ---------- Menu items ----------

export type MenuItemInput = {
  name: string
  category: string
  subcategory: string // one of the category's sub categories, or "" for none
  price: number
  description: string
  tag: string
  image_url: string
  dietary: string[]
  ingredients: string[]
  is_tall: boolean
  is_wide: boolean
  spice_choice: boolean // the customer can pick a spice level
}

export async function saveMenuItem(id: string | null, input: MenuItemInput) {
  return withAdmin(async (db) => {
    const row = {
      name: text(input?.name, 'Name', 120, true),
      category: text(input?.category, 'Category', 60, true),
      subcategory: text(input?.subcategory, 'Sub category', SUB_NAME_MAX),
      price: price(input?.price),
      description: text(input?.description, 'Description', 1000),
      tag: text(input?.tag, 'Tag', 40),
      image_url: imageUrl(input?.image_url),
      dietary: (Array.isArray(input?.dietary) ? input.dietary : [])
        .map((d) => text(d, 'Dietary tag', 40))
        .filter(Boolean)
        .slice(0, 10),
      ingredients: (Array.isArray(input?.ingredients) ? input.ingredients : [])
        .map((d) => text(d, 'Ingredient', 60))
        .filter(Boolean)
        .slice(0, 30),
      is_tall: !!input?.is_tall,
      is_wide: !!input?.is_wide,
      spice_choice: !!input?.spice_choice,
    }
    const category = (await readMenuCategories(db)).find((c) => c.name === row.category)
    if (!category) fail(`"${row.category}" is not a category. Add it under Menu & Content -> Categories first.`)
    if (row.subcategory && !category.subs.includes(row.subcategory))
      fail(`"${row.subcategory}" is not a sub category of ${row.category}. Add it under Menu & Content -> Categories first.`)

    const items = db.collection<IdDoc>('menu_items')
    if (id) found(await items.updateOne({ _id: String(id) }, { $set: row }))
    else await items.insertOne({ _id: newId(), ...row, is_active: true, created_at: new Date() })
    refreshSite(MENU_TAG) // the site reads dishes from cache (src/lib/menu-data.ts)
  })
}

export async function deleteMenuItem(id: string) {
  return withAdmin(async (db) => {
    found(await db.collection<IdDoc>('menu_items').deleteOne({ _id: String(id) }))
    refreshSite(MENU_TAG)
  })
}

// ---------- Menu categories ----------
// Stored in menu_categories ({ name, sort }); the menu tabs and the dish form's dropdown read them.

export type MenuCategoryRow = { id: string; name: string; sort: number; subs: string[]; dishes: number }

const CATEGORY_NAME_MAX = 60
const SUB_NAME_MAX = 60
const SUBS_MAX = 30

// A category's sub categories as typed in its form: from = the name it had (null = new), name = now
export type SubCategoryEdit = { from: string | null; name: string }

// The sub categories, checked: names tidied, none twice (any case), at most SUBS_MAX
function cleanSubs(list: unknown): SubCategoryEdit[] {
  const rows = (Array.isArray(list) ? list : []).map((r) => ({
    from: typeof r?.from === 'string' && r.from ? r.from : null,
    name: text(r?.name, 'Sub category name', SUB_NAME_MAX).replace(/\s+/g, ' '),
  }))
  const out: SubCategoryEdit[] = []
  for (const r of rows) {
    if (!r.name) continue
    if (/[<>]/.test(r.name)) fail('A sub category name can not contain < or >.')
    if (out.some((o) => o.name.toLowerCase() === r.name.toLowerCase())) fail(`"${r.name}" is in the list twice.`)
    out.push(r)
  }
  if (out.length > SUBS_MAX) fail(`At most ${SUBS_MAX} sub categories in a category.`)
  return out
}

// Every category in display order, with how many dishes use each. search: part of the name,
// searched in the database (Admin -> Categories reads it through GET /api/admin/menu-categories,
// debounced and abortable); empty = all.
export async function listMenuCategories(search = '') {
  return withAdmin(async (db): Promise<MenuCategoryRow[]> => {
    const all = await readMenuCategories(db) // also fills an empty list with the starting categories
    const filter = await smartSearch(db.collection('menu_categories'), search, ['name'])
    const [matched, counts] = await Promise.all([
      Object.keys(filter).length
        ? db.collection('menu_categories').find(filter, { projection: { _id: 1 } }).toArray().then((d) => new Set(d.map((x) => String(x._id))))
        : null,
      db.collection('menu_items').aggregate<{ _id: string; n: number }>([{ $group: { _id: '$category', n: { $sum: 1 } } }]).toArray(),
    ])
    const countOf = new Map(counts.map((c) => [String(c._id), c.n]))
    return all.filter((c) => !matched || matched.has(c.id)).map((c) => ({ ...c, dishes: countOf.get(c.name) ?? 0 }))
  })
}

async function uniqueCategoryName(db: Db, value: unknown, exceptId?: string) {
  const name = text(value, 'Category name', CATEGORY_NAME_MAX, true).replace(/\s+/g, ' ')
  if (/[<>]/.test(name)) fail('The name can not contain < or >.')
  const taken = (await readMenuCategories(db)).find((c) => c.name.toLowerCase() === name.toLowerCase() && c.id !== exceptId)
  if (taken) fail(`"${taken.name}" is already a category.`)
  return name
}

export async function addMenuCategory(name: string, subs: SubCategoryEdit[] = []) {
  return withAdmin(async (db) => {
    const clean = await uniqueCategoryName(db, name)
    const subNames = cleanSubs(subs).map((r) => r.name)
    const last = (await readMenuCategories(db)).at(-1)
    await db.collection<IdDoc>('menu_categories').insertOne({ _id: newId(), name: clean, sort: (last?.sort ?? -1) + 1, subs: subNames, created_at: new Date() })
    refreshSite(MENU_TAG)
  })
}

// Edit: the name and the sub categories. A new name moves its dishes and the offers that name it.
// A renamed sub category takes its dishes along; a removed one leaves its dishes in the category,
// with no sub category.
export async function saveMenuCategory(id: string, name: string, subs: SubCategoryEdit[]) {
  return withAdmin(async (db) => {
    const current = (await readMenuCategories(db)).find((c) => c.id === String(id))
    if (!current) fail('This category no longer exists. Please refresh.')
    const clean = await uniqueCategoryName(db, name, current.id)
    const rows = cleanSubs(subs).map((r) => ({ ...r, from: r.from && current.subs.includes(r.from) ? r.from : null }))
    const subNames = rows.map((r) => r.name)
    const dishes = db.collection('menu_items')
    await db.collection<IdDoc>('menu_categories').updateOne({ _id: current.id }, { $set: { name: clean, subs: subNames } })
    if (clean !== current.name) {
      await dishes.updateMany({ category: current.name }, { $set: { category: clean } })
      await db.collection('offers').updateMany({ categories: current.name }, { $set: { 'categories.$[c]': clean } }, { arrayFilters: [{ c: current.name }] })
    }
    // Renamed sub categories first (in two steps, so two that swap names don't mix their dishes),
    // then the dishes of removed ones lose theirs
    const renamed = rows.filter((r) => r.from && r.from !== r.name)
    const parked = (i: number) => `\u0000renaming:${current.id}:${i}`
    for (const [i, r] of renamed.entries()) await dishes.updateMany({ category: clean, subcategory: r.from }, { $set: { subcategory: parked(i) } })
    for (const [i, r] of renamed.entries()) await dishes.updateMany({ category: clean, subcategory: parked(i) }, { $set: { subcategory: r.name } })
    const kept = new Set(rows.map((r) => r.from).filter(Boolean))
    const removed = current.subs.filter((sub) => !kept.has(sub) && !subNames.includes(sub))
    if (removed.length) await dishes.updateMany({ category: clean, subcategory: { $in: removed } }, { $set: { subcategory: '' } })
    refreshSite(MENU_TAG)
  })
}

// Only an empty category can go (its dishes would vanish from the menu tabs)
export async function deleteMenuCategory(id: string) {
  return withAdmin(async (db) => {
    const current = (await readMenuCategories(db)).find((c) => c.id === String(id))
    if (!current) fail('This category no longer exists. Please refresh.')
    const used = await db.collection('menu_items').countDocuments({ category: current.name })
    if (used) fail(`${used} ${used === 1 ? 'dish is' : 'dishes are'} in "${current.name}". Move ${used === 1 ? 'it' : 'them'} to another category first.`)
    found(await db.collection<IdDoc>('menu_categories').deleteOne({ _id: current.id }))
    refreshSite(MENU_TAG)
  })
}

// Move a category one place up or down (the order of the menu tabs)
export async function moveMenuCategory(id: string, direction: 'up' | 'down') {
  return withAdmin(async (db) => {
    const list = await readMenuCategories(db)
    const i = list.findIndex((c) => c.id === String(id))
    if (i < 0) fail('This category no longer exists. Please refresh.')
    const j = direction === 'up' ? i - 1 : i + 1
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    // Renumber all, so old ties in sort can't keep two in place
    await db.collection<IdDoc>('menu_categories').bulkWrite(
      list.map((c, sort) => ({ updateOne: { filter: { _id: c.id }, update: { $set: { sort } } } }))
    )
    refreshSite(MENU_TAG)
  })
}

// ---------- Fish (Admin -> Fish): the fish on the fresh catch order form (/fresh-catch) ----------

// cleaning_charge: flat, added when the customer chooses "Unclean" (null = none);
// processing_charge: per kg, this fish's own, instead of the cooking style's (null = the style's, 0 = none)
// processing_min: the least that charge can be for this fish (null = no minimum)
export type FishInput = { name: string; cleaning_charge: number | null; processing_charge: number | null; processing_min: number | null; image_url: string }
export type FishRow = Plain<{ name: string; cleaning_charge?: number | null; processing_charge?: number | null; processing_min?: number | null; image_url: string; updated_at: string }>

export async function listFish() {
  return withAdmin(async (db) => {
    // Newest added first (the order form on /fresh-catch keeps its own A-Z order)
    const docs = await db.collection('fish_list').find({}).sort({ created_at: -1, _id: 1 }).toArray()
    return docs.map((d) => toPlain(d) as unknown as FishRow)
  })
}

export async function saveFish(id: string | null, input: FishInput) {
  return withAdmin(async (db) => {
    const row = {
      name: text(input?.name, 'Fish name', 120, true),
      cleaning_charge: chargeInput(input?.cleaning_charge, 'Cleaning charge'),
      processing_charge: chargeInput(input?.processing_charge, 'Processing charge'),
      processing_min: chargeInput(input?.processing_min, 'Minimum charge'),
      image_url: imageUrl(input?.image_url),
      updated_at: new Date(),
    }
    const fish = db.collection<IdDoc>('fish_list')
    if (id) found(await fish.updateOne({ _id: String(id) }, { $set: row }))
    else await fish.insertOne({ _id: newId(), ...row, created_at: new Date() })
    refreshSite(FISH_TAG)
  })
}

export async function deleteFish(id: string) {
  return withAdmin(async (db) => {
    found(await db.collection<IdDoc>('fish_list').deleteOne({ _id: String(id) }))
    refreshSite(FISH_TAG)
  })
}

// ---------- Cooking styles (Admin -> Fresh Catch -> Cooking Styles): Grilled, Tawa... on the Your Fish page ----------

// cuisine: Indian or Arabic (CATCH_STYLES); ingredients: a short note shown on the Your Fish page
// charge: the processing charge per kg of fish; style_charges: a separate charge for Indian and for Arabic, on top
// of it, added by the style the customer picks (src/lib/fresh-catch.ts, styleChargesFor)
export type CookingStyleInput = { name: string; description: string; image_url: string; charge: number | null; charge_min: number | null; style_charges: StyleCharges; cuisine: string; ingredients: string }
export type CookingStyleRow = Plain<{ name: string; description?: string; image_url: string; charge: number | null; charge_min?: number | null; style_charges?: StyleCharges | null; cuisine?: string; ingredients?: string; created_at: string }>

// Search ?q= (part of the name or the description): GET /api/admin/cooking-styles
export async function listCookingStyles(search = '') {
  return withAdmin(async (db) => {
    const styles = db.collection('cooking_styles')
    const docs = await styles.find(await smartSearch(styles, search, ['name', 'description', 'cuisine', 'ingredients'])).sort({ created_at: -1, _id: 1 }).toArray() // newest added first (the Your Fish page too)
    return docs.map((d) => toPlain(d) as unknown as CookingStyleRow)
  })
}

// A charge typed on the fish or cooking style form: empty = none; otherwise AED 0 to 10,000
function chargeInput(raw: unknown, field: string) {
  if (raw === null || raw === undefined || raw === '') return null
  const charge = Number(raw)
  if (!Number.isFinite(charge) || charge < 0 || charge > 10000) fail(`${field} must be a number from 0 to 10,000, or empty.`)
  return Math.round(charge * 100) / 100
}

export async function saveCookingStyle(id: string | null, input: CookingStyleInput) {
  return withAdmin(async (db) => {
    const charge = chargeInput(input?.charge, 'Processing charge')
    const styleCharges = Object.fromEntries(CATCH_STYLES.map((s) => [s, chargeInput(input?.style_charges?.[s], `${s} charge`)])) as StyleCharges
    if (!isCatchStyle(input?.cuisine)) fail(`Please choose the cooking style (${CATCH_STYLES.join(' or ')}).`)
    const row = {
      name: text(input?.name, 'Style name', 60, true),
      description: text(input?.description, 'Description', 300),
      cuisine: input.cuisine,
      ingredients: text(input?.ingredients, 'Ingredients', STYLE_INGREDIENTS_MAX),
      image_url: imageUrl(input?.image_url),
      charge,
      charge_min: chargeInput(input?.charge_min, 'Minimum charge'),
      style_charges: styleCharges,
      updated_at: new Date(),
    }
    const styles = db.collection<IdDoc>('cooking_styles')
    if (id) found(await styles.updateOne({ _id: String(id) }, { $set: row }))
    else await styles.insertOne({ _id: newId(), ...row, created_at: new Date() }) // new ones go first
    refreshSite(STYLES_TAG)
  })
}

export async function deleteCookingStyle(id: string) {
  return withAdmin(async (db) => {
    found(await db.collection<IdDoc>('cooking_styles').deleteOne({ _id: String(id) }))
    refreshSite(STYLES_TAG)
  })
}

// ---------- Offers ----------

export type OfferInput = {
  title: string
  description: string
  percent: number
  banner_url: string // homepage banner, wide ("" = none)
  banner_mobile_url: string // homepage banner for phones ("" = the wide one)
  scope: OfferScope
  categories: string[]
  item_ids: string[]
  start_day: string // "2026-11-01" in Dubai time, or "" = from now
  end_day: string // or "" = until switched off
  is_active: boolean
  send_whatsapp?: boolean // new offers only: send the banner to customers who agreed to offers
}

function day(value: unknown, field: string, edge: 'start' | 'end') {
  const s = text(value, field, 10)
  if (!s) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) fail(`${field} must be a date.`)
  return dubaiDay(s, edge)
}

export async function saveOffer(id: string | null, input: OfferInput) {
  return withAdmin(async (db) => {
    const percent = Number(input?.percent)
    if (!Number.isInteger(percent) || percent < 1 || percent > MAX_OFFER_PERCENT)
      fail(`Discount must be a whole number from 1 to ${MAX_OFFER_PERCENT} %.`)
    const scope = input?.scope
    if (scope === 'fish') fail('The fish itself is no longer charged, so it can\'t have an offer. Please choose dishes, categories or the whole menu.')
    if (!['all', 'categories', 'items'].includes(scope)) fail('Choose what the offer applies to.')
    const known = scope === 'categories' ? (await readMenuCategories(db)).map((c) => c.name) : []
    const categories = scope === 'categories' ? (Array.isArray(input.categories) ? input.categories : []).filter((c) => known.includes(c)) : []
    const picked = (Array.isArray(input?.item_ids) ? input.item_ids : []).map(String).slice(0, 200)
    const itemIds = scope === 'items' ? picked : []
    if (scope === 'categories' && !categories.length) fail('Choose at least one category.')
    if (scope === 'items' && !itemIds.length) fail('Choose at least one dish.')
    const startsAt = day(input?.start_day, 'Start date', 'start')
    const endsAt = day(input?.end_day, 'End date', 'end')
    if (!startsAt) fail('Please choose the start date.')
    if (!endsAt) fail('Please choose the end date.')
    if (endsAt < startsAt) fail('End date must be on or after the start date.')
    const bannerUrl = imageUrl(input?.banner_url)
    const bannerMobileUrl = imageUrl(input?.banner_mobile_url)

    const row = {
      title: text(input?.title, 'Title', 80, true),
      description: text(input?.description, 'Description', 300),
      percent,
      banner_url: bannerUrl,
      banner_mobile_url: bannerMobileUrl,
      scope,
      categories,
      item_ids: itemIds,
      starts_at: startsAt,
      ends_at: endsAt,
      is_active: !!input?.is_active,
      updated_at: new Date(),
    }

    const offers = db.collection<IdDoc>('offers')
    if (id) {
      found(await offers.updateOne({ _id: String(id) }, { $set: row }))
      refreshSite(MENU_TAG) // menu prices and the homepage banner read offers from cache
      return { whatsapp: null }
    }
    const offerId = newId()
    await offers.insertOne({ _id: offerId, ...row, created_at: new Date() })
    refreshSite(MENU_TAG)
    if (!input?.send_whatsapp) return { whatsapp: null }
    return {
      whatsapp: await broadcastOffer(db, {
        ...row,
        id: offerId,
        starts_at: startsAt?.toISOString() ?? null,
        ends_at: endsAt?.toISOString() ?? null,
      }),
    }
  })
}

export async function deleteOffer(id: string) {
  return withAdmin(async (db) => {
    found(await db.collection<IdDoc>('offers').deleteOne({ _id: String(id) }))
    refreshSite(MENU_TAG)
  })
}

export async function setOfferActive(id: string, isActive: boolean) {
  return withAdmin(async (db) => {
    found(
      await db
        .collection<IdDoc>('offers')
        .updateOne({ _id: String(id) }, { $set: { is_active: !!isActive, updated_at: new Date() } })
    )
    refreshSite(MENU_TAG)
  })
}

// ---------- Events (public at /events and /events/<slug>) ----------
// Live as soon as it is saved with "Show on website" ticked. Changing an event's address keeps the
// old one as a redirect.

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ')

function eventImage(value: unknown, field: string) {
  const s = text(value, field, 1000)
  if (s && !isEventImage(s)) fail(`${field}: please upload the image.`)
  return s
}

function eventPhotos(value: unknown): EventPhoto[] {
  const raw = Array.isArray(value) ? value : []
  if (raw.length > EVENT_LIMITS.photos) fail(`An event can have at most ${EVENT_LIMITS.photos} photos.`)
  return raw
    .map((p, i) => ({
      src: eventImage(p?.src, `Photo ${i + 1}`),
      alt: oneLine(text(p?.alt, `Photo ${i + 1} description`, EVENT_LIMITS.alt)),
    }))
    .filter((p) => p.src)
}

// An event's videos: uploaded to our Cloudinary, or a YouTube video (its id)
function eventVideos(value: unknown): EventVideo[] {
  const raw = Array.isArray(value) ? value : []
  if (raw.length > EVENT_LIMITS.videos) fail(`An event can have at most ${EVENT_LIMITS.videos} videos.`)
  return raw.map((v, i) => {
    const title = oneLine(text(v?.title, `Video ${i + 1} title`, EVENT_LIMITS.alt))
    const src = text(v?.src, `Video ${i + 1}`, 1000)
    if (v?.kind === 'upload' && isEventVideoUpload(src)) return { kind: 'upload' as const, src, title }
    if (v?.kind === 'youtube' && YOUTUBE_ID.test(src)) return { kind: 'youtube' as const, src, title }
    return fail(`Video ${i + 1}: please upload it again or check the YouTube link.`)
  })
}

// All events (hidden ones too), newest added first (the site orders them by event date).
// search: title, badge, web address, summary
export async function listEvents(search = '') {
  return withAdmin(async (db) => {
    const events = db.collection('events')
    const added = (e: { created_at: unknown }) => new Date(e.created_at as string).getTime() || 0
    return (await events.find(await smartSearch(events, search, ['title', 'tag', 'slug', 'description'])).toArray())
      .map(toEvent)
      .sort((a, b) => added(b) - added(a) || newestFirst(a, b))
  })
}

export async function saveEvent(id: string | null, input: SiteEventInput) {
  return withAdmin(async (db) => {
    day(input?.event_date, 'Date', 'start') // a real date, or empty
    const row = {
      title: oneLine(text(input?.title, 'Event name', EVENT_LIMITS.title, true)),
      slug: text(input?.slug, 'Web address', EVENT_LIMITS.slug, true).toLowerCase(),
      tag: oneLine(text(input?.tag, 'Badge', EVENT_LIMITS.tag)),
      event_date: text(input?.event_date, 'Date', 10),
      description: oneLine(text(input?.description, 'Short summary', EVENT_LIMITS.description, true)),
      body: text(input?.body, 'Content', EVENT_LIMITS.body).replace(/\r\n/g, '\n'),
      seo_title: oneLine(text(input?.seo_title, 'Google title', EVENT_LIMITS.seo_title)),
      cover_image: eventImage(input?.cover_image, 'Cover photo'),
      cover_alt: oneLine(text(input?.cover_alt, 'Cover description', EVENT_LIMITS.alt)),
      photos: eventPhotos(input?.photos),
      videos: eventVideos(input?.videos),
      is_active: !!input?.is_active,
    }
    if (!SLUG_RE.test(row.slug)) fail('Web address: use lowercase letters, numbers and dashes only (e.g. friday-lobster-night).')
    if (!row.cover_image) fail('Add a cover photo.')

    const events = db.collection<IdDoc>('events')
    await events.createIndex({ slug: 1 }, { unique: true })
    const clash = await events.findOne({ $or: [{ slug: row.slug }, { old_slugs: row.slug }], _id: { $ne: String(id ?? '') } })
    if (clash) fail('Another event already uses this web address. Choose a different one.')

    const now = new Date()
    if (id) {
      const before = await events.findOne({ _id: String(id) })
      if (!before) fail('This event no longer exists. Please refresh.')
      // The old address keeps working (redirects to the new one)
      const oldSlugs = new Set<string>((before.old_slugs as string[] | undefined) ?? [])
      if (before.slug !== row.slug) oldSlugs.add(String(before.slug))
      oldSlugs.delete(row.slug)
      found(await events.updateOne({ _id: String(id) }, { $set: { ...row, old_slugs: [...oldSlugs], updated_at: now } }))
    } else {
      await events.insertOne({ _id: newId(), ...row, old_slugs: [], created_at: now, updated_at: now })
    }
    refreshSite(EVENTS_TAG)
  })
}

// SEO Studio -> Events: the SEO specialist sees every event and changes only its videos
export type EventVideoRow = { id: string; title: string; slug: string; is_active: boolean; videos: EventVideo[] }
export async function listEventVideos() {
  return withAdmin<EventVideoRow[]>(async (db) =>
    (await db.collection('events').find({}).toArray())
      .map(toEvent)
      .sort(newestFirst)
      .map((e) => ({ id: e.id, title: e.title, slug: e.slug, is_active: e.is_active, videos: e.videos }))
  , 'seo')
}

export async function saveEventVideos(id: string, videos: EventVideo[]) {
  return withAdmin(async (db) => {
    found(await db.collection<IdDoc>('events').updateOne({ _id: String(id) }, { $set: { videos: eventVideos(videos), updated_at: new Date() } }))
    refreshSite(EVENTS_TAG)
  }, 'seo')
}

export async function setEventActive(id: string, isActive: boolean) {
  return withAdmin(async (db) => {
    found(
      await db
        .collection<IdDoc>('events')
        .updateOne({ _id: String(id) }, { $set: { is_active: !!isActive, updated_at: new Date() } })
    )
    refreshSite(EVENTS_TAG)
  })
}

export async function deleteEvent(id: string) {
  return withAdmin(async (db) => {
    found(await db.collection<IdDoc>('events').deleteOne({ _id: String(id) }))
    refreshSite(EVENTS_TAG)
  })
}

// ---------- Delivery apps (the navbar's "Delivery" menu) ----------

// Every app, hidden ones too, in the menu's order (the defaults until the list is first saved)
export async function listDeliveryApps() {
  return withAdmin(async (db) => savedApps(await db.collection<DeliverySettings>('site_settings').findOne({ _id: DELIVERY_DOC })))
}

// Search (GET /api/admin/delivery-apps?q=): the names of the apps whose name or link matches
// (src/lib/search-match.ts), null for no search. The page keeps the list it edits and shows these.
export async function searchDeliveryApps(search = '') {
  return withAdmin(async (db) => {
    if (!cleanSearch(search)) return null
    const apps = savedApps(await db.collection<DeliverySettings>('site_settings').findOne({ _id: DELIVERY_DOC }))
    return searchList(apps, search, (a) => [a.name, a.url]).items.map((a) => a.name)
  })
}

// The whole list, in this order
export async function saveDeliveryApps(input: DeliveryApp[]) {
  return withAdmin(async (db) => {
    if (!Array.isArray(input)) fail('Nothing to save.')
    if (input.length > DELIVERY_LIMITS.apps) fail(`At most ${DELIVERY_LIMITS.apps} apps.`)
    const apps = input.map((a, i) => {
      const app: DeliveryApp = {
        name: oneLine(String(a?.name ?? '').trim()),
        url: String(a?.url ?? '').trim(),
        color: String(a?.color ?? '').trim().toUpperCase(),
        visible: a?.visible !== false,
      }
      const problem = deliveryAppProblem(app, i + 1)
      if (problem) fail(problem)
      return app
    })
    await db
      .collection<DeliverySettings>('site_settings')
      .updateOne({ _id: DELIVERY_DOC }, { $set: { apps, updated_at: new Date() } }, { upsert: true })
    refreshSite(DELIVERY_TAG)
    return apps
  })
}

// ---------- Orders ----------

// Only once the kitchen has finished it (a chef pressed Complete on the kitchen screen)
export async function completeOrder(id: string) {
  return withDesk(async (db) => {
    const ticket = await kitchenTickets(db).findOne({ _id: String(id) }, { projection: { status: 1 } })
    if (ticket?.status !== 'done') fail('The kitchen has not finished this order yet. Complete Order shows once the chef presses Complete.')
    found(await db.collection<IdDoc>('orders').updateOne({ _id: String(id), status: 'pending' }, { $set: { status: 'completed', completed_at: new Date() } }))
  })
}

// A pending order the customer or staff called off: it leaves the kitchen screen and the revenue, and
// the delivery or booking it came from is cancelled with it (src/lib/order-links.ts)
// reason (optional): told to the customer on WhatsApp with the cancellation
export async function cancelOrder(id: string, reason?: string) {
  return withDesk<BookingStatusResult>(async (db) => {
    const why = cancelReasonText(reason)
    const res = await cancelOrderAndParent(db, String(id), why)
    if (!res.ok) fail(res.error)
    const { order: before, parent } = res
    const dishes = ((before.items ?? []) as { name: string; quantity: number }[]).map((i) => `${i.quantity} x ${i.name}`).join(', ')
    const where =
      before.source === 'delivery' ? `your ${orderWords(parent?.doc).order}` : before.source === 'booking' ? 'your pre-ordered dishes' : before.table && before.table !== 'Takeaway' ? `your order at ${tableLabel(String(before.table))}` : 'your order'
    // One message for both. A booking: the guest must hear that the table is cancelled, not only the food
    if (parent?.collection === 'bookings') {
      const b = parent.doc
      const when = b.date && b.time ? ` for ${formatDate(visitDate(String(b.date), String(b.time)))} at ${formatTime(String(b.time))}` : ''
      return sendCancellation(db, 'bookings', b._id, b, `your table booking${when}${dishes ? `, with your pre-ordered dishes (${dishes}),` : ''}`, why)
    }
    return sendCancellation(db, parent?.collection ?? 'orders', parent ? parent.doc._id : String(before._id), before, `${where}${dishes ? ` (${dishes})` : ''}`, why)
  })
}

// Removes one order for good, once it is completed or cancelled (a pending one is still being cooked)
export async function deleteOrder(id: string) {
  return withAdmin(async (db) => {
    const res = await db.collection<IdDoc>('orders').deleteOne({ _id: String(id), status: { $in: ['completed', 'cancelled'] } })
    if (!res.deletedCount) fail('Only completed or cancelled orders can be deleted. Refresh the list and try again.')
    await kitchenTickets(db).deleteOne({ _id: String(id), status: { $in: ['done', 'cancelled'] } })
  })
}

// The food of a delivery, take away or booking is left alone: the customer has its confirmation, so it
// goes only by cancelling it (which tells them). kept = how many of those are still pending
export async function clearPendingOrders() {
  return withAdmin(async (db) => {
    const orders = db.collection<IdDoc>('orders')
    const pending = await orders.find({ status: 'pending' }, { projection: { _id: 1, source: 1 } }).toArray()
    const ids = pending.filter((o) => o.source !== 'delivery' && o.source !== 'booking').map((o) => o._id)
    await orders.deleteMany({ _id: { $in: ids }, status: 'pending' })
    await cancelKitchen(db, { _id: { $in: ids } })
    return { cleared: ids.length, kept: pending.length - ids.length }
  })
}

// ---------- Kitchen (the kitchen screen, /kitchen; src/lib/kitchen.ts) ----------

// "Move to kitchen" on a dashboard order (a table's order from the menu; confirmed deliveries and
// booking pre-orders go there by themselves when confirmed, see queueInKitchen)
export async function moveToKitchen(id: string) {
  return withDesk(async (db) => {
    const res = await queueInKitchen(db, String(id))
    if (res === 'missing') fail('This order no longer exists. Please refresh.')
    if (res === 'not-pending') fail('Only a pending order can go to the kitchen.')
    if (res === 'already') fail('This order is already in the kitchen.')
  })
}

// Puts an order on the kitchen screen, waiting for a chef. Once: an order already there stays as it
// is; a cancelled one (e.g. its booking was cancelled, then confirmed again) goes back to waiting.
async function queueInKitchen(db: Db, id: string): Promise<'queued' | 'already' | 'missing' | 'not-pending'> {
  const order = await db.collection<IdDoc>('orders').findOne({ _id: id })
  if (!order) return 'missing'
  if (order.status !== 'pending') return 'not-pending'
  const tickets = kitchenTickets(db)
  const existing = await tickets.findOne({ _id: id }, { projection: { status: 1 } })
  if (existing && existing.status !== 'cancelled') return 'already'
  const items = (order.items ?? []) as ({ name: string; quantity: number } & DishChoices)[]
  const images = await dishImages(db, items.map((i) => i.name))
  const at = (v: unknown) => (v ? new Date(v as string) : null)
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
  await tickets.replaceOne(
    { _id: id },
    {
      order_id: id,
      booking_id: str(order.booking_id),
      delivery_id: str(order.delivery_id),
      source: order.source === 'booking' || order.source === 'delivery' ? order.source : null,
      table: String(order.table ?? ''),
      name: str(order.name),
      location: str(order.location),
      items: withImages(items.map((i) => ({ name: i.name, quantity: i.quantity, ...savedChoices(i) })), images),
      cooking_minutes: typeof order.cooking_minutes === 'number' ? order.cooking_minutes : null,
      ready_at: at(order.ready_at),
      cook_at: at(order.cook_at),
      booking_date: str(order.booking_date),
      booking_time: str(order.booking_time),
      status: 'waiting',
      chef: null,
      sent_at: new Date(),
      started_at: null,
      completed_at: null,
      customer_notified_at: null,
      in_kitchen_notified_at: null,
    },
    { upsert: true }
  )
  return 'queued'
}

// Where a message about an order goes: the number on the order, or for one the desk took at a table
// (which has none) the number of the booking it is filed under
async function orderPhone(db: Db, order: IdDoc | null) {
  if (order && !order.phone && order.booking_id) {
    const b = await db.collection<IdDoc>('bookings').findOne({ _id: String(order.booking_id) }, { projection: { phone: 1 } })
    return whatsappDigits(String(b?.phone ?? ''))
  }
  return whatsappDigits(String(order?.phone ?? ''))
}

// "Tell the customer": a WhatsApp message that the chef has started on their order. Only once a
// chef has pressed Start (the button is off until then), and once.
// minutes: how long until it is ready (the admin picks it from the list); note: a short note for the
// customer. Both go in the message.
export async function notifyCookingStarted(id: string, minutes?: number, note?: string) {
  return withDesk(async (db) => {
    if (minutes !== undefined && !isCookingTime(minutes)) fail('Please choose the time.')
    const extraNote = customerNoteText(note)
    const ticket = await kitchenTickets(db).findOne({ _id: String(id) })
    if (!ticket || (ticket.status !== 'cooking' && ticket.status !== 'done')) fail('The kitchen has not started this order yet.')
    // Sent before: it can go again (e.g. it did not arrive)
    const order = await db.collection<IdDoc>('orders').findOne({ _id: String(id) }, { projection: { name: 1, phone: 1, source: 1, delivery_id: 1, booking_id: 1 } })
    const phone = await orderPhone(db, order)
    if (phone.length < 8) fail('This order has no WhatsApp number.')
    if (!whatsappChatReady()) fail("Sending from Boat's WhatsApp number isn't set up yet.")
    const from = order?.source === 'delivery' ? await db.collection<IdDoc>('deliveries').findOne({ _id: String(order.delivery_id) }, { projection: { takeaway: 1, fresh_catch: 1 } }) : null
    const dishes = ticket.items.map((i) => `${i.quantity} x ${dishWithChoices(i)}`).join(', ')
    const ready = minutes ? ` It will be ready in about ${cookingLabel(minutes)}` : ''
    const soon =
      order?.source === 'delivery'
        ? orderWords(from).cooking(minutes ? cookingLabel(minutes) : '')
        : ready ? `${ready}.` : ''
    const noted = extraNote ? `\n\nNote from Boat: ${extraNote}` : ''
    const hello = order?.name ? `Dear ${order.name},` : 'Dear guest,'
    // A table booking's pre-order: worded for the visit (same step as a delivery, its own words)
    const visit = ticket.booking_date ? ` for your visit on ${ticket.booking_date}${ticket.booking_time ? ` at ${ticket.booking_time}` : ''}` : ' for your visit'
    const message =
      order?.source === 'booking'
        ? `${hello}\n\nWe are pleased to let you know that our chef has started preparing your pre-ordered dishes (${dishes})${visit}.${ready ? `${ready}, so everything is fresh when you arrive.` : ' They will be fresh and ready when you arrive.'}${noted}\n\nWe look forward to welcoming you. If you need anything, please feel free to reply to this message.\n\n${SIGN_OFF}`
        : `${hello}\n\nWe are pleased to let you know that our chef has started preparing your order (${dishes}).${soon}${noted}\n\nThank you for your patience. If you need anything, please feel free to reply to this message.\n\n${SIGN_OFF}`
    const sent = await sendText(phone, message)
    if (!sent.ok) fail(`WhatsApp message not sent: ${sent.error}`)
    await kitchenTickets(db).updateOne({ _id: String(id) }, { $set: { customer_notified_at: new Date() } })
  })
}

// The same from Admin -> Table Booking, for a booking's pre-order (its kitchen record is "booking-<id>")
export async function notifyBookingCooking(bookingId: string, minutes?: number, note?: string) {
  return notifyCookingStarted(`booking-${String(bookingId)}`, minutes, note)
}

// "Send: table ready" (Admin -> Table Booking), the booking's last step (like a delivery's "on its
// way"): the table is ready for the guests, and the pre-ordered food too. With a pre-order only once
// the kitchen has finished it. A short note can go with it. Can be sent again.
export async function notifyBookingReady(bookingId: string, note?: string) {
  return withDesk(async (db) => {
    const extraNote = customerNoteText(note)
    const b = await db.collection<IdDoc>('bookings').findOne({ _id: String(bookingId) })
    if (!b) fail('This booking no longer exists. Please refresh.')
    if (b.status !== 'confirmed') fail('Confirm the booking first.')
    const items = ((b.items ?? []) as PreorderItem[]).filter((i) => i.quantity > 0)
    if (items.length) {
      const ticket = await kitchenTickets(db).findOne({ _id: `booking-${b._id}` }, { projection: { status: 1 } })
      if (ticket?.status !== 'done') fail('The kitchen has not finished the pre-ordered dishes yet.')
    }
    const phone = whatsappDigits(String(b.phone ?? ''))
    if (phone.length < 8) fail('This booking has no WhatsApp number.')
    if (!whatsappChatReady()) fail("Sending from Boat's WhatsApp number isn't set up yet.")
    const hello = b.name ? `Dear ${b.name},` : 'Dear guest,'
    const table = b.table && b.table !== ANY_TABLE ? ` (${tableLabel(String(b.table))})` : ''
    const when = `${formatDate(visitDate(String(b.date), String(b.time)))} at ${formatTime(String(b.time))}`
    const food = items.length ? ' and your pre-ordered dishes are freshly prepared' : ''
    const noted = extraNote ? `\n\nNote from Boat: ${extraNote}` : ''
    const message = `${hello}\n\nYour table${table} is ready${food}. We look forward to welcoming you on ${when}.${noted}\n\nShould you need any help, please contact us on the numbers below.\n\n${SIGN_OFF}`
    const sent = await sendText(phone, message)
    if (!sent.ok) fail(`WhatsApp message not sent: ${sent.error}`)
    await db.collection<IdDoc>('bookings').updateOne({ _id: b._id }, { $set: { ready_notified_at: new Date() } })
  })
}

// "Send: visit complete" (Admin -> Table Booking), the booking's very last step, after the table-ready
// message: thanks the guests for dining with us, with a short note and the Google review link
// (SEO Studio -> Footer -> Review Us link). Can be sent again.
export async function notifyBookingComplete(bookingId: string, note?: string) {
  return withDesk(async (db) => {
    const extraNote = customerNoteText(note)
    const b = await db.collection<IdDoc>('bookings').findOne({ _id: String(bookingId) })
    if (!b) fail('This booking no longer exists. Please refresh.')
    if (b.status !== 'confirmed' && b.status !== 'completed') fail('Confirm the booking first.')
    if (!b.ready_notified_at) fail('Send the table-ready message first.')
    const phone = whatsappDigits(String(b.phone ?? ''))
    if (phone.length < 8) fail('This booking has no WhatsApp number.')
    if (!whatsappChatReady()) fail("Sending from Boat's WhatsApp number isn't set up yet.")
    const hello = b.name ? `Dear ${b.name},` : 'Dear guest,'
    const review = (await getSiteContent()).footer?.fields?.review_url?.trim()
    const reviewLine = review ? `

If you enjoyed your visit, we would be truly grateful for a short review:
${review}` : ''
    const noted = extraNote ? `

Note from Boat: ${extraNote}` : ''
    const message = `${hello}

Thank you for dining with us at Boat Seafood Restaurant. It was a pleasure to welcome you, and we hope you enjoyed your meal and your time with us.${noted}${reviewLine}

We look forward to seeing you again soon. Should you need anything, please contact us on the numbers below.

${SIGN_OFF}`
    const sent = await sendText(phone, message)
    if (!sent.ok) fail(`WhatsApp message not sent: ${sent.error}`)
    // The visit is over: the booking is completed and the tables it reserved are free again, so the
    // next booking can take them (a resend of this message leaves it completed)
    await db.collection<IdDoc>('bookings').updateOne({ _id: b._id }, { $set: { complete_notified_at: new Date(), status: 'completed' } })
    await releaseTables(db, String(b._id))
    await completeServedOrders(db, { booking_id: String(b._id) }) // their food counts as revenue now
  })
}

// The same from Admin -> Delivery (the delivery's kitchen record is "delivery-<id>")
export async function notifyDeliveryCooking(deliveryId: string, minutes?: number, note?: string) {
  return notifyCookingStarted(`delivery-${String(deliveryId)}`, minutes, note)
}

// "Send: in the kitchen" (Admin and Reception): the order has reached the kitchen and cooking will
// start shortly. This is the step right after the weight taker confirms a weighed fresh catch, or
// after the desk sends an order on, so the guest hears from us then and not only once a chef presses
// Start ("Send: cooking started" is the next message). Can be sent again.
export async function notifySentToKitchen(id: string, note?: string) {
  return withDesk(async (db) => {
    const extraNote = customerNoteText(note)
    const ticket = await kitchenTickets(db).findOne({ _id: String(id) })
    if (!ticket || ticket.status === 'cancelled') fail('This order has not gone to the kitchen yet.')
    const order = await db.collection<IdDoc>('orders').findOne({ _id: String(id) }, { projection: { name: 1, phone: 1, source: 1, booking_id: 1 } })
    const phone = await orderPhone(db, order)
    if (phone.length < 8) fail('This order has no WhatsApp number.')
    if (!whatsappChatReady()) fail("Sending from Boat's WhatsApp number isn't set up yet.")
    const dishes = ticket.items.map((i) => `${i.quantity} x ${dishWithChoices(i)}`).join(', ')
    const noted = extraNote ? `\n\nNote from Boat: ${extraNote}` : ''
    const hello = order?.name ? `Dear ${order.name},` : 'Dear guest,'
    // A table booking's pre-order: worded for the visit, like the other booking messages
    const visit = ticket.booking_date ? ` for your visit on ${ticket.booking_date}${ticket.booking_time ? ` at ${ticket.booking_time}` : ''}` : ' for your visit'
    const message =
      order?.source === 'booking'
        ? `${hello}\n\nYour order is confirmed, and your pre-ordered dishes (${dishes}) have gone to our kitchen${visit}. Our chefs will start preparing them shortly, and we will let you know as soon as the cooking begins.${noted}\n\nWe look forward to welcoming you. If you need anything, please feel free to reply to this message.\n\n${SIGN_OFF}`
        : `${hello}\n\nYour order is confirmed and has gone to our kitchen (${dishes}). Our chefs will start preparing it shortly, and we will let you know as soon as the cooking begins.${noted}\n\nThank you for choosing Boat Seafood Restaurant. If you need anything, please feel free to reply to this message.\n\n${SIGN_OFF}`
    const sent = await sendText(phone, message)
    if (!sent.ok) fail(`WhatsApp message not sent: ${sent.error}`)
    await kitchenTickets(db).updateOne({ _id: String(id) }, { $set: { in_kitchen_notified_at: new Date() } })
  })
}

// The same from Admin/Reception -> Table Booking (the booking's kitchen record is "booking-<id>")
export async function notifyBookingInKitchen(bookingId: string, note?: string) {
  return notifySentToKitchen(`booking-${String(bookingId)}`, note)
}

// The same from Admin/Reception -> Delivery and -> Take Away
export async function notifyDeliveryInKitchen(deliveryId: string, note?: string) {
  return notifySentToKitchen(`delivery-${String(deliveryId)}`, note)
}

// "Send: on its way" (Admin -> Delivery), once the kitchen has finished it: the order is ready and
// coming, arriving in about `minutes` (the admin reads the drive with traffic off the route map), with
// a short note. Can be sent again. A take away is told it is ready to collect instead
// ("Send: ready to collect"): nobody drives, so minutes is not used.
export async function notifyDeliveryOnTheWay(deliveryId: string, minutes: number, note?: string) {
  return withDesk(async (db) => {
    const extraNote = customerNoteText(note)
    const id = `delivery-${String(deliveryId)}`
    const ticket = await kitchenTickets(db).findOne({ _id: id })
    if (!ticket || ticket.status !== 'done') fail('The kitchen has not finished this order yet.')
    const d = await db.collection<IdDoc>('deliveries').findOne({ _id: String(deliveryId) }, { projection: { name: 1, phone: 1, takeaway: 1, fresh_catch: 1 } })
    if (!d) fail('This delivery no longer exists. Please refresh.')
    const words = orderWords(d)
    if (!words.collected && !isCookingTime(minutes)) fail('Please choose when it arrives.')
    const phone = whatsappDigits(String(d.phone ?? ''))
    if (phone.length < 8) fail('This delivery has no WhatsApp number.')
    if (!whatsappChatReady()) fail("Sending from Boat's WhatsApp number isn't set up yet.")
    const hello = d.name ? `Dear ${d.name},` : 'Dear guest,'
    const noted = extraNote ? `\n\nNote from Boat: ${extraNote}` : ''
    const message = `${hello}\n\nGood news: ${words.ready(cookingLabel(minutes))}${noted}\n\nThank you for choosing Boat Seafood Restaurant. If you need anything, please feel free to reply to this message.\n\n${SIGN_OFF}`
    const sent = await sendText(phone, message)
    if (!sent.ok) fail(`WhatsApp message not sent: ${sent.error}`)
    await kitchenTickets(db).updateOne({ _id: id }, { $set: { ready_notified_at: new Date() } })
  })
}

// "Send: delivered" (Admin -> Delivery), the delivery's very last step, after the on-its-way
// message: thanks the customer for ordering, with a short note and the Google review link
// (SEO Studio -> Footer -> Review Us link). Can be sent again.
export async function notifyDeliveryComplete(deliveryId: string, note?: string) {
  return withDesk(async (db) => {
    const extraNote = customerNoteText(note)
    const ticket = await kitchenTickets(db).findOne({ _id: `delivery-${String(deliveryId)}` }, { projection: { ready_notified_at: 1 } })
    const d = await db.collection<IdDoc>('deliveries').findOne({ _id: String(deliveryId) }, { projection: { name: 1, phone: 1, status: 1, takeaway: 1, fresh_catch: 1 } })
    if (!d) fail('This delivery no longer exists. Please refresh.')
    const words = orderWords(d)
    if (!ticket?.ready_notified_at) fail(words.collected ? 'Send the ready-to-collect message first.' : 'Send the on-its-way message first.')
    if (d.status !== 'confirmed') fail('Confirm the delivery first.')
    const phone = whatsappDigits(String(d.phone ?? ''))
    if (phone.length < 8) fail('This delivery has no WhatsApp number.')
    if (!whatsappChatReady()) fail("Sending from Boat's WhatsApp number isn't set up yet.")
    const hello = d.name ? `Dear ${d.name},` : 'Dear guest,'
    const review = (await getSiteContent()).footer?.fields?.review_url?.trim()
    const reviewLine = review ? `

If you enjoyed your meal, we would be truly grateful for a short review:
${review}` : ''
    const noted = extraNote ? `

Note from Boat: ${extraNote}` : ''
    const message = `${hello}

${words.done}${noted}${reviewLine}

We look forward to serving you again soon. Should you need anything, please contact us on the numbers below.

${SIGN_OFF}`
    const sent = await sendText(phone, message)
    if (!sent.ok) fail(`WhatsApp message not sent: ${sent.error}`)
    await db.collection<IdDoc>('deliveries').updateOne({ _id: d._id }, { $set: { complete_notified_at: new Date() } })
    await completeServedOrders(db, { delivery_id: String(d._id) }) // its food counts as revenue now
  })
}

// The chefs the kitchen picks from when starting an order, by name. search: part of a name,
// searched in the database (Admin -> Chefs reads it through GET /api/admin/chefs, debounced and
// abortable); empty = all.
export async function listChefs(search = '') {
  return withAdmin(async (db) => {
    const chefs = kitchenChefs(db)
    return (await chefs.find((await smartSearch(chefs, search, ['name'])) as Record<string, unknown>).sort({ name: 1 }).toArray()).map((c): Chef => ({ id: c._id, name: c.name }))
  })
}

export async function addChef(name: string) {
  return withAdmin(async (db) => {
    const clean = text(name, 'Chef name', CHEF_NAME_MAX, true).replace(/\s+/g, ' ')
    const chefs = kitchenChefs(db)
    const all = await chefs.find({}, { projection: { name: 1 } }).toArray()
    if (all.some((c) => c.name.toLowerCase() === clean.toLowerCase())) fail('A chef with this name is already listed.')
    await chefs.insertOne({ _id: newId(), name: clean, created_at: new Date() })
  })
}

// Edit a chef's name (orders they already took keep the name they had then)
export async function renameChef(id: string, name: string) {
  return withAdmin(async (db) => {
    const clean = text(name, 'Chef name', CHEF_NAME_MAX, true).replace(/\s+/g, ' ')
    if (/[<>]/.test(clean)) fail('The name can not contain < or >.')
    const chefs = kitchenChefs(db)
    const all = await chefs.find({}, { projection: { name: 1 } }).toArray()
    if (all.some((c) => c._id !== String(id) && c.name.toLowerCase() === clean.toLowerCase())) fail('A chef with this name is already listed.')
    found(await chefs.updateOne({ _id: String(id) }, { $set: { name: clean } }))
  })
}

// Orders a chef already took keep the name
export async function removeChef(id: string) {
  return withAdmin(async (db) => {
    found(await kitchenChefs(db).deleteOne({ _id: String(id) }))
  })
}


// ---------- SEO Studio: draft saves + publish ----------
// Saves only write to the database (the site keeps showing its cached values). publishSite()
// is the "event" that expires the cache tags, so every page reads the latest values again.

async function markChanged(db: Db) {
  await db.collection<IdDoc<number>>('site_publish').updateOne({ _id: 1 }, { $set: { changed_at: new Date() } }, { upsert: true })
}

export async function publishSite() {
  return withAdmin(async (db) => {
    const now = new Date()
    await db.collection<IdDoc<number>>('site_publish').updateOne({ _id: 1 }, { $set: { published_at: now } }, { upsert: true })
    const publishedAt = now.toISOString()
    refreshSite(SEO_TAG, CONTENT_TAG)
    return { publishedAt }
  }, 'seo')
}

export type SeoPageInput = {
  title: string
  description: string
  og_image: string
  noindex: boolean
}

export async function saveSeoPage(path: string, input: SeoPageInput) {
  return withAdmin(async (db) => {
    if (!SEO_PAGES.some((p) => p.path === path)) fail('Unknown page.')
    const row = {
      title: text(input?.title, 'Title', 120),
      description: text(input?.description, 'Description', 320),
      og_image: imageUrl(input?.og_image),
      noindex: !!input?.noindex,
      updated_at: new Date(),
    }
    await db.collection<IdDoc>('seo_pages').updateOne({ _id: path }, { $set: row }, { upsert: true })
    await markChanged(db)
  }, 'seo')
}

export async function saveBusinessInfo(input: BusinessInfo) {
  return withAdmin(async (db) => {
    const row: Record<string, string> = {}
    for (const key of Object.keys(DEFAULT_BUSINESS) as (keyof BusinessInfo)[]) {
      row[key] = text(input?.[key], key.replace(/_/g, ' '), 300)
    }
    for (const key of ['site_url', 'instagram', 'facebook', 'tiktok', 'youtube'] as const) {
      if (row[key] && !String(row[key]).startsWith('https://')) fail(`${key.replace(/_/g, ' ')} must start with https://`)
    }
    for (const key of ['opens', 'closes'] as const) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(row[key]))) fail(`${key} must be a time like 12:00`)
    }
    for (const key of ['latitude', 'longitude'] as const) {
      if (row[key] && !Number.isFinite(Number(row[key]))) fail(`${key} must be a number`)
    }
    row.default_og_image = imageUrl(input?.default_og_image)
    await db
      .collection<IdDoc<number>>('business_info')
      .updateOne({ _id: 1 }, { $set: { ...row, updated_at: new Date() } }, { upsert: true })
    await markChanged(db)
  }, 'seo')
}

// ---------- Page content ----------

const CONTENT_MAX: Record<FieldType, number> = { text: 200, textarea: 2000, image: 1000, link: 1000, alt: 250, heading: 10 }
const LINK_PREFIXES = ['/', '#', 'https://', 'tel:', 'mailto:']

function contentValue(value: unknown, label: string, type: FieldType) {
  // Keep new lines (they become line breaks on the site); trim spaces only
  const s = typeof value === 'string' ? value.replace(/\r\n/g, '\n').replace(/^[ \t]+|[ \t]+$/g, '') : ''
  if (s.length > CONTENT_MAX[type]) fail(`${label} is too long (max ${CONTENT_MAX[type]} characters).`)
  if (type === 'image') return imageUrl(s)
  if (type === 'heading') return formatHeadingStyle(parseHeadingStyle(s)) // unknown tags / sizes are dropped
  if (type === 'link' && s && !LINK_PREFIXES.some((p) => s.startsWith(p)))
    fail(`${label} must start with /, https://, tel: or mailto:`)
  if (type === 'alt' && s.includes('\n')) fail(`${label} must be a single line.`)
  return s
}

export async function saveContentSection(sectionId: string, input: SectionData) {
  return withAdmin(async (db) => {
    const def = getSectionDef(sectionId)
    if (!def) fail('Unknown section.')

    const fields = Object.fromEntries(
      def.fields.map((f) => [f.key, contentValue(input?.fields?.[f.key], f.label, f.type)])
    )
    const rawItems = def.list && Array.isArray(input?.items) ? input.items : []
    if (def.list && rawItems.length > def.list.max) fail(`At most ${def.list.max} ${def.list.label.toLowerCase()}.`)
    const items = rawItems.map((item, i) =>
      Object.fromEntries(
        def.list!.fields.map((f) => [f.key, contentValue(item?.[f.key], `${def.list!.itemLabel} ${i + 1} ${f.label}`, f.type)])
      )
    )

    await db
      .collection<IdDoc>('site_content')
      .updateOne({ _id: sectionId }, { $set: { data: { fields, items }, updated_at: new Date() } }, { upsert: true })
    await markChanged(db)
  }, 'seo')
}

export async function resetContentSection(sectionId: string) {
  return withAdmin(async (db) => {
    if (!getSectionDef(sectionId)) fail('Unknown section.')
    await db.collection<IdDoc>('site_content').deleteOne({ _id: sectionId })
    await markChanged(db)
  }, 'seo')
}

// ---------- Blog posts (SEO Studio -> Blog, public at /blog) ----------
// A post is live as soon as it is saved with status "published" (no Confirm & Publish needed);
// drafts never reach the site. Changing a published post's address keeps the old one as a redirect.

function blogLink(value: unknown, field: string) {
  const s = text(value, field, BLOG_LIMITS.url)
  if (s && !/^(https?:\/\/|\/|mailto:|tel:)/.test(s)) fail(`${field} must start with https://, / , mailto: or tel:`)
  return s
}

function blogBlocks(value: unknown): BlogBlock[] {
  const raw = Array.isArray(value) ? value : []
  if (raw.length > BLOG_LIMITS.blocks) fail(`A post can have at most ${BLOG_LIMITS.blocks} blocks.`)
  return raw.map((b, i): BlogBlock => {
    const n = `Block ${i + 1}`
    switch (b?.type) {
      case 'heading':
        return {
          type: 'heading',
          text: text(b.text, `${n} heading`, BLOG_LIMITS.heading),
          ...(isBlogLevel(b.level) && { level: b.level }),
          ...(isHeadingTag(b.size) && { size: b.size }),
        }
      case 'paragraph': {
        const s = typeof b.text === 'string' ? b.text.replace(/\r\n/g, '\n').trim() : ''
        if (s.length > BLOG_LIMITS.paragraph) fail(`${n} text is too long (max ${BLOG_LIMITS.paragraph} characters).`)
        return { type: 'paragraph', text: s, ...(isHeadingTag(b.size) && { size: b.size }) }
      }
      case 'image':
        return {
          type: 'image',
          src: imageUrl(b.src),
          alt: text(b.alt, `${n} alt text`, BLOG_LIMITS.alt).replace(/\s*\n\s*/g, ' '),
          caption: text(b.caption, `${n} caption`, BLOG_LIMITS.caption),
        }
      case 'link':
        return { type: 'link', label: text(b.label, `${n} link text`, BLOG_LIMITS.label), url: blogLink(b.url, `${n} link`), nofollow: !!b.nofollow }
      default:
        fail(`${n} has an unknown type.`)
    }
  })
}

export async function listBlogPosts() {
  return withAdmin(async (db) => {
    const docs = await db.collection('blog_posts').find().sort({ updated_at: -1, _id: 1 }).toArray()
    return docs.map(toPost)
  }, 'seo')
}

export async function getBlogPost(id: string) {
  return withAdmin(async (db) => {
    const doc = await db.collection<IdDoc>('blog_posts').findOne({ _id: String(id) })
    if (!doc) fail('This post no longer exists. Please refresh.')
    return toPost(doc)
  }, 'seo')
}

export async function saveBlogPost(id: string | null, input: BlogPostInput) {
  return withAdmin(async (db) => {
    const row = {
      title: text(input?.title, 'Title', BLOG_LIMITS.title, true),
      slug: text(input?.slug, 'Web address', BLOG_LIMITS.slug, true).toLowerCase(),
      seo_title: text(input?.seo_title, 'Google title', BLOG_LIMITS.seo_title),
      description: text(input?.description, 'Google description', BLOG_LIMITS.description),
      cover_image: imageUrl(input?.cover_image),
      cover_alt: text(input?.cover_alt, 'Cover alt text', BLOG_LIMITS.alt).replace(/\s*\n\s*/g, ' '),
      blocks: blogBlocks(input?.blocks),
      status: (input?.status === 'published' ? 'published' : 'draft') as BlogStatus,
      noindex: !!input?.noindex,
    }
    if (!SLUG_RE.test(row.slug)) fail('Web address: use lowercase letters, numbers and dashes only (e.g. fresh-hammour-guide).')
    if (row.status === 'published') {
      const problems = publishProblems(row)
      if (problems.length) fail(`Can't publish yet:\n• ${problems.join('\n• ')}`)
    }

    const posts = db.collection<IdDoc>('blog_posts')
    await posts.createIndex({ slug: 1 }, { unique: true })
    const clash = await posts.findOne({ $or: [{ slug: row.slug }, { old_slugs: row.slug }], _id: { $ne: String(id ?? '') } })
    if (clash) fail('Another post already uses this web address. Choose a different one.')

    const now = new Date()
    const postId = id ? String(id) : newId()
    if (id) {
      const before = await posts.findOne({ _id: postId })
      if (!before) fail('This post no longer exists. Please refresh.')
      const wasLive = before.status === 'published' || !!before.published_at
      // The old address of a post Google may know keeps working (redirects to the new one)
      const oldSlugs = new Set<string>((before.old_slugs as string[] | undefined) ?? [])
      if (wasLive && before.slug !== row.slug) oldSlugs.add(String(before.slug))
      oldSlugs.delete(row.slug)
      await posts.updateOne(
        { _id: postId },
        {
          $set: {
            ...row,
            old_slugs: [...oldSlugs],
            updated_at: now,
            published_at: row.status === 'published' ? (before.published_at ?? now) : (before.published_at ?? null),
          },
        }
      )
    } else {
      await posts.insertOne({ _id: postId, ...row, old_slugs: [], created_at: now, updated_at: now, published_at: row.status === 'published' ? now : null })
    }
    refreshSite(BLOG_TAG)
    return { id: postId }
  }, 'seo')
}

export async function deleteBlogPost(id: string) {
  return withAdmin(async (db) => {
    found(await db.collection<IdDoc>('blog_posts').deleteOne({ _id: String(id) }))
    refreshSite(BLOG_TAG)
  }, 'seo')
}

// ---------- Image upload (Cloudinary) ----------

const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif']

export type UploadFolder = 'menu' | 'daily-catch' | 'offers' | 'events' | 'seo' | 'content' | 'blog'

export type ImageUploadAuth = {
  uploadUrl: string
  apiKey: string
  timestamp: number
  signature: string
  folder: string
  publicId: string
  format: string
  transformation: string
}

// Uploads are converted by Cloudinary as they are stored: WebP, no wider than 1600px
const UPLOAD_FORMAT = 'webp'
const UPLOAD_TRANSFORMATION = 'c_limit,w_1600'

// Signs a one-time upload so the browser can send the file straight to Cloudinary (no Server
// Action body-size limit) - only after the login has been verified. The API secret never
// leaves the server. The uploaded file's Cloudinary URL is what gets saved in the database.
export async function createImageUpload(folder: UploadFolder, fileName: string) {
  return withAdmin<ImageUploadAuth>(async () => {
    if (!['menu', 'daily-catch', 'offers', 'events', 'seo', 'content', 'blog'].includes(folder)) fail('Invalid upload folder.')
    const ext = String(fileName).split('.').pop()?.toLowerCase() ?? ''
    if (!IMAGE_EXTENSIONS.includes(ext)) fail(`Only ${IMAGE_EXTENSIONS.join(', ')} images are allowed.`)

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME
    const apiKey = process.env.CLOUDINARY_API_KEY
    const apiSecret = process.env.CLOUDINARY_API_SECRET
    if (!cloudName || !apiKey || !apiSecret) fail('Image uploads are not set up yet (Cloudinary keys missing in .env.local).')

    // Only these exact values can be uploaded with this signature (valid for about an hour).
    // Every upload is stored as WebP, at most 1600px wide (smaller files, faster pages).
    const params = {
      folder: `boat/${folder}`,
      public_id: newId(),
      timestamp: Math.round(Date.now() / 1000),
      format: UPLOAD_FORMAT,
      transformation: UPLOAD_TRANSFORMATION,
    }
    const signature = cloudinary.utils.api_sign_request(params, apiSecret)
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      apiKey,
      timestamp: params.timestamp,
      signature,
      folder: params.folder,
      publicId: params.public_id,
      format: params.format,
      transformation: params.transformation,
    }
  }, folder === 'seo' || folder === 'content' || folder === 'blog' ? 'seo' : 'admin')
}

// Event videos (Admin -> Events): the same signed upload, to Cloudinary's video storage. Cloudinary
// then makes, in the background, the MP4 the event page plays and its poster still (src/lib/events.ts)
const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm', 'm4v']
export type VideoUploadAuth = { uploadUrl: string; apiKey: string; timestamp: number; signature: string; folder: string; publicId: string; eager: string; eagerAsync: string }
// role: Admin -> Events, or SEO Studio -> Events (each checked against its own login)
export async function createVideoUpload(fileName: string, role: 'admin' | 'seo' = 'admin') {
  return withAdmin<VideoUploadAuth>(async () => {
    const ext = String(fileName).split('.').pop()?.toLowerCase() ?? ''
    if (!VIDEO_EXTENSIONS.includes(ext)) fail(`Only ${VIDEO_EXTENSIONS.join(', ')} videos are allowed.`)
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME
    const apiKey = process.env.CLOUDINARY_API_KEY
    const apiSecret = process.env.CLOUDINARY_API_SECRET
    if (!cloudName || !apiKey || !apiSecret) fail('Video uploads are not set up yet (Cloudinary keys missing in .env.local).')
    const params = {
      folder: 'boat/events',
      public_id: newId(),
      timestamp: Math.round(Date.now() / 1000),
      eager: `${EVENT_VIDEO_PLAY}/mp4|${EVENT_VIDEO_POSTER}/jpg`,
      eager_async: 'true',
    }
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`,
      apiKey,
      timestamp: params.timestamp,
      signature: cloudinary.utils.api_sign_request(params, apiSecret),
      folder: params.folder,
      publicId: params.public_id,
      eager: params.eager,
      eagerAsync: params.eager_async,
    }
  }, role === 'seo' ? 'seo' : 'admin')
}

// ---------- Reads for the admin screens (straight from the database, never cached) ----------

export type MenuItemRow = Plain<{
  name: string
  description: string
  price: number
  category: string
  tag: string
  image_url: string
  dietary: string[] | null
  ingredients: string[] | null
  is_tall: boolean | null
  is_wide: boolean | null
  spice_choice?: boolean | null
  subcategory?: string | null
  is_active: boolean
  created_at: string
}>

// One page of dishes, newest first (skip/limit pagination)
// The admin page reads it through GET /api/admin/menu-items (abortable); same query.
export async function listMenuItems(page: number, pageSize: number, search = '') {
  return withAdmin((db) => queryMenuItems(db, { page, pageSize, search }))
}

// All offers, newest first, plus every dish (name and category) for the "applies to" picker.
// search: the offer's title or description
export async function listOffers(search = '') {
  return withAdmin(async (db) => {
    const broadcastReady = offerBroadcastReady()
    const offerFind = await smartSearch(db.collection('offers'), search, ['title', 'description'])
    const [subscribers, offers, dishes, categories, fish] = await Promise.all([
      broadcastReady ? subscriberCount(db) : 0,
      db.collection('offers').find(offerFind).sort({ created_at: -1, _id: 1 }).toArray(),
      db
        .collection('menu_items')
        .find({}, { projection: { name: 1, category: 1, price: 1 } })
        .sort({ category: 1, name: 1 })
        .toArray(),
      readMenuCategories(db),
      // For older "Fresh catch fish" offers: the fish's names
      db.collection('fish_list').find({}, { projection: { name: 1 } }).sort({ name: 1 }).toArray(),
    ])
    return {
      categories: categories.map((c) => c.name),
      fish: fish.map((f) => ({ id: String(f._id), name: String(f.name) })),
      broadcastReady,
      subscribers, // the count only: numbers stay on the server
      offers: offers.map((d) => toPlain(d) as unknown as Offer),
      dishes: dishes.map((d) => ({ id: String(d._id), name: String(d.name), category: String(d.category), price: Number(d.price) })),
    }
  })
}

export type OrderRow = Plain<{
  table: string
  name?: string | null // who ordered (from the menu's order form)
  phone?: string | null
  items: KitchenItem[] // with the dish photo, when the menu has one
  total: number
  status: 'pending' | 'completed' | 'cancelled'
  timestamp: string
  kitchen?: KitchenInfo | null // its kitchen record, once moved to the kitchen (src/lib/kitchen.ts)
  source?: 'booking' | 'delivery' | null // a confirmed booking's pre-order, a delivery (a dish's "Add to order"), otherwise the menu's order form
  booking_date?: string | null // when the guests come, e.g. "Fri, 20 Nov 2026"
  booking_time?: string | null
  location?: string | null // delivery: the address as typed
  location_map?: string | null // delivery: a Google Maps pin, when the customer shared their location
  cooking_minutes?: number | null // cooking time set when confirmed (deliveries, booking pre-orders)
  ready_at?: string | null // delivery: confirmed + cooking time
  cook_at?: string | null // booking pre-order: when to start (cooking time before the guests come)
  completed_at?: string | null
  cancel_reason?: string | null // typed when cancelling (also sent to the customer)
  origin?: OrderSourceInfo | null // the booking or delivery it came from (listOrders)
  request?: 'new' | 'confirmed' // not an order: an upcoming table booking ("All" tab), with its status
}>

// What the dashboard shows of an order's booking or delivery
export type OrderSourceInfo = {
  id: string
  guests?: number | null
  email?: string | null
  notes?: string | null
  customer_note?: string | null
  fresh_catch?: FreshCatchInfo | null
  cancel_reason?: string | null
  created_at?: string | null
}

// ---------- Bookings (table reservations + fish preparation, from /book) ----------

export type BookingTableOrder = { id: string; items: KitchenItem[]; total: number; timestamp: string; kitchen: KitchenInfo | null }

export type BookingRow = Plain<{
  type: BookingType
  name: string
  phone: string
  email: string | null
  date: string
  time: string
  guests: number
  table?: string | null // TABLES id, or ANY_TABLE (staff choose); none on older bookings
  fish_type: string | null
  fish_weight: number | null
  style: string | null
  notes: string | null
  items?: PreorderItem[] | null // dishes pre-ordered from the menu
  items_total?: number | null
  fresh_catch?: FreshCatchInfo | null // a fresh catch order with a table (/fresh-catch): tagged "Fresh Catch"
  cooking_minutes?: number | null // the pre-order's cooking time, set when confirmed
  customer_note?: string | null // the admin's note to the customer, typed when confirming
  kitchen?: KitchenInfo | null // the pre-order on the kitchen screen: waiting, cooking (by whom), done
  table_orders?: BookingTableOrder[] // food ordered at the table (by the desk or the guests), besides the pre-order
  ready_notified_at?: string | null // "table ready" sent on WhatsApp
  complete_notified_at?: string | null // "visit complete" (thank you) sent on WhatsApp
  whatsapp_sent_at?: string | null // confirmation sent through the WhatsApp API
  whatsapp_error?: string | null
  status: BookingStatus
  created_at: string
}>

export type BookingTypeFilter = 'all' | BookingType
export type BookingStatusFilter = 'all' | BookingStatus

// One page of bookings, soonest visit first (by date and time), plus counts for the filters.
// search: name, phone, email, fish, table, notes, pre-ordered dish (the counts follow it)
// New and Confirmed: the next guests first. All, Completed and Cancelled: the latest first, so the
// newest visits are on the first page and not on the last
const bookingOrder = (status: BookingStatusFilter): Record<string, 1 | -1> =>
  status === 'new' || status === 'confirmed' ? { date: 1, time: 1, _id: 1 } : { date: -1, time: -1, _id: 1 }

export async function listBookings(page: number, pageSize: number, type: BookingTypeFilter, status: BookingStatusFilter, search = '') {
  return withDesk(async (db) => {
    if (!['all', 'table', 'fish'].includes(type)) fail('Invalid booking type.')
    if (!['all', 'new', 'confirmed', 'completed', 'cancelled'].includes(status)) fail('Invalid booking status.')
    const size = Math.min(Math.max(Math.floor(pageSize) || 8, 1), 100)
    const skip = Math.max(Math.floor(page) || 0, 0) * size
    const bookings = db.collection('bookings')
    const find = await smartSearch(bookings, search, BOOKING_SEARCH)
    const query = { ...find, ...(type !== 'all' && { type }), ...(status !== 'all' && { status }) }
    const [docs, total, byStatus] = await Promise.all([
      bookings.find(query).sort(bookingOrder(status)).skip(skip).limit(size).toArray(),
      bookings.countDocuments(query),
      bookings
        .aggregate<{ _id: BookingStatus; count: number }>([
          { $match: { ...find, ...(type !== 'all' && { type }) } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ])
        .toArray(),
    ])
    const counts = { all: 0, new: 0, confirmed: 0, completed: 0, cancelled: 0 }
    for (const s of byStatus) {
      if (s._id in counts) counts[s._id] = s.count
      counts.all += s.count
    }
    // whatsappApi: Confirm sends the message itself (else the admin page opens WhatsApp to tap Send)
    // The pre-ordered dishes with their photos (the cards show them), and what the kitchen is doing
    // with them (its record is "booking-<id>"); and the food ordered at the table, filed under the booking
    const tableOrders = await db
      .collection<IdDoc>('orders')
      .find({ booking_id: { $in: docs.map((d) => String(d._id)) }, source: { $nin: ['booking'] }, status: { $ne: 'cancelled' } }, { projection: { booking_id: 1, items: 1, total: 1, timestamp: 1 } })
      .sort({ timestamp: 1 })
      .toArray()
    const [images, tickets] = await Promise.all([
      dishImages(db, [...docs, ...tableOrders].flatMap((d) => ((d.items ?? []) as { name: string }[]).map((i) => i.name))),
      kitchenTickets(db).find({ _id: { $in: [...docs.map((d) => `booking-${d._id}`), ...tableOrders.map((o) => o._id)] } }).toArray(),
    ])
    const ticketOf = new Map(tickets.map((t) => [t._id, t]))
    const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null)
    return {
      bookings: docs.map((d) => {
        const row = toPlain(d) as unknown as BookingRow
        const kitchenOf = (id: string): KitchenInfo | null => {
          const t = ticketOf.get(id)
          return t ? { status: t.status, chef: t.chef, sent_at: iso(t.sent_at)!, started_at: iso(t.started_at), completed_at: iso(t.completed_at), customer_notified_at: iso(t.customer_notified_at), in_kitchen_notified_at: iso(t.in_kitchen_notified_at) } : null
        }
        return {
          ...row,
          ...(row.items && { items: withImages(row.items, images) }),
          kitchen: kitchenOf(`booking-${row.id}`),
          table_orders: tableOrders
            .filter((o) => o.booking_id === row.id)
            .map((o) => ({ id: o._id, items: withImages((o.items ?? []) as KitchenItem[], images), total: Number(o.total) || 0, timestamp: iso(o.timestamp as Date)!, kitchen: kitchenOf(o._id) })),
        }
      }),
      total,
      counts,
      whatsappApi: whatsappApiReady(),
    }
  })
}

// whatsapp: 'sent' = the confirmation went out from the restaurant's number (WhatsApp API),
// 'failed' = the API refused it (error says why), 'off' = API not set up or not a confirmation
export type BookingStatusResult = { whatsapp: 'sent' | 'failed' | 'off'; error?: string }

// ---------- Cancelling: the customer is told on WhatsApp ----------

// The reason the admin typed when cancelling (optional): one line, max 200 characters, or null
const cancelReasonText = (value: unknown) => customerNoteText(value)

// "Dear Shijin, ... has been cancelled. Reason: ..." from Boat's WhatsApp number. what: e.g.
// "your table booking for Mon, 30 Nov 2026 at 7:00 PM". The result is saved on the record
// (cancel_message_sent_at / cancel_message_error) so the admin card can say whether it went.
async function sendCancellation(
  db: Db,
  collection: 'bookings' | 'deliveries' | 'orders',
  id: string,
  to: Record<string, unknown>, // the record: its name and phone
  what: string,
  reason: string | null
): Promise<BookingStatusResult> {
  const phone = whatsappDigits(String(to.phone ?? ''))
  if (phone.length < 8) return { whatsapp: 'off' }
  if (!whatsappChatReady()) return { whatsapp: 'failed', error: NOT_SET_UP }
  const hello = to.name ? `Dear ${String(to.name)},` : 'Dear guest,'
  const why = reason ? `\n\nReason: ${reason}` : ''
  const message = `${hello}\n\nWe are sorry to let you know that ${what} has been cancelled.${why}\n\nWe would be glad to welcome you another time. Should you need any help, please contact us on the numbers below.\n\n${SIGN_OFF}`
  const sent = await sendText(phone, message)
  await db
    .collection<IdDoc>(collection)
    .updateOne({ _id: id }, { $set: sent.ok ? { cancel_message_sent_at: new Date(), cancel_message_error: null } : { cancel_message_error: sent.error } })
    .catch(() => {})
  return sent.ok ? { whatsapp: 'sent' } : { whatsapp: 'failed', error: sent.error }
}

// A fresh catch order with fish is confirmed by the weight taker once the fish is weighed
// (weighAndConfirm): until then Confirm on the admin and reception pages is refused
async function refuseUnweighed(col: Collection<IdDoc>, id: string) {
  const doc = await col.findOne({ _id: id }, { projection: { fresh_catch: 1 } })
  if (doc && needsWeighing(doc.fresh_catch as FreshCatchInfo | null)) fail('Fresh catch orders are confirmed by the weight taker after weighing the fish.')
}

// cookingMinutes: when confirming a booking with pre-ordered dishes, how long they take to cook
// (the kitchen starts them that long before the guests come; the WhatsApp confirmation says it)
// customerNote: a short note for the customer, typed when confirming: in the WhatsApp confirmation and My Orders
export async function setBookingStatus(id: string, status: BookingStatus, cookingMinutes?: number, customerNote?: string) {
  return withDesk<BookingStatusResult>(async (db) => {
    if (!['new', 'confirmed', 'completed', 'cancelled'].includes(status)) fail('Invalid booking status.')
    if (cookingMinutes !== undefined && !isCookingTime(cookingMinutes)) fail('Please choose the cooking time.')
    const cooking = status === 'confirmed' && cookingMinutes !== undefined
    const bookings = db.collection<IdDoc>('bookings')
    const note = status === 'confirmed' ? customerNoteText(customerNote) : undefined
    // Cancelling: customerNote is the reason (optional), told to the customer on WhatsApp
    const reason = status === 'cancelled' ? cancelReasonText(customerNote) : undefined
    if (status === 'confirmed') await refuseUnweighed(bookings, String(id))
    const save = () => bookings.findOneAndUpdate(
      { _id: String(id) },
      { $set: { status, updated_at: new Date(), ...(cooking && { cooking_minutes: cookingMinutes }), ...(note !== undefined && { customer_note: note }), ...(reason !== undefined && { cancel_reason: reason }) } }
    )
    // A cancelled or completed booking taken up again needs its table back, and someone else may have
    // booked it since: looked at and saved as one step (src/lib/table-locks.ts)
    const now = TABLE_HOLDING_STATUSES.includes(status) ? await bookings.findOne({ _id: String(id) }, { projection: { type: 1, status: 1, table: 1, date: 1, time: 1 } }) : null
    const again = now && now.type === 'table' && now.table && now.table !== ANY_TABLE && !TABLE_HOLDING_STATUSES.includes(now.status as BookingStatus)
    const before = again
      ? await withTablesLocked(db, String(now.date), tableIds(String(now.table)), async () => {
          const taken = await tablesTaken(db, String(now.date), String(now.time), String(id))
          const gone = tableIds(String(now.table)).filter((t) => taken.includes(t))
          if (gone.length) fail(`${tableLabel(joinTables(gone))} ${gone.length > 1 ? 'are' : 'is'} booked by another guest around that time now.`)
          return save()
        })
      : await save()
    if (!before) fail('This item no longer exists. Please refresh.')
    const row = { ...(toPlain(before) as unknown as BookingRow), ...(cooking && { cooking_minutes: cookingMinutes }), ...(note !== undefined && { customer_note: note }) }

    // Pre-ordered dishes go to the kitchen screen when the booking is confirmed (once), and leave it
    // again if the booking is cancelled before they are cooked
    // ...and onto the kitchen screen, waiting for a chef
    if (status === 'confirmed' && row.items?.length) {
      await sendPreorderToKitchen(db, row)
      await queueInKitchen(db, `booking-${row.id}`)
    }
    if (status === 'cancelled')
      await db.collection('orders').updateMany({ booking_id: row.id, status: 'pending' }, { $set: { status: 'cancelled' } })
    if (status === 'cancelled') await cancelKitchen(db, { booking_id: row.id })
    // Cancelled, or the visit is over: the tables it reserved are free for the next booking
    if (status === 'cancelled' || status === 'completed') await releaseTables(db, row.id)
    if (status === 'completed') await completeServedOrders(db, { booking_id: row.id }) // their food counts as revenue now

    // Cancelled now (not before): the customer is told on WhatsApp, with the reason
    if (status === 'cancelled' && before.status !== 'cancelled') {
      const when = before.date && before.time ? ` for ${formatDate(visitDate(String(before.date), String(before.time)))} at ${formatTime(String(before.time))}` : ''
      const what = before.type === 'fish' ? `your fish preparation booking${when}` : `your table booking${when}`
      return sendCancellation(db, 'bookings', row.id, before, what, reason ?? null)
    }

    // Confirming sends the customer a WhatsApp message from the restaurant's number (once). It never
    // goes from a staff member's own phone: until Wati can send it, the booking says it wasn't sent
    // and "Send WhatsApp" (resendBookingConfirmation) tries again later
    if (status !== 'confirmed' || before.status === 'confirmed') return { whatsapp: 'off' }
    return sendBookingConfirmation(db, row)
  })
}

const NOT_SET_UP = "Sending from Boat's WhatsApp number isn't set up yet (an approved Wati template is needed)."

async function sendBookingConfirmation(db: Db, b: BookingRow): Promise<BookingStatusResult> {
  const bookings = db.collection<IdDoc>('bookings')
  if (!whatsappApiReady()) {
    await bookings.updateOne({ _id: b.id }, { $set: { whatsapp_error: NOT_SET_UP } })
    return { whatsapp: 'failed', error: NOT_SET_UP }
  }
  const cooking = b.cooking_minutes ? cookingLabel(b.cooking_minutes) : null
  const sent = await sendConfirmation(whatsappDigits(b.phone), confirmationMessage(b, cooking, b.customer_note), cooking)
  await bookings.updateOne({ _id: b.id }, { $set: sent.ok ? { whatsapp_sent_at: new Date(), whatsapp_error: null } : { whatsapp_error: sent.error } })
  return sent.ok ? { whatsapp: 'sent' } : { whatsapp: 'failed', error: sent.error }
}

// "Send WhatsApp" on a confirmed booking whose message didn't go: tries again from Boat's number
export async function resendBookingConfirmation(id: string) {
  return withDesk<BookingStatusResult>(async (db) => {
    const doc = await db.collection<IdDoc>('bookings').findOne({ _id: String(id) })
    if (!doc) fail('This item no longer exists. Please refresh.')
    const b = toPlain(doc!) as unknown as BookingRow
    if (b.status !== 'confirmed') fail('Only confirmed bookings get the WhatsApp confirmation.')
    if (b.whatsapp_sent_at) fail('The confirmation was already sent on WhatsApp.')
    return sendBookingConfirmation(db, b)
  })
}

// Its pre-ordered food leaves the kitchen screen too, if not cooked yet
export async function deleteBooking(id: string) {
  return withAdmin(async (db) => {
    found(await db.collection<IdDoc>('bookings').deleteOne({ _id: String(id) }))
    await releaseTables(db, String(id)) // the tables it reserved are available again
    await db.collection('orders').updateMany({ booking_id: String(id), status: 'pending' }, { $set: { status: 'cancelled' } })
    await cancelKitchen(db, { booking_id: String(id) })
  })
}

// ---------- Deliveries (a dish's "Add to order" -> Delivery, src/lib/deliveries.ts) ----------

export type DeliveryRow = Plain<{
  name: string
  phone: string
  location: string
  location_map?: string | null // Google Maps pin, when the customer shared their location
  items: (DeliveryItem & { image?: string | null })[] // image: the dish photo, added for the cards
  items_total: number
  fresh_catch?: FreshCatchInfo | null // a fresh catch take away (/fresh-catch): tagged "Fresh Catch"
  takeaway?: boolean // collected at the restaurant; read it with isTakeaway (src/lib/deliveries.ts)
  status: DeliveryStatus
  kitchen?: KitchenInfo | null // on the kitchen screen: waiting, cooking (by whom), done
  cooking_minutes?: number | null // set when confirmed
  customer_note?: string | null // the admin's note to the customer, typed when confirming
  ready_at?: string | null // confirmed time + cooking time
  received_sent_at?: string | null // "we have your order" WhatsApp
  whatsapp_sent_at?: string | null // the confirmation WhatsApp
  whatsapp_error?: string | null
  complete_notified_at?: string | null // "delivered" (thank you) sent on WhatsApp
  created_at: string
}>

// completed: confirmed, and the customer was sent the "delivered" message (complete_notified_at)
export type DeliveryStatusFilter = 'all' | 'completed' | DeliveryStatus
// Admin -> Delivery lists the delivery orders; Admin -> Take Away the take aways: fresh catch take
// aways (/fresh-catch -> Take Away, they carry fresh_catch) and the cart's (/cart -> Take Away,
// takeaway: true). Both are saved with the deliveries.
export type DeliveryKind = 'delivery' | 'takeaway'
const KIND_QUERY: Record<DeliveryKind, Filter<Document>> = {
  delivery: { fresh_catch: null, takeaway: { $ne: true } }, // fresh_catch missing or null
  takeaway: { $or: [{ fresh_catch: { $ne: null } }, { takeaway: true }] },
}

// One page of deliveries (or take aways), newest first, plus counts for the filters
// search: name, phone, address, dish (the counts follow it)
export async function listDeliveries(page: number, pageSize: number, status: DeliveryStatusFilter, search = '', kind: DeliveryKind = 'delivery') {
  return withDesk(async (db) => {
    if (!['all', 'new', 'confirmed', 'completed', 'cancelled'].includes(status)) fail('Invalid delivery status.')
    if (!Object.hasOwn(KIND_QUERY, kind)) fail('Invalid order type.')
    const size = Math.min(Math.max(Math.floor(pageSize) || 9, 1), 100)
    const skip = Math.max(Math.floor(page) || 0, 0) * size
    const deliveries = db.collection('deliveries')
    const find = { $and: [await smartSearch(deliveries, search, ['name', 'phone', 'location', 'items.name']), KIND_QUERY[kind]] }
    // Delivered ones leave the Confirmed tab for Completed
    const ofStatus: Filter<Document> =
      status === 'all' ? {}
      : status === 'completed' ? { status: 'confirmed', complete_notified_at: { $ne: null } }
      : status === 'confirmed' ? { status, complete_notified_at: null }
      : { status }
    const query = { ...find, ...ofStatus }
    const [docs, total, byStatus] = await Promise.all([
      deliveries.find(query).sort({ created_at: -1, _id: 1 }).skip(skip).limit(size).toArray(),
      deliveries.countDocuments(query),
      deliveries
        .aggregate<{ _id: DeliveryStatus | 'completed'; count: number }>([
          { $match: find },
          { $group: { _id: { $cond: [{ $and: [{ $eq: ['$status', 'confirmed'] }, { $gt: ['$complete_notified_at', null] }] }, 'completed', '$status'] }, count: { $sum: 1 } } },
        ])
        .toArray(),
    ])
    const counts = { all: 0, new: 0, confirmed: 0, completed: 0, cancelled: 0 }
    for (const s of byStatus) {
      if (s._id in counts) counts[s._id] = s.count
      counts.all += s.count
    }
    // whatsappApi: Confirm sends the WhatsApp message itself
    // The dish photos, and what the kitchen is doing with each (its record is keyed "delivery-<id>")
    const [images, tickets] = await Promise.all([
      dishImages(db, docs.flatMap((d) => ((d.items ?? []) as { name: string }[]).map((i) => i.name))),
      kitchenTickets(db).find({ _id: { $in: docs.map((d) => `delivery-${d._id}`) } }).toArray(),
    ])
    const ticketOf = new Map(tickets.map((t) => [t._id, t]))
    const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null)
    return {
      deliveries: docs.map((d) => {
        const row = toPlain(d) as unknown as DeliveryRow
        const t = ticketOf.get(`delivery-${row.id}`)
        return {
          ...row,
          items: withImages(row.items, images),
          kitchen: t
            ? { status: t.status, chef: t.chef, sent_at: iso(t.sent_at)!, started_at: iso(t.started_at), completed_at: iso(t.completed_at), customer_notified_at: iso(t.customer_notified_at), in_kitchen_notified_at: iso(t.in_kitchen_notified_at), ready_notified_at: iso(t.ready_notified_at) }
            : null,
        }
      }),
      total,
      counts,
      whatsappApi: deliveryWhatsappReady(),
    }
  })
}

// Confirm (with the cooking time): the food goes to the kitchen screen and the customer gets the
// confirmation on WhatsApp. Cancel: it leaves the kitchen screen if not cooked yet.
export async function setDeliveryStatus(id: string, status: DeliveryStatus, cookingMinutes?: number, customerNote?: string) {
  return withDesk<BookingStatusResult>(async (db) => {
    if (!['new', 'confirmed', 'cancelled'].includes(status)) fail('Invalid delivery status.')
    // The cooking time is optional (Confirm no longer asks; "Send: cooking started" gives the time)
    if (cookingMinutes !== undefined && !isCookingTime(cookingMinutes)) fail('Please choose the cooking time.')
    const deliveries = db.collection<IdDoc>('deliveries')
    const now = new Date()
    const set: Record<string, unknown> = { status, updated_at: now }
    // Cancelling: customerNote is the reason (optional), told to the customer on WhatsApp
    const reason = status === 'cancelled' ? cancelReasonText(customerNote) : null
    if (status === 'cancelled') set.cancel_reason = reason
    if (status === 'confirmed') {
      set.cooking_minutes = cookingMinutes ?? null
      set.customer_note = customerNoteText(customerNote)
      set.ready_at = cookingMinutes ? new Date(now.getTime() + cookingMinutes * 60_000) : null
    }
    if (status === 'confirmed') await refuseUnweighed(deliveries, String(id))
    // Delivered already (and its money counted): the customer must not hear that it was cancelled
    if (status === 'cancelled' && (await deliveries.findOne({ _id: String(id), complete_notified_at: { $ne: null } }, { projection: { _id: 1 } })))
      fail('The customer already has this order, so it can not be cancelled.')
    const before = await deliveries.findOneAndUpdate({ _id: String(id) }, { $set: set })
    if (!before) fail('This item no longer exists. Please refresh.')
    const row = {
      ...(toPlain(before) as unknown as DeliveryRow),
      ...(status === 'confirmed' && {
        cooking_minutes: (set.cooking_minutes as number | null) ?? undefined,
        ready_at: set.ready_at ? (set.ready_at as Date).toISOString() : undefined,
        customer_note: set.customer_note as string | null,
      }),
    }

    if (status === 'confirmed') {
      await sendDeliveryToKitchen(db, row)
      await queueInKitchen(db, `delivery-${row.id}`) // the kitchen screen shows it, waiting for a chef
    }
    if (status === 'cancelled')
      await db.collection('orders').updateMany({ delivery_id: row.id, status: 'pending' }, { $set: { status: 'cancelled' } })
    if (status === 'cancelled') await cancelKitchen(db, { delivery_id: row.id })

    // Cancelled now (not before): the customer is told on WhatsApp, with the reason
    if (status === 'cancelled' && before.status !== 'cancelled') {
      const dishes = ((before.items ?? []) as { name: string; quantity: number }[]).map((i) => `${i.quantity} x ${i.name}`).join(', ')
      return sendCancellation(db, 'deliveries', row.id, before, `your ${orderWords(before).order}${dishes ? ` (${dishes})` : ''}`, reason)
    }

    // Confirming sends the WhatsApp confirmation (once; "Send WhatsApp" tries again if it failed)
    if (status !== 'confirmed' || before.status === 'confirmed') return { whatsapp: 'off' }
    return sendDeliveryWhatsapp(db, row)
  })
}

// The confirmed delivery as a kitchen order (source 'delivery'), keyed by the delivery so
// confirming again never adds it twice; a cancelled one comes back, with the new cooking time
async function sendDeliveryToKitchen(db: Db, d: DeliveryRow) {
  const orders = db.collection<IdDoc>('orders')
  const id = `delivery-${d.id}`
  const timing = { cooking_minutes: d.cooking_minutes ?? null, ready_at: d.ready_at ? new Date(d.ready_at) : null }
  const existing = await orders.findOne({ _id: id }, { projection: { status: 1 } })
  if (existing) {
    if (existing.status === 'cancelled') await orders.updateOne({ _id: id }, { $set: { status: 'pending', timestamp: new Date(), ...timing } })
    return
  }
  await orders.insertOne({
    _id: id,
    delivery_id: d.id,
    source: 'delivery',
    table: isTakeaway(d) ? 'Takeaway' : 'Delivery',
    name: d.name,
    phone: d.phone,
    location: d.location,
    location_map: d.location_map ?? null,
    items: d.items.map((i) => ({ name: i.name, quantity: i.quantity, ...savedChoices(i) })),
    total: d.items_total,
    status: 'pending',
    ...timing,
    timestamp: new Date(),
  })
}

async function sendDeliveryWhatsapp(db: Db, d: DeliveryRow): Promise<BookingStatusResult> {
  const deliveries = db.collection<IdDoc>('deliveries')
  if (!deliveryWhatsappReady()) {
    await deliveries.updateOne({ _id: d.id }, { $set: { whatsapp_error: NOT_SET_UP } })
    return { whatsapp: 'failed', error: NOT_SET_UP }
  }
  const sent = await sendDeliveryConfirmation(whatsappDigits(d.phone), {
    ...deliveryMessageParams(d),
    cooking_time: cookingLabel(d.cooking_minutes ?? DEFAULT_COOKING_MIN),
    ready_time: d.ready_at ? dubaiClock(d.ready_at) : '',
  }, d.customer_note, d.fresh_catch?.weighed_at, isTakeaway(d)) // a weighed fresh catch take away: when it was weighed
  await deliveries.updateOne({ _id: d.id }, { $set: sent.ok ? { whatsapp_sent_at: new Date(), whatsapp_error: null } : { whatsapp_error: sent.error } })
  return sent.ok ? { whatsapp: 'sent' } : { whatsapp: 'failed', error: sent.error }
}

// "Send to kitchen" on a confirmed delivery that isn't on the kitchen screen (confirmed before the
// kitchen screen took confirmed food by itself, or taken off it)
export async function deliveryToKitchen(id: string) {
  return withDesk(async (db) => {
    const doc = await db.collection<IdDoc>('deliveries').findOne({ _id: String(id) })
    if (!doc) fail('This item no longer exists. Please refresh.')
    const d = toPlain(doc!) as unknown as DeliveryRow
    if (d.status !== 'confirmed') fail('Confirm the delivery first.')
    await sendDeliveryToKitchen(db, d)
    const res = await queueInKitchen(db, `delivery-${d.id}`)
    if (res === 'already') fail('This delivery is already in the kitchen.')
    if (res === 'not-pending') fail('This order was already completed.')
  })
}

// "Send WhatsApp" on a confirmed delivery whose message didn't go
export async function resendDeliveryConfirmation(id: string) {
  return withDesk<BookingStatusResult>(async (db) => {
    const doc = await db.collection<IdDoc>('deliveries').findOne({ _id: String(id) })
    if (!doc) fail('This item no longer exists. Please refresh.')
    const d = toPlain(doc!) as unknown as DeliveryRow
    if (d.status !== 'confirmed') fail('Only confirmed deliveries get the WhatsApp confirmation.')
    if (d.whatsapp_sent_at) fail('The confirmation was already sent on WhatsApp.')
    return sendDeliveryWhatsapp(db, d)
  })
}

// ---------- Weight taker (/weight-taker): weighs fresh catch orders, then confirms them ----------
// A fresh catch order with fish (a table booking or a take away from /fresh-catch) waits here as
// "new" until a weight taker types each fish's actual weight. Then, in one step: the prices are
// worked out again from the charges saved with the order (never from the browser), the order
// is confirmed, it goes to the kitchen screen, and the customer gets the WhatsApp confirmation with
// the final weights and total. Admin and reception can't confirm these orders before (see
// setBookingStatus / setDeliveryStatus). Weight takers see only what weighing needs: no phone
// numbers, no addresses, no other dishes.

const WEIGH_ROLES: Role[] = ['weight_taker', 'admin']
const WEIGHED_SHOWN = 20 // the "Weighed" list: the latest ones, last 24 hours
const WEIGH_LIST_MAX = 100 // orders waiting, per kind

async function withWeigher<T>(fn: (db: Db, user: { email: string; role: Role }) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const { db, user } = await verifyStaff(WEIGH_ROLES)
    return { ok: true, data: await fn(db, user) }
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message, status: e.status }
    console.error('Weight taker action failed:', e)
    return { ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' }
  }
}

export type WeighKind = 'booking' | 'delivery'
export type WeighFish = {
  name: string
  kg: number // weighed: the weight on the scale; waiting: the weight ordered
  ordered_kg: number
  cleaning: CatchCleaning
  cleaning_charge: number | null
  processing_per_kg: number | null // its processing charge per kg, for its weight in its price
  processing_min: number | null // the least that charge can be (null = no minimum)
  style: string
  price: number
} & DishChoices
export type WeighOrder = {
  kind: WeighKind
  id: string
  name: string // the customer's name, to find the order (no phone)
  table: string | null // a table booking: "Inside Table No. 6" or "Any table"
  guests: number | null
  date: string | null // a table booking's visit: "Fri, 20 Nov 2026"
  time: string | null // "5:00 PM"
  due: string // when it is needed: the visit (table) or when it was ordered (take away)
  created_at: string
  cooking: string | null // the cooking style it was ordered from
  charge: number | null // older orders: its processing charge, once per order (now per kg, on each fish)
  style_charges: StyleCharge[] // its separate charges for the styles ordered, each once per order
  note: string | null // the customer's note
  fish: WeighFish[]
  table_charge: number | null // a table booking's table charge, typed here when confirming
  total: number // the fish with the charges
  status: BookingStatus
  weighed_at: string | null
  weighed_by: string | null
  whatsapp_sent_at: string | null
  whatsapp_error: string | null
}

const WEIGH_PROJECTION = {
  name: 1, date: 1, time: 1, table: 1, guests: 1, fresh_catch: 1, status: 1, created_at: 1, whatsapp_sent_at: 1, whatsapp_error: 1,
}

function weighRow(kind: WeighKind, doc: WithId<Document>): WeighOrder {
  const fc = doc.fresh_catch as FreshCatchInfo
  const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null)
  const created = iso(doc.created_at) ?? new Date(0).toISOString()
  const date = typeof doc.date === 'string' ? doc.date : null
  const time = typeof doc.time === 'string' ? doc.time : null
  const isTable = kind === 'booking' && date && time
  const visit = isTable ? visitDate(date, time) : null
  return {
    kind,
    id: String(doc._id),
    name: String(doc.name ?? ''),
    table: kind === 'booking' ? (doc.table && doc.table !== ANY_TABLE ? tableLabel(String(doc.table)) : 'Any table') : null,
    guests: kind === 'booking' && typeof doc.guests === 'number' ? doc.guests : null,
    date: visit ? formatDate(visit) : null,
    time: isTable ? formatTime(time) : null,
    due: isTable ? visitAt(date, time).toISOString() : created,
    created_at: created,
    cooking: fc.cooking ?? null,
    charge: fc.charge ?? null,
    style_charges: fc.style_charges ?? [],
    table_charge: fc.table_charge ?? null,
    note: fc.note ?? null,
    fish: (fc.fish ?? []).map((f) => ({
      name: f.name,
      kg: f.kg,
      ordered_kg: f.ordered_kg ?? f.kg,
      cleaning: f.cleaning,
      cleaning_charge: f.cleaning_charge ?? null,
      processing_per_kg: f.processing_per_kg ?? null,
      processing_min: f.processing_min ?? null,
      style: f.style,
      price: f.price,
      ...savedChoices(f),
    })),
    total: fc.price,
    status: doc.status as BookingStatus,
    weighed_at: iso(fc.weighed_at),
    weighed_by: fc.weighed_by ?? null,
    whatsapp_sent_at: iso(doc.whatsapp_sent_at),
    whatsapp_error: typeof doc.whatsapp_error === 'string' ? doc.whatsapp_error : null,
  }
}

// The weight taker screen: fresh catch orders waiting to be weighed (soonest needed first), and the
// ones weighed in the last 24 hours (newest first)
export async function weighOrders() {
  return withWeigher(async (db, user) => {
    const waiting = { status: 'new', 'fresh_catch.fish.0': { $exists: true }, 'fresh_catch.weighed_at': null }
    const since = new Date(Date.now() - 24 * 3_600_000)
    const weighedQuery = { 'fresh_catch.weighed_at': { $gte: since } }
    const bookings = db.collection('bookings')
    const deliveries = db.collection('deliveries')
    const opts = { projection: WEIGH_PROJECTION }
    const [wb, wd, db1, dd] = await Promise.all([
      bookings.find(waiting, opts).sort({ date: 1, time: 1 }).limit(WEIGH_LIST_MAX).toArray(),
      deliveries.find(waiting, opts).sort({ created_at: 1 }).limit(WEIGH_LIST_MAX).toArray(),
      bookings.find(weighedQuery, opts).sort({ 'fresh_catch.weighed_at': -1 }).limit(WEIGHED_SHOWN).toArray(),
      deliveries.find(weighedQuery, opts).sort({ 'fresh_catch.weighed_at': -1 }).limit(WEIGHED_SHOWN).toArray(),
    ])
    const rows = (kind: WeighKind, docs: WithId<Document>[]) => docs.map((d) => weighRow(kind, d))
    return {
      waiting: [...rows('booking', wb), ...rows('delivery', wd)].sort((a, b) => a.due.localeCompare(b.due)),
      weighed: [...rows('booking', db1), ...rows('delivery', dd)]
        .sort((a, b) => (b.weighed_at ?? '').localeCompare(a.weighed_at ?? ''))
        .slice(0, WEIGHED_SHOWN),
      role: user.role,
      whatsappApi: { booking: whatsappApiReady(), delivery: deliveryWhatsappReady() },
    }
  })
}

// "Confirm & send to kitchen": weights = each fish's actual weight in kg, in the order's fish order;
// tableCharge = added to a table booking's total (null = none)
export async function weighAndConfirm(kind: WeighKind, id: string, weights: number[], tableCharge: number | null = null) {
  return withWeigher<BookingStatusResult & { total: number }>(async (db, user) => {
    if (kind !== 'booking' && kind !== 'delivery') fail('Invalid order.')
    const col = db.collection<IdDoc>(kind === 'booking' ? 'bookings' : 'deliveries')
    const doc = await col.findOne({ _id: String(id) })
    if (!doc) fail('This order no longer exists. Please refresh.')
    if (doc.status !== 'new') fail(doc.status === 'cancelled' ? 'This order was cancelled.' : 'This order is already confirmed.')
    const fc = doc.fresh_catch as FreshCatchInfo | null | undefined
    const fish = fc?.fish ?? []
    if (!fc || !fish.length) fail('This order has no fish to weigh.')
    if (fc.weighed_at) fail('This order was already weighed.')
    if (!Array.isArray(weights) || weights.length !== fish.length) fail('Please enter the weight of every fish.')
    const kgs = fish.map((f, i) => {
      const n = typeof weights[i] === 'number' ? weights[i] : Number.NaN
      if (!isWeighedKg(n)) fail(`Please enter ${f.name}'s weight (${WEIGH_MIN_KG} to ${WEIGH_MAX_KG} kg).`)
      return roundKg(n)
    })
    if (tableCharge !== null && !isTableCharge(tableCharge)) fail(`Table charge must be a number from 0 to ${TABLE_CHARGE_MAX.toLocaleString('en-US')}, or empty.`)
    if (tableCharge && kind !== 'booking') fail('Only table bookings can have a table charge.')
    const table = tableCharge ? Math.round(tableCharge * 100) / 100 : 0

    // Each fish priced again for the weight on the scale (src/lib/fresh-catch.ts, weighCatch)
    const items = (doc.items ?? []) as ({ name: string; quantity: number; price: number } & DishChoices)[]
    const result = weighCatch(fc, items, typeof doc.items_total === 'number' ? doc.items_total : null, kgs, table)
    if (!result) fail("This order's dishes don't match its fish. Please ask the admin.")
    const { fish: weighed, total, changed } = result

    // The customer is told when a weight differs from what they chose (in the WhatsApp message and My Orders)
    let note: string | null = changed.length
      ? `Your fish was weighed: ${changed.map((f) => `${f.name} ${kgLabel(f.kg)} (you chose ${kgLabel(f.ordered_kg ?? f.kg)})`).join(', ')}. Charges are for the actual weight.`
      : null
    if (note && note.length > CUSTOMER_NOTE_MAX) note = 'Your fish was weighed: the weights and charges below are for the actual weight.'

    const now = new Date()
    const set: Record<string, unknown> = {
      status: 'confirmed',
      updated_at: now,
      items: result.items,
      items_total: result.itemsTotal,
      fresh_catch: { ...fc, fish: weighed, price: total, table_charge: table || null, weighed_at: now, weighed_by: user.email },
      customer_note: note,
      ...(kind === 'delivery' && { cooking_minutes: null, ready_at: null }),
    }
    // Only while it is still new and not weighed: two weight takers (or a double tap) can't confirm it twice
    const updated = await col.findOneAndUpdate({ _id: String(id), status: 'new', 'fresh_catch.weighed_at': null }, { $set: set }, { returnDocument: 'after' })
    if (!updated) fail('Someone else just changed this order. Please refresh.')

    // The same as Confirm on the admin pages: to the kitchen screen, then the WhatsApp confirmation
    let sent: BookingStatusResult
    if (kind === 'booking') {
      const row = toPlain(updated) as unknown as BookingRow
      if (row.items?.length) {
        await sendPreorderToKitchen(db, row)
        await queueInKitchen(db, `booking-${row.id}`)
      }
      sent = await sendBookingConfirmation(db, row)
    } else {
      const row = toPlain(updated) as unknown as DeliveryRow
      await sendDeliveryToKitchen(db, row)
      await queueInKitchen(db, `delivery-${row.id}`)
      sent = await sendDeliveryWhatsapp(db, row)
    }
    return { ...sent, total }
  })
}

// "Send WhatsApp again" on a weighed order whose confirmation didn't go (the weight taker screen)
export async function resendWeighedConfirmation(kind: WeighKind, id: string) {
  return withWeigher<BookingStatusResult>(async (db) => {
    if (kind !== 'booking' && kind !== 'delivery') fail('Invalid order.')
    const doc = await db.collection<IdDoc>(kind === 'booking' ? 'bookings' : 'deliveries').findOne({ _id: String(id) })
    if (!doc) fail('This order no longer exists. Please refresh.')
    if (!(doc.fresh_catch as FreshCatchInfo | null)?.weighed_at) fail('Only weighed orders can be sent from here.')
    if (doc.status !== 'confirmed') fail('Only confirmed orders get the WhatsApp confirmation.')
    if (doc.whatsapp_sent_at) fail('The confirmation was already sent on WhatsApp.')
    return kind === 'booking'
      ? sendBookingConfirmation(db, toPlain(doc) as unknown as BookingRow)
      : sendDeliveryWhatsapp(db, toPlain(doc) as unknown as DeliveryRow)
  })
}

// Its food leaves the kitchen screen too, if not cooked yet (a cooked one stays in the order history)
export async function deleteDelivery(id: string) {
  return withAdmin(async (db) => {
    found(await db.collection<IdDoc>('deliveries').deleteOne({ _id: String(id) }))
    await db.collection('orders').updateMany({ delivery_id: String(id), status: 'pending' }, { $set: { status: 'cancelled' } })
    await cancelKitchen(db, { delivery_id: String(id) })
  })
}

export type OrderFilter = 'all' | 'pending' | 'completed' | 'cancelled' | 'delivery'

// Upcoming table bookings (new or confirmed, from today on), soonest first: the dashboard's
// "Table Bookings" tab, with their pre-ordered food. Confirming stays in Admin -> Bookings.
// After midnight last evening's late tables ("24:30" is saved under the evening's date) are still to come
const LATE_TABLES_MIN = 6 * 60
const upcomingBookings = (): Filter<Document> => {
  const { date, minutes } = dubaiNow()
  const fromToday = { date: { $gte: date } }
  return {
    status: { $in: ['new', 'confirmed'] },
    ...(minutes < LATE_TABLES_MIN ? { $or: [fromToday, { date: addDays(date, -1), time: { $gte: '24:00' } }] } : fromToday),
  }
}
// Those, and what was typed in the search box (both can have an $or: kept apart)
const searchUpcoming = async (bookings: Collection<Document>, search: string | undefined): Promise<Filter<Document>> => {
  const upcoming = upcomingBookings()
  return { $and: [upcoming, await smartSearch(bookings, search, BOOKING_SEARCH, upcoming)] }
}
const BOOKING_SEARCH = ['name', 'phone', 'email', 'fish_type', 'table', 'notes', 'items.name']
// search: as Admin -> Table Booking
export async function listUpcomingBookings(page: number, pageSize: number, search = '') {
  return withDesk(async (db) => {
    const size = Math.min(Math.max(Math.floor(pageSize) || 8, 1), 100)
    const skip = Math.max(Math.floor(page) || 0, 0) * size
    const bookings = db.collection('bookings')
    const where = await searchUpcoming(bookings, search)
    const [docs, total] = await Promise.all([
      bookings.find(where).sort({ date: 1, time: 1, _id: 1 }).skip(skip).limit(size).toArray(),
      bookings.countDocuments(where),
    ])
    // The pre-ordered dishes with their photos (the dashboard's booking cards show them)
    const images = await dishImages(db, docs.flatMap((d) => ((d.items ?? []) as { name: string }[]).map((i) => i.name)))
    return {
      bookings: docs.map((d) => {
        const row = toPlain(d) as unknown as BookingRow
        return row.items ? { ...row, items: withImages(row.items, images) } : row
      }),
      total,
    }
  })
}

// Upcoming table bookings that are not an order yet (no pre-order sent to the kitchen): the
// dashboard's "All" tab lists them with the orders. all = how many (no search); with search (null
// = not needed), rows = the matching ones (newest first) and matching = how many.
async function bookingRequests(db: Db, search: string | null) {
  const bookings = db.collection('bookings')
  const upcoming = await bookings.find(upcomingBookings(), { projection: { _id: 1 } }).toArray()
  const ordered = upcoming.length
    ? (await db.collection<IdDoc>('orders').find({ _id: { $in: upcoming.map((b) => `booking-${String(b._id)}`) } }, { projection: { _id: 1 } }).toArray()).map((o) => o._id.slice('booking-'.length))
    : []
  const all = upcoming.length - ordered.length
  if (search === null || all === 0) return { all, rows: [] as WithId<Document>[], matching: 0 }
  const where = { ...(await searchUpcoming(bookings, search)), _id: { $nin: ordered } } as unknown as Filter<Document> // booking ids are strings
  const rows = await bookings.find(where).sort({ created_at: -1, _id: 1 }).limit(500).toArray()
  return { all, rows, matching: rows.length }
}

// A booking request as a dashboard row (request: its booking status; the card links to Bookings)
function requestRow(b: BookingRow, images: Awaited<ReturnType<typeof dishImages>>): OrderRow {
  const items = b.items ?? []
  return {
    id: b.id,
    request: b.status === 'confirmed' ? 'confirmed' : 'new',
    source: 'booking',
    table: b.table && b.table !== ANY_TABLE ? tableLabel(b.table) : 'Booking',
    name: b.name,
    phone: b.phone,
    items: withImages(items.map((i) => ({ name: i.name, quantity: i.quantity, ...savedChoices(i) })), images),
    total: b.items_total ?? Math.round(items.reduce((s, i) => s + i.price * i.quantity, 0) * 100) / 100,
    status: 'pending',
    timestamp: b.created_at,
    booking_date: formatDate(visitDate(b.date, b.time)),
    booking_time: formatTime(b.time),
    cooking_minutes: b.cooking_minutes ?? null,
    origin: { id: b.id, guests: b.guests, email: b.email, notes: b.notes, customer_note: b.customer_note ?? null, fresh_catch: b.fresh_catch ?? null, created_at: b.created_at },
    kitchen: null,
  }
}

// Orders (newest first) from the orders collection, plus totals for the dashboard.
// filter = which orders; with a page size only that page is returned (dashboard), without it
// every matching order (kitchen screen: all pending orders).
// search: name, phone, table, delivery address, dish, order number. The totals (revenue, tab counts)
// stay for all orders; "total" (the pages) follows the search.
export async function listOrders(page?: number, pageSize?: number, filter: OrderFilter = 'pending', search = '') {
  return withDesk(async (db, role) => {
    if (!['all', 'pending', 'completed', 'cancelled', 'delivery'].includes(filter)) fail('Invalid order filter.')
    const orders = db.collection('orders')
    // "delivery": every delivery order (any status), newest first
    const base = filter === 'all' ? {} : filter === 'delivery' ? { source: 'delivery' } : { status: filter }
    const find = await smartSearch(orders, search, ['name', 'phone', 'table', 'location', 'items.name', '_id'])
    const query = { ...base, ...find }
    let cursor = orders.find(query).sort({ timestamp: -1, _id: 1 })
    const size = Math.min(Math.max(Math.floor(pageSize ?? 8) || 8, 1), 100)
    const skip = Math.max(Math.floor(page ?? 0) || 0, 0) * size
    // "All" also lists the upcoming table bookings that are not an order yet (merged by time below),
    // so it reads the orders up to the end of this page and slices after merging
    const withRequests = filter === 'all' && pageSize !== undefined
    if (pageSize !== undefined) cursor = withRequests ? cursor.limit(skip + size) : cursor.skip(skip).limit(size)
    const [rows, matching, byStatus, bookings, deliveries, requests] = await Promise.all([
      cursor.toArray(),
      Object.keys(find).length ? orders.countDocuments(query) : Promise.resolve(-1),
      orders
        .aggregate<{ _id: string; count: number; revenue: number }>([
          { $group: { _id: '$status', count: { $sum: 1 }, revenue: { $sum: '$total' } } },
        ])
        .toArray(),
      db.collection('bookings').countDocuments(upcomingBookings()), // the "Table Bookings" tab's count
      orders.countDocuments({ source: 'delivery' }), // the "Delivery" tab's count
      bookingRequests(db, filter === 'all' ? search : null),
    ])
    // Revenue is completed orders only, and the tab counts: src/lib/revenue.ts
    const totals = orderTotals(byStatus, requests.all)
    const counts = { ...totals.counts, delivery: deliveries }
    const revenue = totals.revenue
    // Each order's kitchen record and the dish photos
    const ids = rows.map((d) => String(d._id))
    const [tickets, images] = await Promise.all([
      kitchenTickets(db).find({ _id: { $in: ids } }).toArray(),
      dishImages(db, [...rows, ...requests.rows].flatMap((d) => ((d.items ?? []) as { name: string }[]).map((i) => i.name))),
    ])
    const ticketOf = new Map(tickets.map((t) => [t._id, t]))
    // The booking or delivery each order came from: guests, email, notes, the note sent to the customer
    const bookingIds = rows.map((d) => d.booking_id).filter((v): v is string => typeof v === 'string')
    const deliveryIds = rows.map((d) => d.delivery_id).filter((v): v is string => typeof v === 'string')
    const extraFields = { guests: 1, email: 1, notes: 1, customer_note: 1, fresh_catch: 1, cancel_reason: 1, created_at: 1 }
    const [bookingDocs, deliveryDocs] = await Promise.all([
      bookingIds.length ? db.collection<IdDoc>('bookings').find({ _id: { $in: bookingIds } }, { projection: extraFields }).toArray() : Promise.resolve([]),
      deliveryIds.length ? db.collection<IdDoc>('deliveries').find({ _id: { $in: deliveryIds } }, { projection: extraFields }).toArray() : Promise.resolve([]),
    ])
    const sourceOf = new Map([...bookingDocs, ...deliveryDocs].map((d) => [String(d._id), toPlain(d) as unknown as OrderSourceInfo]))
    const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null)
    const orderRows: OrderRow[] = rows.map((d) => {
      const row = toPlain(d) as unknown as OrderRow
      const t = ticketOf.get(row.id)
      const src = sourceOf.get(String(d.booking_id ?? d.delivery_id ?? ''))
      return {
        ...row,
        origin: src ?? null,
        items: withImages(row.items ?? [], images),
        kitchen: t
          ? { status: t.status, chef: t.chef, sent_at: iso(t.sent_at)!, started_at: iso(t.started_at), completed_at: iso(t.completed_at), customer_notified_at: iso(t.customer_notified_at), in_kitchen_notified_at: iso(t.in_kitchen_notified_at), ready_notified_at: iso(t.ready_notified_at) }
          : null,
      }
    })
    const orderTotal = matching >= 0 ? matching : filter === 'all' ? counts.all - requests.all : counts[filter]
    let list = orderRows
    if (withRequests) {
      // Newest first across both, then this page
      const asRows = requests.rows.map((d) => requestRow(toPlain(d) as unknown as BookingRow, images))
      list = [...orderRows, ...asRows].sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0)).slice(skip, skip + size)
    }
    return {
      orders: list,
      // matching the filter and search (for the pagination); "All" counts the booking requests too
      total: orderTotal + (filter === 'all' ? requests.matching : 0),
      orderCount: counts.all - requests.all, // the "Total Orders" card: orders only
      counts,
      bookings,
      revenue: role === 'admin' ? revenue : 0, // already rounded by orderTotals; the reception desk does not see revenue
    }
  })
}

export type StudioRows = {
  seoPages: (SeoPageInput & { path: string })[]
  business: Partial<BusinessInfo> | null
  content: { section: string; data: SectionData }[]
  changedAt: string | null
  publishedAt: string | null
}

// Everything the SEO Studio edits, read straight from the database (never from the site cache)
export async function getStudioRows() {
  return withAdmin<StudioRows>(async (db) => {
    const [seo, business, content, publish] = await Promise.all([
      db.collection<{ _id: string } & SeoPageInput>('seo_pages').find().toArray(),
      db.collection<IdDoc<number>>('business_info').findOne({ _id: 1 }),
      db.collection<{ _id: string; data: SectionData }>('site_content').find().toArray(),
      db.collection<{ _id: number; changed_at?: Date | null; published_at?: Date | null }>('site_publish').findOne({ _id: 1 }),
    ])
    return {
      seoPages: seo.map((d) => ({ path: d._id, title: d.title, description: d.description, og_image: d.og_image, noindex: d.noindex })),
      business: business ? (toPlain(business) as unknown as Partial<BusinessInfo>) : null,
      content: content.map((d) => ({ section: d._id, data: d.data })),
      changedAt: publish?.changed_at ? publish.changed_at.toISOString() : null,
      publishedAt: publish?.published_at ? publish.published_at.toISOString() : null,
    }
  }, 'seo')
}

// ---------- Game claims (Catbo Racing played for a discount: src/lib/game-claims.ts) ----------

export type GameClaimRow = {
  id: string
  code: string
  name: string
  phone: string // as the customer typed it
  phone_digits: string // for WhatsApp
  offers: boolean // agreed to offers on WhatsApp
  day: string
  chances_used: number
  scores: RaceScore[] // every race
  chosen_chance: number | null // the race the customer chose (null = not chosen: the best counts)
  fish: number | null
  metres: number | null
  percent: number
  locked: boolean
  status: ClaimStatus
  created_at: string
  expires_at: string
  used_at: string | null
  bill_no: string | null
  bill_amount: number | null
  discount_amount: number | null
  // the customer pressed "Claim" on Play & Win with this bill number (not applied yet)
  redeem_requested_at: string | null
  redeem_bill_no: string | null
}

// Applied: the claim, and whether the customer's WhatsApp "offer claimed" message went
export type AppliedClaim = { row: GameClaimRow; whatsapp: 'sent' | 'failed' | 'off'; whatsappError?: string }

export type GameClaimFilter = 'ready' | 'used' | 'all'

// One page of claims, newest first. search = a claim code or (part of) a phone number.
// ready = a discount waiting to be used at the till; used = applied to a bill.
// The admin page reads it through GET /api/admin/game-claims (abortable); same query.
export async function listGameClaims(search: string, filter: GameClaimFilter, page: number, pageSize: number) {
  return withAdmin((db) => queryGameClaims(db, { search, filter, page, pageSize }))
}

// Applies a claim's discount to a bill, once: the bill number and amount are kept with it
export async function applyGameClaim(id: string, billNo: string, billAmount: number) {
  return withAdmin<AppliedClaim>(async (db) => {
    const bill = text(billNo, 'Bill number', 40, true)
    const amount = price(billAmount)
    if (amount <= 0) fail('Enter the bill amount.')
    const col = db.collection<ClaimDoc>('game_claims')
    const doc = await col.findOne({ _id: String(id) })
    if (!doc) fail('This claim no longer exists. Please refresh.')
    if (doc.status === 'used') fail(`This claim was already used on bill ${doc.bill_no ?? ''}.`.trim())
    if (doc.expires_at.getTime() < Date.now()) fail('This claim has expired.')
    if (doc.percent <= 0) fail('This claim has no discount (not enough fish caught).')
    // One game discount per bill: a group with several claims uses one person's (bill numbers are
    // compared without spaces or case, so "B-102" and "b 102" are the same bill)
    const billKey = bill.toUpperCase().replace(/\s+/g, '')
    const onBill = await col.findOne({ bill_key: billKey, status: 'used' })
    if (onBill) fail(`Bill ${onBill.bill_no} already has a game discount (code ${onBill.code}, ${onBill.name}). Only one game discount per bill.`)
    const discount = Math.round(amount * doc.percent) / 100 // AED, to the fil (percent can be 0.25, 7.5, ...)
    let updated: ClaimDoc | null
    try {
      updated = await col.findOneAndUpdate(
        { _id: doc._id, status: 'open' },
        // using it also ends the customer's chances: the score can't change after the bill
        { $set: { status: 'used', locked: true, used_at: new Date(), bill_no: bill, bill_key: billKey, bill_amount: amount, discount_amount: discount } },
        { returnDocument: 'after' }
      )
    } catch (e) {
      // two claims applied to the same bill at the same moment: the database lets only one through
      if ((e as { code?: number }).code === 11000) fail(`Bill ${bill} already has a game discount. Only one game discount per bill.`)
      throw e
    }
    if (!updated) fail('This claim was just used. Please refresh.')
    // WhatsApp: "your offer is claimed", with the bill, the discount and what was paid (best effort:
    // the discount is applied either way)
    const paid = Math.max(Math.round((amount - discount) * 100) / 100, 0)
    const sent = await sendGameClaimed(updated.phone, {
      customer_name: updated.name.trim().split(/\s+/)[0],
      percent: formatPercent(updated.percent),
      bill_no: bill,
      bill: formatPrice(amount),
      discount: formatPrice(discount),
      paid: formatPrice(paid),
    }).catch(() => ({ ok: false as const, error: 'Could not reach WhatsApp.' }))
    return {
      row: claimRow(updated),
      whatsapp: sent === null ? ('off' as const) : sent.ok ? ('sent' as const) : ('failed' as const),
      ...(sent && !sent.ok ? { whatsappError: sent.error } : {}),
    }
  })
}

// Is this browser the restaurant's game tablet, and making it so (src/lib/game-tablet.ts)
export async function getGameTablet() {
  return withAdmin<boolean>(() => isGameTablet())
}
export async function switchGameTablet(on: boolean) {
  return withAdmin<boolean>(async (db) => {
    await setGameTablet(db, on === true)
    return on === true
  })
}

// Removes a claim (any state). The page warns first when it is still a usable discount.
export async function deleteGameClaim(id: string) {
  return withAdmin(async (db) => {
    const gone = await db.collection<ClaimDoc>('game_claims').findOneAndDelete({ _id: String(id) })
    if (!gone) fail('This item no longer exists. Please refresh.')
    // The number still played today: it can't register for 3 new races until tomorrow
    if (gone.day === dubaiNow().date) await markPlayed(gone.phone, gone.day, db)
  })
}

// ---------- Tables (Admin -> Tables; the booking form and /tables show them) ----------

const TABLE_STATUS_VALUES: TableStatus[] = ['available', 'reserved', 'occupied', 'unavailable']

// Every table; one reserved by a booking also says whose (name, date, time)
// Search (GET /api/admin/tables?q=): the ids of the tables whose name ("Inside 3"), area or status
// matches (src/lib/search-match.ts), or whose number is the text typed; null for no search.
export async function searchTables(search = '') {
  return withAdmin(async (db) => {
    const q = cleanSearch(search)
    if (!q) return null
    const tables = await getTables(db)
    const found = new Set(searchList(tables, q, (t) => [tableLabel(t.id), tableStatusLabel(t.status), TABLE_AREAS.find((a) => a.area === t.area)?.label]).items.map((t) => t.id))
    for (const t of tables) if (String(t.number) === q) found.add(t.id)
    return tables.filter((t) => found.has(t.id)).map((t) => t.id)
  })
}

// Table Booking -> View tables (admin and reception): every table as it is at one date and time, with
// who booked it. No (or a wrong) date or time: right now. The same rules as Our Tables on the website,
// so staff and customers never see two different answers
export async function tableView(date = '', time = '') {
  return withDesk(async (db) => {
    const { opens, closes } = await getBusinessInfo()
    const now = currentSlot(opens, closes)
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) ? date : now.date
    const slots = daySlots(opens, closes, day)
    const at = slots.includes(time) ? time : now.time
    const clock = date || time ? at : clockOn(now) // right now: to the minute, not the half hour
    const [tables, { byTable, noTable, later, laterCount }] = await Promise.all([getPublicTables(db), tableHolders(db, day, clock)])
    const taken = Object.keys(byTable)
    return {
      date: day,
      time: at,
      clock,
      now: Date.now(),
      slots,
      noTable,
      laterCount,
      tables: tablesOn(tables, day).map((t) => {
        const bookings = byTable[t.id] ?? []
        const shown = shownTableStatus(t.status, t.id, taken)
        // Booked, and its guests are in: occupied until the desk clears it
        return { id: t.id, area: t.area, number: t.number, seats: t.seats, shown: shown === 'booked' && bookings.some((b) => b.here) ? ('occupied' as const) : shown, bookings, later: later[t.id] ?? [] }
      }),
    }
  })
}

export async function listTables() {
  return withAdmin(async (db) => {
    const tables = await getTables(db)
    const ids = [...new Set(tables.map((t) => t.reserved_by).filter((x): x is string => !!x))]
    if (!ids.length) return tables
    const bookings = await db.collection<IdDoc>('bookings').find({ _id: { $in: ids } }, { projection: { name: 1, date: 1, time: 1 } }).toArray()
    const byId = new Map(bookings.map((b) => [String(b._id), { name: String(b.name ?? ''), date: String(b.date ?? ''), time: String(b.time ?? '') }]))
    return tables.map((t) => (t.reserved_by ? { ...t, reserved_for: byId.get(t.reserved_by) ?? null } : t))
  })
}

function tableSeats(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > MAX_TABLE_SEATS) fail(`Capacity must be 1 to ${MAX_TABLE_SEATS} guests.`)
  return n
}

// A new table: its area, number and capacity (how many guests). Starts available.
export async function createTable(input: { area: TableArea; number: number; seats: number | null }) {
  return withAdmin(async (db) => {
    const area = input?.area
    if (area !== 'inside' && area !== 'outside') fail('Please choose Inside or Outside.')
    const number = Number(input?.number)
    if (!Number.isInteger(number) || number < 1 || number > MAX_TABLE_NUMBER) fail(`Table number must be 1 to ${MAX_TABLE_NUMBER}.`)
    const seats = tableSeats(input?.seats)
    await getTables(db) // the first time: the restaurant's tables are copied in first
    const id = tableId(area, number)
    const res = await tablesCollection(db).updateOne({ _id: id }, { $setOnInsert: { area, number, seats, status: 'available', updated_at: new Date() } }, { upsert: true })
    if (!res.upsertedCount) fail(`${tableLabel(id)} already exists.`)
    return { id }
  })
}

// Edit a table: its area, number and capacity. The area and number make its id ("out-46"), so a
// new number moves it to a new id, and the bookings that chose it move along with it.
export async function updateTable(id: string, input: { area: TableArea; number: number; seats: number | null }) {
  return withAdmin(async (db) => {
    const area = input?.area
    if (area !== 'inside' && area !== 'outside') fail('Please choose Inside or Outside.')
    const number = Number(input?.number)
    if (!Number.isInteger(number) || number < 1 || number > MAX_TABLE_NUMBER) fail(`Table number must be 1 to ${MAX_TABLE_NUMBER}.`)
    const seats = tableSeats(input?.seats)
    const col = tablesCollection(db)
    const old = await col.findOne({ _id: String(id) })
    if (!old) fail('This table no longer exists. Please refresh.')
    const nextId = tableId(area, number)
    if (nextId === old._id) {
      await col.updateOne({ _id: old._id }, { $set: { seats, updated_at: new Date() } })
      return { id: nextId }
    }
    if (await col.findOne({ _id: nextId }, { projection: { _id: 1 } })) fail(`${tableLabel(nextId)} already exists.`)
    await col.insertOne({ ...old, _id: nextId, area, number, seats, updated_at: new Date() })
    await col.deleteOne({ _id: old._id })
    // Bookings keep the table as ids ("out-46", or "in-3,in-4" for several): swap the old id
    const bookings = db.collection<IdDoc>('bookings')
    const using = await bookings.find({ table: { $regex: `(^|,)${old._id}(,|$)` } }, { projection: { table: 1 } }).toArray()
    for (const b of using)
      await bookings.updateOne({ _id: b._id }, { $set: { table: joinTables(tableIds(String(b.table)).map((x) => (x === old._id ? nextId : x))) } })
    return { id: nextId }
  })
}

// Edit: the capacity (the number and area make the table's id, kept by its bookings)
export async function updateTableSeats(id: string, seats: number | null) {
  return withAdmin(async (db) => {
    found(await tablesCollection(db).updateOne({ _id: String(id) }, { $set: { seats: tableSeats(seats), updated_at: new Date() } }))
  })
}

// Reserved / occupied / not available: the booking form shows it but it can't be chosen
export async function setTableStatus(id: string, status: TableStatus) {
  return withAdmin(async (db) => {
    if (!TABLE_STATUS_VALUES.includes(status)) fail('Invalid table status.')
    // Set by hand: no longer tied to a booking (cancelling that booking won't change it)
    found(await tablesCollection(db).updateOne({ _id: String(id) }, { $set: { status, updated_at: new Date() }, $unset: { reserved_by: '' } }))
  })
}

// Bookings that chose it keep its name ("Inside 3"). Not while guests are still to come to it
export async function deleteTable(id: string) {
  return withAdmin(async (db) => {
    const coming = await db.collection('bookings').countDocuments({ ...upcomingBookings(), table: { $regex: `(^|,)${String(id).replace(/[^a-z0-9-]/gi, '')}(,|$)` } })
    if (coming) fail(`${tableLabel(String(id))} has ${coming} upcoming ${coming === 1 ? 'booking' : 'bookings'}. Cancel ${coming === 1 ? 'it' : 'them'} first, or set the table to Not available.`)
    found(await tablesCollection(db).deleteOne({ _id: String(id) }))
  })
}

// ---------- Sidebar notifications (Admin -> Table Booking, Delivery) ----------

// Everything new in the last day, newest first, for the admin's notifications (the bell in the
// top bar, src/app/admin/NotificationBell.tsx, and a pop-up for each new one): a new table booking,
// delivery or menu order (table / takeaway), the weight taker confirming a weighed fresh catch
// (weighed), and the kitchen's "Start processing" and "Complete".
export type AdminEventKind = 'booking' | 'delivery' | 'takeaway' | 'order' | 'weighed' | 'started' | 'done' | 'claim'
export type AdminEvent = {
  key: string // the same event always has the same key (so it is never told twice)
  kind: AdminEventKind
  at: string
  name: string // the customer
  chef: string // started / done: who
  detail: string // e.g. "Table 5", "Delivery", "Mon, 30 Nov 2026 at 7:00 PM"
  href: string // where to see it
}
const EVENTS_HOURS = 24
const EVENTS_MAX = 40

// The sidebar's red counts (new bookings and deliveries not confirmed yet) and the notifications,
// checked every few seconds on every admin page.
export async function newOrderCounts() {
  return withDesk(async (db) => {
    const since = new Date(Date.now() - EVENTS_HOURS * 3_600_000)
    const [bookings, deliveries, takeaways, newBookings, newDeliveries, newOrders, tickets, claimsAsked, weighedBookings, weighedDeliveries] = await Promise.all([
      db.collection('bookings').countDocuments({ status: 'new' }),
      db.collection('deliveries').countDocuments({ status: 'new', ...KIND_QUERY.delivery }),
      db.collection('deliveries').countDocuments({ status: 'new', ...KIND_QUERY.takeaway }),
      db.collection('bookings').find({ created_at: { $gte: since } }, { projection: { name: 1, date: 1, time: 1, created_at: 1, type: 1 } }).sort({ created_at: -1 }).limit(EVENTS_MAX).toArray(),
      db.collection('deliveries').find({ created_at: { $gte: since } }, { projection: { name: 1, created_at: 1, items_total: 1, fresh_catch: 1, takeaway: 1 } }).sort({ created_at: -1 }).limit(EVENTS_MAX).toArray(),
      // Menu orders only (a delivery's or booking's kitchen order is told as the delivery / booking),
      // and food a customer added to their booking after it was confirmed
      db.collection('orders').find({ timestamp: { $gte: since }, $or: [{ source: { $in: [null] } }, { added_later: true }] }, { projection: { name: 1, table: 1, timestamp: 1, source: 1 } }).sort({ timestamp: -1 }).limit(EVENTS_MAX).toArray(),
      kitchenTickets(db)
        .find({ status: { $ne: 'cancelled' }, $or: [{ started_at: { $gte: since } }, { completed_at: { $gte: since } }] }, { projection: { name: 1, chef: 1, started_at: 1, completed_at: 1, source: 1, table: 1 } })
        .sort({ started_at: -1 })
        .limit(EVENTS_MAX)
        .toArray(),
      // A customer claiming their Catbo Racing discount on a bill (Play & Win -> Claim)
      db
        .collection<ClaimDoc>('game_claims')
        .find({ redeem_requested_at: { $gte: since } }, { projection: { name: 1, code: 1, percent: 1, redeem_requested_at: 1, redeem_bill_no: 1 } })
        .sort({ redeem_requested_at: -1 })
        .limit(EVENTS_MAX)
        .toArray(),
      // Weighed and confirmed by the weight taker: by the time of weighing, as the order itself can be older
      ...(['bookings', 'deliveries'] as const).map((c) =>
        db
          .collection(c)
          .find({ 'fresh_catch.weighed_at': { $gte: since } }, { projection: { name: 1, status: 1, date: 1, time: 1, 'fresh_catch.weighed_at': 1 } })
          .sort({ 'fresh_catch.weighed_at': -1 })
          .limit(EVENTS_MAX)
          .toArray(),
      ),
    ])
    const iso = (d: unknown) => new Date(d as string).toISOString()
    const where = (source: unknown, table: unknown) =>
      source === 'booking' ? 'Booking pre-order' : table === 'Takeaway' || !table ? 'Take away' : source === 'delivery' ? 'Delivery' : tableLabel(String(table))
    const events: AdminEvent[] = [
      ...newBookings.map((b) => ({
        key: `booking:${b._id}`,
        kind: 'booking' as const,
        at: iso(b.created_at),
        name: String(b.name ?? ''),
        chef: '',
        detail: b.date && b.time ? `${formatDate(visitDate(String(b.date), String(b.time)))} at ${formatTime(String(b.time))}` : b.type === 'fish' ? 'Fish preparation' : 'Table booking',
        href: '/admin/bookings',
      })),
      ...newDeliveries.map((d) =>
        d.fresh_catch || d.takeaway
          ? { key: `delivery:${d._id}`, kind: 'takeaway' as const, at: iso(d.created_at), name: String(d.name ?? ''), chef: '', detail: d.fresh_catch ? 'Fresh Catch take away' : 'Take away', href: '/admin/take-away' }
          : {
              key: `delivery:${d._id}`,
              kind: 'delivery' as const,
              at: iso(d.created_at),
              name: String(d.name ?? ''),
              chef: '',
              detail: typeof d.items_total === 'number' ? `AED ${d.items_total}` : 'Delivery',
              href: '/admin/deliveries',
            },
      ),
      ...claimsAsked.map((c) => ({
        key: `claim:${c._id}:${iso(c.redeem_requested_at)}`,
        kind: 'claim' as const,
        at: iso(c.redeem_requested_at),
        name: String(c.name ?? ''),
        chef: '',
        detail: `Bill ${c.redeem_bill_no ?? ''} · ${formatPercent(c.percent)}% off · code ${c.code}`,
        href: `/admin/game-claims?code=${c.code}`, // that customer's card, the bill number in it
      })),
      ...newOrders.map((o) => ({ key: `order:${o._id}`, kind: 'order' as const, at: iso(o.timestamp), name: String(o.name ?? ''), chef: '', detail: where(o.source, o.table), href: '/admin' })),
      ...weighedBookings.flatMap((b) => weighedEvent(b as WeighedDoc, 'booking') ?? []),
      ...weighedDeliveries.flatMap((d) => weighedEvent(d as WeighedDoc, 'delivery') ?? []),
      ...tickets.flatMap((t) => {
        const base = { name: t.name ?? '', chef: t.chef ?? '', detail: where(t.source, t.table), href: '/admin' }
        const out: AdminEvent[] = []
        if (t.started_at && t.started_at >= since) out.push({ key: `${t._id}:started`, kind: 'started', at: iso(t.started_at), ...base })
        if (t.completed_at && t.completed_at >= since) out.push({ key: `${t._id}:done`, kind: 'done', at: iso(t.completed_at), ...base })
        return out
      }),
    ]
      .sort((x, y) => (x.at < y.at ? 1 : -1))
      .slice(0, EVENTS_MAX)
    return { bookings, deliveries, takeaways, events }
  })
}

// ---------- Staff logins (Admin -> Staff Logins) ----------
// The username (or email) and password the kitchen tablet, the reception desk and the weight
// takers sign in with: a kitchen login then sees only the kitchen screen, a reception login only
// the reception desk (/reception), a weight taker only the weight taker screen (/weight-taker).
// Only these accounts are listed or changed here: admin and SEO never.
// Passwords are stored as scrypt hashes (src/lib/session.ts); a new password, or removing the
// account, signs it out everywhere at once. The username is kept in the accounts' "email" field.

export type StaffRole = 'kitchen' | 'reception' | 'weight_taker'
const STAFF_ROLES: StaffRole[] = ['kitchen', 'reception', 'weight_taker']
const STAFF_LABEL: Record<StaffRole, string> = { kitchen: 'kitchen', reception: 'reception', weight_taker: 'weight taker' }
export type StaffAccount = { email: string; role: StaffRole; created_at: string | null; last_login_at: string | null }
const STAFF_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/ // no spaces, one @, a dot in the domain
const STAFF_USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/ // e.g. reception, kitchen.tablet
const MIN_PASSWORD = 8 // staff logins (kitchen, reception): a new password needs this many characters; the ones already set keep working

export async function listStaffAccounts() {
  return withAdmin<StaffAccount[]>(async (db) => {
    const docs = await db
      .collection<{ email: string; role: StaffRole; created_at?: Date; last_login_at?: Date }>('admin_users')
      .find({ role: { $in: STAFF_ROLES } }, { projection: { email: 1, role: 1, created_at: 1, last_login_at: 1 } })
      .sort({ role: 1, email: 1 })
      .toArray()
    return docs.map((d) => ({ email: d.email, role: d.role, created_at: d.created_at?.toISOString() ?? null, last_login_at: d.last_login_at?.toISOString() ?? null }))
  })
}

// A new kitchen, reception or weight taker login, or a new password for an existing one
export async function saveStaffAccount(roleTyped: string, usernameTyped: string, password: string) {
  return withAdmin<StaffAccount>(async (db) => {
    const role = roleTyped as StaffRole
    if (!STAFF_ROLES.includes(role)) fail('Choose Kitchen, Reception or Weight Taker.')
    const email = String(usernameTyped ?? '').trim().toLowerCase()
    const pass = String(password ?? '').trim() // no spaces before or after it (sign-in ignores them too)
    if (email.length > 200 || !(STAFF_EMAIL_RE.test(email) || STAFF_USERNAME_RE.test(email)))
      fail('Enter a username (3 to 40 letters or numbers; . _ - allowed, no spaces) or an email.')
    if (pass.length < MIN_PASSWORD) fail(`The password needs at least ${MIN_PASSWORD} characters.`)
    if (pass.length > 200) fail('The password is too long.')
    const users = db.collection<{ email: string; role: string; password_hash: string; created_at?: Date; updated_at?: Date }>('admin_users')
    const existing = await users.findOne({ email })
    if (existing && existing.role !== role)
      fail(STAFF_ROLES.includes(existing.role as StaffRole) ? `This username is already a ${STAFF_LABEL[existing.role as StaffRole]} login.` : 'This username is used by an admin or SEO account. Choose another one.')
    const now = new Date()
    await users.updateOne(
      { email, role },
      { $set: { password_hash: await hashPassword(pass), updated_at: now }, $setOnInsert: { email, role, created_at: now } },
      { upsert: true }
    )
    if (existing) await deleteSessionsFor(email) // a changed password signs the old one out everywhere
    return { email, role, created_at: (existing?.created_at ?? now).toISOString(), last_login_at: null }
  })
}

// Edit a kitchen, reception or weight taker login: a new username, and/or a new password (password "" = keep
// it). The role never changes. Any change signs the login out everywhere, so it signs in again.
export async function editStaffAccount(currentTyped: string, usernameTyped: string, password: string) {
  return withAdmin<StaffAccount>(async (db) => {
    const current = String(currentTyped ?? '').trim().toLowerCase()
    const email = String(usernameTyped ?? '').trim().toLowerCase()
    const pass = String(password ?? '').trim() // no spaces before or after it (sign-in ignores them too)
    if (email.length > 200 || !(STAFF_EMAIL_RE.test(email) || STAFF_USERNAME_RE.test(email)))
      fail('Enter a username (3 to 40 letters or numbers; . _ - allowed, no spaces) or an email.')
    if (pass && pass.length < MIN_PASSWORD) fail(`The password needs at least ${MIN_PASSWORD} characters.`)
    if (pass.length > 200) fail('The password is too long.')
    const users = db.collection<{ email: string; role: string; password_hash: string; created_at?: Date; last_login_at?: Date; updated_at?: Date }>('admin_users')
    const account = await users.findOne({ email: current, role: { $in: STAFF_ROLES } })
    if (!account) fail('This login no longer exists. Please refresh.')
    if (email === current && !pass) return { email, role: account.role as StaffRole, created_at: account.created_at?.toISOString() ?? null, last_login_at: account.last_login_at?.toISOString() ?? null }
    if (email !== current && (await users.findOne({ email }, { projection: { _id: 1 } }))) fail('This username is already used. Choose another one.')

    await users.updateOne(
      { email: current, role: account.role },
      { $set: { email, updated_at: new Date(), ...(pass && { password_hash: await hashPassword(pass) }) } }
    )
    await deleteSessionsFor(current) // signed out: it signs in again with the new username or password
    return { email, role: account.role as StaffRole, created_at: account.created_at?.toISOString() ?? null, last_login_at: account.last_login_at?.toISOString() ?? null }
  })
}

export async function removeStaffAccount(usernameTyped: string) {
  return withAdmin(async (db) => {
    const email = String(usernameTyped ?? '').trim().toLowerCase()
    const gone = await db.collection('admin_users').deleteOne({ email, role: { $in: STAFF_ROLES } })
    if (!gone.deletedCount) fail('This login no longer exists. Please refresh.')
    await deleteSessionsFor(email)
  })
}

// ---------------------------------------------------------------------------
// Reception / Admin -> Table Order
// ---------------------------------------------------------------------------
// The desk takes an order for guests sitting at a table: they came without ordering from the QR
// code at the table, or asked a waiter instead. It is saved exactly like a guest's own table order
// (src/app/menu/actions.ts), priced from the menu in the database through the same shared helper
// (src/lib/order-pricing.ts), so it reaches the kitchen screen and counts in the day's orders the
// same way. If the table is being used by a booking right now, the order carries that guest's name
// and the booking's id, so the visit and what they spent belong together.

export type TableOrderResult = { total: number; table: string; name: string }

// bookingId: whose food it is, as the desk picked: a booking of this table (now or later today), or null =
// guests without a booking. Left out: the booking sitting there now, if any.
export async function placeTableOrder(table: string, lines: OrderLine[], bookingId?: string | null): Promise<ActionResult<TableOrderResult>> {
  return withDesk(async (db) => {
    const id = String(table ?? '').trim()
    // The same shape a QR code at the table sends (src/app/menu/actions.ts), so both kinds of order
    // read alike on the Admin and Kitchen cards
    if (!/^[A-Za-z0-9 -]{1,10}$/.test(id)) fail('Please choose a table.')
    const known = await tablesCollection(db).findOne({ _id: id }, { projection: { _id: 1 } })
    if (!known) fail('That table is not on the list. Please refresh.')

    const priced = await priceLines(db, lines)
    if (!priced.ok) fail(priced.error)

    let booking: { id: string; name: string } | null = null
    if (bookingId === undefined) booking = await bookingAtTable(db, id)
    else if (bookingId !== null) {
      booking = (await bookingsByTable(db))[id]?.find((b) => b.id === String(bookingId)) ?? null
      const doc = booking && (await db.collection<IdDoc>('bookings').findOne({ _id: booking.id }))
      if (!booking || !doc || doc.status !== 'confirmed') fail('That booking has changed. Please choose the table again.')
      // Before the visit, and no food on the booking yet: it is the booking's pre-order. The kitchen sees
      // when the guests come, and the booking has its message buttons
      const b = { ...doc, id: doc._id } as unknown as PreorderBooking & { type: string; status: BookingStatus; table: string | null }
      if (bookingFood(b) === 'before') {
        if (!(await addPreorder(db, b, priced.items, priced.total))) fail('That booking has just changed. Please choose the table again.')
        await queueInKitchen(db, `booking-${b.id}`)
        return { total: priced.total, table: tableLabel(id), name: b.name }
      }
    }
    const name = booking?.name ? String(booking.name) : tableLabel(id)
    const orderId = newId()
    await db.collection<IdDoc>('orders').insertOne({
      _id: orderId,
      table: id,
      name,
      ...(booking && { booking_id: booking.id }),
      taken_at_desk: true, // the desk took it, not the guest's own phone
      items: priced.items.map((i) => ({ name: i.name, quantity: i.quantity, ...savedChoices(i) })),
      total: priced.total,
      status: 'pending',
      timestamp: new Date(),
    })
    // Straight onto the kitchen screen, like a guest's own table order
    await queueInKitchen(db, orderId)
    return { total: priced.total, table: tableLabel(id), name }
  })
}

// The tables and the live menu for the desk's Table Order screen
export async function tableOrderSetup() {
  return withDesk(async (db) => {
    const tables = await getTables(db)
    const [menuItems, offers] = await Promise.all([getActiveMenuItems(), getLiveOffers()])
    const seen = new Set<string>()
    const dishes = withOffers(menuItems, offers)
      .filter((d) => {
        const key = d.name.trim().toLowerCase()
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .map((d) => ({
        id: d.id,
        name: d.name,
        category: d.category,
        image: d.image,
        price: Number(d.price) || 0,
        offerPrice: unitPrice(d),
        discount: d.discount ?? 0,
        ingredients: d.ingredients ?? [],
        spice_choice: d.spice_choice,
      }))
    // Which tables have guests from a booking right now: the desk sees whose table it is
    // and the bookings of each table still to come today, to pick whose order it is
    const [guestOf, bookingsOf] = await Promise.all([guestsAtTables(db), bookingsByTable(db)])
    return { tables, dishes, guestOf, bookingsOf }
  })
}
