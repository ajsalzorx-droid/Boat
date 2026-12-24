'use client'

import { useEffect, useRef, useState } from 'react'

// Live updates in the browser: one EventSource to /api/live (src/app/api/live/route.ts) for these
// topics; onChange(topic) runs at once when one changes, so the screen reloads what it shows.
//
// Returns whether the stream is really delivering. That is not the same as "the connection
// opened": a proxy or CDN that buffers the stream lets it open and then holds every message back,
// and a screen that trusted the open connection would slow its timed check and look frozen. So the
// server sends a "ready" message on open and a "ping" every 25 s, and this counts as connected only
// while messages keep arriving (STALE_MS). Screens slow their timed check only then; it always
// stays as the fallback.
//
// The browser reconnects by itself after a drop; a hidden tab closes the stream and reopens it
// (and catches up once) when it comes back. background: keep it open in a hidden tab too, for the
// kitchen and weight taker screens, which must ring for a new order while another tab is in front.
export type LiveTopic = 'orders' | 'tables' | 'site'

// Nothing for this long (the server pings every 25 s): treat the stream as not delivering
const STALE_MS = 70_000

export function useLive(topics: LiveTopic[], onChange: (topic: LiveTopic) => void, enabled = true, background = false) {
  const [connected, setConnected] = useState(false)
  const handler = useRef(onChange)
  useEffect(() => {
    handler.current = onChange
  })
  const key = topics.join(',')

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined' || !key) return
    let source: EventSource | null = null
    let lastMessage = 0
    let opened = false
    // Messages stopped arriving (a buffering proxy, a half-open connection): back to the fast
    // timed check until they come again
    const watchdog = setInterval(() => {
      if (lastMessage && Date.now() - lastMessage > STALE_MS) setConnected(false)
    }, 10_000)
    const alive = () => {
      lastMessage = Date.now()
      setConnected(true)
    }
    const open = () => {
      if (source) return
      source = new EventSource(`/api/live?topics=${encodeURIComponent(key)}`)
      // Not source.onopen: an open connection does not prove anything gets through
      source.addEventListener('ready', () => {
        alive()
        // Connected again after a drop (the server also renews every stream every 10 minutes): a
        // change in between was not pushed, so look once now instead of at the next timed check
        if (opened) for (const t of key.split(',')) handler.current(t as LiveTopic)
        opened = true
      })
      source.addEventListener('ping', alive)
      source.onerror = () => setConnected(false) // EventSource retries by itself
      source.addEventListener('change', (e) => {
        alive()
        handler.current((e as MessageEvent<string>).data as LiveTopic)
      })
    }
    const close = () => {
      source?.close()
      source = null
      lastMessage = 0
      opened = false
      setConnected(false)
    }
    const onVisibility = () => {
      if (document.hidden) return background ? undefined : close()
      open()
      for (const t of key.split(',')) handler.current(t as LiveTopic) // missed while hidden: catch up once
    }
    if (!document.hidden || background) open()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(watchdog)
      document.removeEventListener('visibilitychange', onVisibility)
      close()
    }
  }, [key, enabled, background])

  return connected
}
