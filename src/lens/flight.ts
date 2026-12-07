// A picture flying between its card on the board and its place in a
// full-screen view (CertView, ProjectView), drawn through the glass by
// createFlight (pictures.ts). These are its two ends and the steps between.
import { coverCrop } from './pictures'
import { flatRect } from './warp'
import { fullOf } from '../content/full'

/** A picture's place at one moment of a flight: its box on screen, the share of its image shown, its corners, and how much the glass bends it. */
export interface Pose {
  box: { left: number; top: number; width: number; height: number }
  crop: number[]
  radius: number
  amount: number
}

export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const absolute = (src: string): string => new URL(src, window.location.href).href

// On its card: cropped to the card's box, rounded like it, bent fully …
// (`picture`: the image whose proportions are cropped, if not the card's
// own: a card the board never showed hasn't loaded its picture yet.)
export function onCard(img: HTMLImageElement, picture: HTMLImageElement | null = img): Pose | null {
  const box = flatRect(img)
  if (!box || !picture?.naturalWidth || !box.width || !box.height) return null
  const scale = box.width / (img.offsetWidth || 1)
  return {
    box,
    crop: coverCrop(picture.naturalWidth / picture.naturalHeight, box.width / box.height),
    radius: (parseFloat(getComputedStyle(img).borderTopLeftRadius) || 0) * scale,
    amount: 1,
  }
}

// … or in the view: whole, rounded as its stylesheet rounds it, bent as the view bends.
export function inView(wrapper: Element, amount: number): Pose {
  const r = wrapper.getBoundingClientRect()
  return { box: { left: r.left, top: r.top, width: r.width, height: r.height }, crop: [0, 0, 1, 1], radius: parseFloat(getComputedStyle(wrapper).borderTopLeftRadius) || 0, amount }
}

export function between(a: Pose, b: Pose, k: number): Pose {
  return {
    box: { left: mix(a.box.left, b.box.left, k), top: mix(a.box.top, b.box.top, k), width: mix(a.box.width, b.box.width, k), height: mix(a.box.height, b.box.height, k) },
    crop: a.crop.map((value, i) => mix(value, b.crop[i], k)),
    radius: mix(a.radius, b.radius, k),
    amount: mix(a.amount, b.amount, k),
  }
}

// `done` once a BentImage wrapper has drawn `src`, in either of its sizes
// (content/full.js), or after a moment, if it never says so: so a flight
// hands over to it without a blink. Returns a cancel.
export function whenDrawn(wrapper: HTMLElement | null | undefined, src: string, done: () => void): () => void {
  const sizes = [absolute(src), absolute(fullOf(src))]
  const drawn = () => sizes.includes(wrapper?.querySelector('canvas')?.dataset.drawnSrc ?? '')
  if (!wrapper || drawn()) {
    done()
    return () => {}
  }
  let timer = 0
  const stop = () => {
    window.clearTimeout(timer)
    wrapper?.removeEventListener('bent:drawn', check)
  }
  const finish = () => {
    stop()
    done()
  }
  const check = () => { if (drawn()) finish() }
  wrapper.addEventListener('bent:drawn', check)
  timer = window.setTimeout(finish, 900)
  return stop
}
