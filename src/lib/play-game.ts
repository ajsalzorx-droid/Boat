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

export function playGame(e?: MouseEvent) {
  if (!(window as unknown as Record<string, boolean>)[READY]) return // the link's own address opens it
  e?.preventDefault()
  window.dispatchEvent(new Event(GAME_EVENT))
}
