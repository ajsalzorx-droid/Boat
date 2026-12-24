'use client'

import { useEffect, useState } from 'react'
import { takenTables } from '@/app/book/actions'

// The tables already booked at the chosen date and time ("2026-12-24 19:30"; '' = not chosen yet),
// for the booking form, Fresh Catch and Our Tables. Asked again every half minute and when the visitor
// comes back to the page, so a table someone else books meanwhile stops showing as free. No answer (no
// network, a server error) is never read as "nothing is booked": failed, and it tries again by itself.
const AGAIN_MS = 30_000
const RETRY_MS = 4_000

type State = { key: string; ids: string[] | null } // ids null = asked, no answer

export function useTakenTables(key: string) {
  const [state, setState] = useState<State | null>(null)

  useEffect(() => {
    if (!key) return
    let stopped = false
    let asked = false // the first time always, also in a tab opened in the background
    let timer: ReturnType<typeof setTimeout> | undefined
    const [date, time] = key.split(' ')
    const ask = async () => {
      clearTimeout(timer)
      let wait = AGAIN_MS
      if (!document.hidden || !asked) {
        const ids = await takenTables(date, time).catch(() => null)
        if (stopped) return
        asked = !!ids
        if (!ids) wait = RETRY_MS
        setState((old) => {
          // The same answer again, or a later check that failed: what is on screen stays (no redraw)
          if (old?.key === key && old.ids && (!ids || JSON.stringify(old.ids) === JSON.stringify(ids))) return old
          return { key, ids }
        })
      }
      clearTimeout(timer)
      timer = setTimeout(ask, wait)
    }
    const onVisible = () => {
      if (!document.hidden) ask()
    }
    ask()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [key])

  const mine = state?.key === key && key ? state : null
  return { ids: mine?.ids ?? NONE, known: !!mine?.ids, failed: !!mine && !mine.ids }
}
const NONE: string[] = []
