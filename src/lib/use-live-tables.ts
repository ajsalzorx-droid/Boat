'use client'

import { useEffect, useRef, useState } from 'react'
import type { Table } from '@/lib/bookings'
import { useLive } from '@/lib/use-live'

// The tables, kept current while the page is open: starts with the ones the page was built with,
// then asks GET /api/tables every few seconds (only while the tab is in view) and right away when
// the visitor comes back to it. A status the admin changes shows within seconds, with no reload.
// A failed check keeps the last tables (the next one tries again); an older request is aborted.
const POLL_MS = 5000
const POLL_LIVE_MS = 30_000 // with live updates on (src/lib/use-live.ts): only a fallback

export function useLiveTables(initial: Table[]) {
  const [tables, setTables] = useState(initial)
  // A table's status changed: pushed at once (the timed check below stays as the fallback)
  const checkNow = useRef<() => void>(() => {})
  const live = useLive(['tables'], () => checkNow.current())

  useEffect(() => {
    let controller: AbortController | null = null
    const check = async () => {
      if (document.hidden) return
      controller?.abort()
      const mine = new AbortController()
      controller = mine
      const timeout = setTimeout(() => mine.abort(), 8000)
      try {
        const res = await fetch('/api/tables', { cache: 'no-store', signal: mine.signal })
        if (!res.ok) return
        const data = (await res.json()) as { tables?: Table[] }
        // Only when something changed: a new but equal list would redraw the whole booking form
        // every few seconds, and a tap at that moment felt slow
        if (Array.isArray(data.tables)) {
          const next = data.tables
          setTables((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
        }
      } catch {
        // offline or aborted: keep what is on screen
      } finally {
        clearTimeout(timeout)
      }
    }
    checkNow.current = check
    const timer = setInterval(check, live ? POLL_LIVE_MS : POLL_MS)
    const onVisible = () => {
      if (!document.hidden) check()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    const first = setTimeout(check, 0) // the page itself may be up to a minute old (cached)
    return () => {
      clearInterval(timer)
      clearTimeout(first)
      controller?.abort()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [live])

  return tables
}
