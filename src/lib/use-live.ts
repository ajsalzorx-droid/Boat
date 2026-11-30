'use client'

import { useEffect, useRef, useState } from 'react'

// Live updates in the browser: one EventSource to /api/live (src/app/api/live/route.ts) for these
// topics; onChange(topic) runs at once when one changes, so the screen reloads what it shows.
// Returns whether the stream is connected: screens then slow their timed check (it stays as the
// fallback). The browser reconnects by itself after a drop; a hidden tab closes the stream and
// reopens it (and catches up once) when it comes back.
export type LiveTopic = 'orders' | 'tables' | 'site'

export function useLive(topics: LiveTopic[], onChange: (topic: LiveTopic) => void, enabled = true) {
  const [connected, setConnected] = useState(false)
  const handler = useRef(onChange)
  useEffect(() => {
    handler.current = onChange
  })
  const key = topics.join(',')

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined' || !key) return
    let source: EventSource | null = null
    const open = () => {
      if (source) return
      source = new EventSource(`/api/live?topics=${encodeURIComponent(key)}`)
      source.onopen = () => setConnected(true)
      source.onerror = () => setConnected(false) // EventSource retries by itself
      source.addEventListener('change', (e) => handler.current((e as MessageEvent<string>).data as LiveTopic))
    }
    const close = () => {
      source?.close()
      source = null
      setConnected(false)
    }
    const onVisibility = () => {
      if (document.hidden) return close()
      open()
      for (const t of key.split(',')) handler.current(t as LiveTopic) // missed while hidden: catch up once
    }
    if (!document.hidden) open()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      close()
    }
  }, [key, enabled])

  return connected
}
