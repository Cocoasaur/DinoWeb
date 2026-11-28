import { useSyncExternalStore } from 'react'

// The free-roam board needs a mouse or trackpad, room, and a visitor who
// hasn't asked for less motion. Everyone else gets the scrolling page.
const BOARD = '(hover: hover) and (pointer: fine) and (min-width: 768px) and (prefers-reduced-motion: no-preference)'

const subscribe = notify => {
  const media = window.matchMedia(BOARD)
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}
const getSnapshot = () => (window.matchMedia(BOARD).matches ? 'board' : 'page')

/** Whether this visit gets the board (outside React). */
export const isBoard = () => typeof window !== 'undefined' && getSnapshot() === 'board'

/** 'board' (free roam) or 'page' (the scrolling page). */
export function useMode() {
  return useSyncExternalStore(subscribe, getSnapshot, () => 'page')
}
