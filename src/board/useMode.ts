import { useSyncExternalStore } from 'react'

// Two separate questions:
// - how you move around (the mode): the free-roam board, dragged by mouse
//   or by finger, for everyone except a visitor who has asked for less
//   motion, who gets one plain scrolling page;
// - how the sections are laid out (the layout): the board's wide layouts
//   need a mouse or trackpad and room; phones and tablets get the narrow,
//   stacked layouts ('page'), on the board as on the scrolling page.
const BOARD = '(prefers-reduced-motion: no-preference)'
const WIDE = '(hover: hover) and (pointer: fine) and (min-width: 768px)'

export type Mode = 'board' | 'page'

const store = (query: string) => {
  const subscribe = (notify: () => void) => {
    const media = window.matchMedia(query)
    media.addEventListener('change', notify)
    return () => media.removeEventListener('change', notify)
  }
  const matches = () => window.matchMedia(query).matches
  return { subscribe, matches }
}
const board = store(BOARD)
const wide = store(WIDE)
// (Either changing changes the layout.)
const subscribeBoth = (notify: () => void) => {
  const a = board.subscribe(notify)
  const b = wide.subscribe(notify)
  return () => {
    a()
    b()
  }
}

const modeNow = (): Mode => (board.matches() ? 'board' : 'page')
const layoutNow = (): Mode => (board.matches() && wide.matches() ? 'board' : 'page')

/** Whether this visit gets the board (outside React). */
export const isBoard = (): boolean => typeof window !== 'undefined' && modeNow() === 'board'

/** 'board' (free roam, by mouse or by finger) or 'page' (the scrolling page). */
export function useMode(): Mode {
  return useSyncExternalStore(board.subscribe, modeNow, (): Mode => 'page')
}

/** 'board' (the wide layouts) or 'page' (phones and tablets: the narrow, stacked ones). */
export function useLayout(): Mode {
  return useSyncExternalStore(subscribeBoth, layoutNow, (): Mode => 'page')
}
