import { describe, expect, it } from 'vitest'
import { fallbackLetters, searchList, searchPages } from './search-match'

const styles = ['Grilled', 'Tawa Fry', 'Green Masala', 'Kerala Curry', 'Pollichathu']
const find = (q: string) => searchList(styles, q, (s) => [s])

describe('search matching', () => {
  it('finds the text anywhere, case ignored', () => {
    expect(find('ill')).toEqual({ items: ['Grilled'], fallback: false })
    expect(find('FRY').items).toEqual(['Tawa Fry'])
  })

  it('falls back to words starting with the first two letters when nothing matches', () => {
    expect(find('grlld')).toEqual({ items: ['Grilled', 'Green Masala'], fallback: true })
    expect(find('cury')).toEqual({ items: ['Kerala Curry'], fallback: true }) // a later word
  })

  it('does not fall back while an exact match exists', () => {
    expect(find('gre').items).toEqual(['Green Masala'])
  })

  it('never guesses numbers, codes or two letters', () => {
    expect(fallbackLetters('050123')).toBeNull()
    expect(fallbackLetters('a1bc')).toBeNull()
    expect(fallbackLetters('gr')).toBeNull()
    expect(find('zzq').items).toEqual([])
  })

  it('treats regex characters literally', () => {
    expect(find('(.*)').items).toEqual([])
    expect(find('').items).toEqual(styles)
  })
})

describe('book page search', () => {
  const pages = ['Cover', 'Our story: fresh seafood since 2010', 'Grilled hammour and green salad']
  it('marks the text found on each page', () => {
    const { hits } = searchPages(pages, 'seafood')
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ page: 1, before: 'Our story: fresh ', match: 'seafood' })
  })
  it('falls back to the first word with the two letters', () => {
    expect(searchPages(pages, 'grlld')).toMatchObject({ fallback: true, hits: [{ page: 2, match: 'Grilled' }] })
  })
  it('needs two letters', () => {
    expect(searchPages(pages, 's').hits).toEqual([])
  })
})
