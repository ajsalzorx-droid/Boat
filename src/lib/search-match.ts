// How every search box on the site matches (admin lists, the booking form's dishes, the Menu Book).
// The search always runs on the server; this file holds the matching rule both the database
// queries (src/lib/admin-lists.ts) and the lists kept in memory on the server use.
//
// 1. Exact: the typed text anywhere in the field, case ignored ("ill" finds "Grilled").
// 2. Typo fallback: when nothing at all matches and the text is not complete ("grlld"), words that
//    start with its first two letters ("Grilled", "Green Salad"). Only for text that starts with two
//    letters and is longer than that: a number or code is never guessed.

export const MAX_SEARCH_LENGTH = 60

// The text as searched: trimmed and capped in length
export const cleanSearch = (search: unknown) => String(search ?? '').trim().slice(0, MAX_SEARCH_LENGTH)

export function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// The two letters the fallback looks for, or null when the text gets no fallback
export function fallbackLetters(search: unknown): string | null {
  const q = cleanSearch(search)
  if (q.length <= 2) return null
  const two = q.slice(0, 2)
  return /^\p{L}{2}$/u.test(two) ? two : null
}

// The start of a word: the beginning of the text, or after a space or punctuation
const WORD_START = `(?:^|[\\s\\-_/,.;:()&'"+])`

/** Regex source for "contains the text" (escaped, so it is matched literally: no regex injection) */
export const containsPattern = (search: unknown) => escapeRegex(cleanSearch(search))

/** Regex source for "a word starts with these two letters" */
export const wordStartPattern = (letters: string) => `${WORD_START}${escapeRegex(letters)}`

// For lists kept in memory (tables, delivery apps, Menu Book pages): the items whose text matches,
// exact first, then the typo fallback. fallback: the fallback was used (nothing matched exactly).
export function searchList<T>(items: T[], search: unknown, textsOf: (item: T) => (string | null | undefined)[]): { items: T[]; fallback: boolean } {
  const q = cleanSearch(search)
  if (!q) return { items, fallback: false }
  const exact = new RegExp(containsPattern(q), 'i')
  const hits = items.filter((it) => textsOf(it).some((t) => t && exact.test(t)))
  const letters = fallbackLetters(q)
  if (hits.length || !letters) return { items: hits, fallback: false }
  const start = new RegExp(wordStartPattern(letters), 'iu')
  return { items: items.filter((it) => textsOf(it).some((t) => t && start.test(t))), fallback: true }
}

// A book's pages (src/components/FlipBook.tsx): the pages containing the text, with a short piece
// around the first match; with the typo fallback, the first word starting with its two letters.
// At least 2 letters (one letter matches nearly every page).
export type PageHit = { page: number; before: string; match: string; after: string }

export function searchPages(texts: string[], search: unknown): { hits: PageHit[]; fallback: boolean } {
  const q = cleanSearch(search)
  if (q.length < 2) return { hits: [], fallback: false }
  const hit = (page: number, text: string, at: number, length: number): PageHit => {
    const start = Math.max(0, at - 40)
    return {
      page,
      before: (start > 0 ? '…' : '') + text.slice(start, at),
      match: text.slice(at, at + length),
      after: text.slice(at + length, at + length + 60) + '…',
    }
  }
  const needle = q.toLowerCase()
  const exact = texts.flatMap((text, i) => {
    const at = text.toLowerCase().indexOf(needle)
    return at < 0 ? [] : [hit(i, text, at, q.length)]
  })
  const letters = fallbackLetters(q)
  if (exact.length || !letters) return { hits: exact, fallback: false }
  // The word itself is marked: "(start)(gr\p{L}*)"
  const word = new RegExp(`(${WORD_START})(${escapeRegex(letters)}\\p{L}*)`, 'iu')
  const hits = texts.flatMap((text, i) => {
    const m = word.exec(text)
    return m ? [hit(i, text, m.index + m[1].length, m[2].length)] : []
  })
  return { hits, fallback: true }
}
