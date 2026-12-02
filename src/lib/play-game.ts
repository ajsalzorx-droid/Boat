'use client'

import type { MouseEvent } from 'react'

// "Play & Win" (the navbar) opens Catbo Racing, the game whose discount goes on the bill.
// The game is a popup over the page (src/components/FloatingActions.tsx): where it is on the page,
// the link opens it right there (GAME_EVENT); where it isn't (the booking page, the 360 view...),
// the link goes to the homepage with ?play=game, which opens it.
export const GAME_EVENT = 'boat:play-game'
export const GAME_HREF = '/?play=game'
// The Play & Win page: the rewards, and the big Play button (the navbar links here)
export const REWARDS_HREF = '/play-win'
const READY = '__boatGameReady'

// FloatingActions says whether the game can open on this page
export function setGameReady(ready: boolean) {
  ;(window as unknown as Record<string, boolean>)[READY] = ready
}

// A discount claim still being played when the game was closed: { leftAt } (ms). FloatingActions
// shows "Your race is still on" with a countdown until CLAIM_AWAY_MINUTES have passed
export const LIVE_KEY = 'catbo-live'
export function markGameLeft() {
  try {
    localStorage.setItem(LIVE_KEY, JSON.stringify({ leftAt: Date.now() }))
  } catch {}
}
export function clearGameLeft() {
  try {
    localStorage.removeItem(LIVE_KEY)
  } catch {}
}
export function readGameLeft(): number | null {
  try {
    const v = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null')
    return v && typeof v.leftAt === 'number' ? v.leftAt : null
  } catch {
    return null
  }
}

export function playGame(e?: MouseEvent) {
  if (!(window as unknown as Record<string, boolean>)[READY]) return // the link's own address opens it
  e?.preventDefault()
  window.dispatchEvent(new Event(GAME_EVENT))
}
