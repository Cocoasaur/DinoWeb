import { gsap, SplitText } from './gsap'
import { noteSplit } from '../lens/units'

// The availability line's loop (loopType): seconds per character typing in,
// and erasing. Both scale with the line's length, so every line types at the
// same pace whatever it says.
export const TYPE_PER_CHAR = 0.019
export const ERASE_PER_CHAR = 0.011

/** An element whose text this module has split or typed: what it keeps on the element. */
export type TextEl = HTMLElement & {
  /** Its letters, split once (splitChars). */
  __chars?: HTMLElement[]
  /** Its words' letters, for typing (typeChars). */
  __typeChars?: HTMLElement[]
  /** How many of its pieces show. */
  __shown?: number
  /** Its whole text, while plain text is typed. */
  __text?: string
  /** The typing tween's state. */
  __typing?: { n: number }
}

/** A typing effect's handle (loopType). */
export interface TypeLoop {
  play(): void
  pause(): void
  reset(): void
  stop(): void
}

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Splits `el` into letters once (kept, so hover effects and the lens can
 * reuse them) and returns them. Words stay whole for wrapping; each letter
 * sits in a mask of its own (`.split-char-mask`), which the lens bends while
 * the letter animates inside it.
 */
export function splitChars(el: TextEl): HTMLElement[] {
  if (!el.__chars) {
    const split = SplitText.create(el, { type: 'words,chars', mask: 'chars', wordsClass: 'split-word', charsClass: 'split-char', aria: 'none' })
    el.__chars = split.chars as HTMLElement[]
  }
  return el.__chars
}

/**
 * The letters `el` types in, one per character, or null when its text isn't
 * in pieces. Display type has its letters already (splitChars); text the lens
 * bends word by word (units.ts) has each word split once more into plain
 * letters, inside the word, so the lens still bends words and the caret
 * moves a letter at a time. (Kept on the element.)
 */
export function typeChars(el: TextEl): HTMLElement[] | null {
  if (el.__chars) return el.__chars
  if (el.__typeChars) return el.__typeChars
  const words = [...el.querySelectorAll<HTMLElement>('.lens-word')]
  if (el.classList.contains('lens-word')) words.unshift(el)
  if (!words.length) return null
  const chars: HTMLElement[] = []
  for (const word of words) {
    const split = SplitText.create(word, { type: 'chars', charsClass: 'type-char', aria: 'none' })
    // Inline, not SplitText's inline-block: a browser reads a run of
    // inline-blocks with a space between each, so a link split into letters
    // was named "r e p o s i t o r y" to a screen reader, and a paragraph
    // spelled out. (Letters only hide and show; nothing moves them.)
    const letters = split.chars as HTMLElement[]
    for (const char of letters) char.style.display = 'inline'
    chars.push(...letters)
  }
  // (The block hasn't moved: the lens needn't measure it again.)
  const block = el.closest('[data-lens]')
  if (block) noteSplit(block)
  el.__typeChars = chars
  return chars
}

// The pieces a split element's text types in (letters), or null when it is
// plain text.
const pieces = typeChars

/** Hides `el`'s text until it is typed in (keeping a split element's pieces). */
export function hideText(el: TextEl): void {
  const parts = pieces(el)
  if (parts) {
    for (const part of parts) part.style.visibility = 'hidden'
    el.__shown = 0
    return
  }
  el.__text ??= el.textContent ?? ''
  el.textContent = ''
}

/** Shows `el`'s text whole again. */
export function showText(el: TextEl): void {
  const parts = pieces(el)
  if (parts) {
    for (const part of parts) {
      part.style.visibility = ''
      part.removeAttribute('data-caret')
    }
    el.__shown = parts.length
  } else if (el.__text != null) el.textContent = el.__text
}

/**
 * Types `el`'s text out again, character by character, behind a block caret:
 * the CRT typing effect, `speed` seconds a character (so it takes as long as
 * the text is long). Returns the tween (or null when motion is reduced).
 */
export function typeText(el: TextEl, { speed = 0.045, delay = 0, hold = 0.6 }: { speed?: number; delay?: number; hold?: number } = {}): gsap.core.Tween | null {
  // A split element (bent piece by piece) types by showing its pieces in
  // turn, a block caret on the next one, so the pieces stay in place.
  const parts = pieces(el)
  if (parts) return revealText(el, parts, { speed, delay, hold })
  const text = el.__text ?? (el.__text = el.textContent ?? '')
  if (reduced()) {
    el.textContent = text
    return null
  }
  gsap.killTweensOf(el.__typing ?? {})
  const state = (el.__typing = { n: 0 })
  el.classList.add('is-typing')
  el.textContent = ''
  return gsap.to(state, {
    n: text.length,
    duration: text.length * speed,
    delay,
    ease: 'none',
    onUpdate: () => {
      const n = Math.round(state.n)
      if (n !== (el.textContent ?? '').length) el.textContent = text.slice(0, n)
    },
    onComplete: () => {
      el.textContent = text
      gsap.delayedCall(hold, () => el.classList.remove('is-typing'))
    },
  })
}

function revealText(el: TextEl, parts: HTMLElement[], { speed, delay, hold }: { speed: number; delay: number; hold: number }): gsap.core.Tween | null {
  if (reduced()) {
    showText(el)
    return null
  }
  gsap.killTweensOf(el.__typing ?? {})
  const state = (el.__typing = { n: 0 })
  let caret: HTMLElement | null = null
  // (Only the letters whose state changed are written.)
  let shown = el.__shown ?? parts.length
  const draw = () => {
    const n = Math.round(state.n)
    if (n !== shown) {
      for (let i = Math.min(n, shown); i < Math.max(n, shown); i++) parts[i].style.visibility = i < n ? '' : 'hidden'
      shown = el.__shown = n
    }
    const next = parts[n] ?? null
    if (next !== caret) {
      caret?.removeAttribute('data-caret')
      next?.setAttribute('data-caret', '')
      caret = next
    }
  }
  // (From hidden: the letters it starts with all hide.)
  for (let i = 0; i < shown; i++) parts[i].style.visibility = 'hidden'
  shown = el.__shown = 0
  draw()
  return gsap.to(state, {
    n: parts.length,
    duration: parts.length * speed,
    delay,
    ease: 'none',
    onUpdate: draw,
    onComplete: () => {
      draw()
      gsap.delayedCall(hold, () => caret?.removeAttribute('data-caret'))
    },
  })
}

// Beam redraw: every text button (a link, a button with words, a project
// card's title), pointed at or focused, is redrawn by the CRT's beam: a
// phosphor line along its baseline, left to right, lighting each piece of
// its text as it passes; let go, it retraces right to left (index.css,
// .beam). The pieces are the lens's bend pieces where the text is split, so
// the line bends with it; plain text is one piece.
const BEAM = 0.25 // seconds to cross the whole text

// A beam host: a project card (data-beam-host), else the link or button.
const hostOf = (node: EventTarget | null): HTMLElement | null => (node instanceof Element ? (node.closest<HTMLElement>('[data-beam-host]') ?? node.closest<HTMLElement>('a, button')) : null)

function beamPieces(host: HTMLElement): HTMLElement[] {
  const units = [...host.querySelectorAll<HTMLElement>('.lens-unit')].filter(el => !el.parentElement?.closest('.lens-unit') && (el.textContent?.trim() || el.tagName === 'svg'))
  if (units.length) return units
  return host.textContent?.trim() ? [host] : []
}

// A host that is its own piece (its text not split) may be padded (a
// finger-sized button, a menu row): its line goes under its letters, not
// along its box's foot, which a hairline may run along.
function underText(host: HTMLElement, box: DOMRect): void {
  const range = document.createRange()
  range.selectNodeContents(host)
  const text = range.getBoundingClientRect()
  // (Measured as drawn; the line is laid out in the host's own px.)
  const scale = box.width / (host.offsetWidth || box.width || 1)
  if (!text.width || !scale) return
  host.style.setProperty('--beam-x', `${((text.left - box.left) / scale).toFixed(1)}px`)
  host.style.setProperty('--beam-lift', `${Math.max(0, (box.bottom - text.bottom) / scale).toFixed(1)}px`)
  host.style.setProperty('--beam-w', `${(text.width / scale).toFixed(1)}px`)
}

function light(host: HTMLElement): void {
  const pieces = beamPieces(host)
  if (!pieces.length) return
  const boxes = pieces.map(piece => piece.getBoundingClientRect())
  // (Split since it was last lit: its pieces must not inherit the host's offsets.)
  if (pieces[0] !== host) for (const name of ['--beam-x', '--beam-lift', '--beam-w']) host.style.removeProperty(name)
  const left = Math.min(...boxes.map(box => box.left))
  const right = Math.max(...boxes.map(box => box.right))
  const span = Math.max(1, right - left)
  pieces.forEach((piece, i) => {
    const box = boxes[i]
    if (piece === host) underText(host, box)
    piece.classList.add('beam')
    piece.style.setProperty('--beam-in', `${(((box.left - left) / span) * BEAM).toFixed(3)}s`)
    piece.style.setProperty('--beam-out', `${(((right - box.right) / span) * BEAM).toFixed(3)}s`)
    piece.style.setProperty('--beam-time', `${Math.max(0.03, (box.width / span) * BEAM).toFixed(3)}s`)
  })
  host.setAttribute('data-beam-host', host.getAttribute('data-beam-host') ?? '')
  host.setAttribute('data-lit', '')
}

const unlight = (host: HTMLElement) => host.removeAttribute('data-lit')

// Pressed: anything that can be clicked answers the moment it is held, before
// the click: its words light up at once and dip a pixel, a picture dims
// (pictures.ts), all from `data-pressed` on the host (index.css). Seen for
// PRESS_LEAST at the least, however quick the tap; gone the moment the press
// turns into a drag, whose first PRESS_SLIP px are a hand's wobble.
const PRESS_LEAST = 110 // ms
const PRESS_SLIP = 8 // px

function startPressEffects(): () => void {
  let held: { host: HTMLElement; id: number; x: number; y: number; at: number } | null = null
  const timers = new Map<HTMLElement, number>()
  const show = (host: HTMLElement, on: boolean) => {
    window.clearTimeout(timers.get(host))
    timers.delete(host)
    host.toggleAttribute('data-pressed', on)
    // (A picture is drawn by the glass, which only draws again when asked.)
    document.dispatchEvent(new Event('lens:repaint'))
  }
  const letGo = (wait: number) => {
    if (!held) return
    const { host } = held
    held = null
    if (wait > 0) timers.set(host, window.setTimeout(() => show(host, false), wait))
    else show(host, false)
  }
  const down = (event: PointerEvent) => {
    letGo(0)
    const host = event.button === 0 ? hostOf(event.target) : null
    if (!host || host.matches(':disabled')) return
    held = { host, id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now() }
    show(host, true)
  }
  const move = (event: PointerEvent) => {
    if (held?.id === event.pointerId && Math.hypot(event.clientX - held.x, event.clientY - held.y) > PRESS_SLIP) letGo(0)
  }
  const up = (event: PointerEvent) => {
    if (held?.id === event.pointerId) letGo(PRESS_LEAST - (performance.now() - held.at))
  }
  const cancel = () => letGo(0)
  document.addEventListener('pointerdown', down)
  document.addEventListener('pointermove', move, { passive: true })
  document.addEventListener('pointerup', up)
  document.addEventListener('pointercancel', cancel)
  window.addEventListener('blur', cancel)
  return () => {
    letGo(0)
    for (const [host, timer] of timers) {
      window.clearTimeout(timer)
      host.removeAttribute('data-pressed')
    }
    document.removeEventListener('pointerdown', down)
    document.removeEventListener('pointermove', move)
    document.removeEventListener('pointerup', up)
    document.removeEventListener('pointercancel', cancel)
    window.removeEventListener('blur', cancel)
  }
}

/** Starts the beam and the press on every text button; returns a function that stops them. */
export function startHoverEffects(): () => void {
  const stopPress = startPressEffects()
  const over = (event: PointerEvent) => {
    const host = hostOf(event.target)
    if (host && !(event.relatedTarget instanceof Node && host.contains(event.relatedTarget))) light(host)
  }
  const out = (event: PointerEvent) => {
    const host = hostOf(event.target)
    if (host && !(event.relatedTarget instanceof Node && host.contains(event.relatedTarget)) && !host.contains(document.activeElement)) unlight(host)
  }
  const focus = (event: FocusEvent) => {
    const host = hostOf(event.target)
    if (host && event.target instanceof Element && event.target.matches(':focus-visible')) light(host)
  }
  const blur = (event: FocusEvent) => {
    const host = hostOf(event.target)
    if (host && !host.matches(':hover')) unlight(host)
  }
  document.addEventListener('pointerover', over)
  document.addEventListener('pointerout', out)
  document.addEventListener('focusin', focus)
  document.addEventListener('focusout', blur)
  return () => {
    stopPress()
    document.removeEventListener('pointerover', over)
    document.removeEventListener('pointerout', out)
    document.removeEventListener('focusin', focus)
    document.removeEventListener('focusout', blur)
  }
}

/**
 * Types `el`'s text back and forth for as long as it runs: it holds whole
 * for `hold` seconds with `caret` (an element right after the text) blinking
 * at its end, erases letter by letter, and types itself in again, a block
 * caret on the next letter meanwhile, `typeEach` / `eraseEach` seconds a
 * letter (so a longer line takes longer, at the same pace). Letters only
 * hide, so the line never reflows and stays bent where it is. Starts whole;
 * returns { play, pause, reset, stop }: reset puts it back whole at the start
 * of its hold (for when it goes out of sight: never left half-erased), stop
 * shows it whole for good. With reduced motion it stays whole.
 */
export function loopType(el: TextEl, caret: HTMLElement | null, { hold = 5, typeEach = TYPE_PER_CHAR, eraseEach = ERASE_PER_CHAR, pause = 0.45 }: { hold?: number; typeEach?: number; eraseEach?: number; pause?: number } = {}): TypeLoop {
  const parts = splitChars(el)
  let shown = parts.length
  let marked: HTMLElement | null = null
  const draw = (n: number) => {
    n = Math.round(n)
    if (n === shown) return
    parts.forEach((part, i) => {
      const visible = i < n
      if ((i < shown) !== visible) part.style.visibility = visible ? '' : 'hidden'
    })
    shown = n
    const next = parts[n] ?? null
    if (next !== marked) {
      marked?.removeAttribute('data-caret')
      next?.setAttribute('data-caret', '')
      marked = next
    }
    // The blinking caret only stands at the end of the whole line.
    if (caret) caret.style.visibility = next ? 'hidden' : ''
  }
  const whole = () => {
    for (const part of parts) part.style.visibility = ''
    marked?.removeAttribute('data-caret')
    marked = null
    shown = parts.length
    if (caret) caret.style.visibility = ''
  }
  if (reduced()) return { play() {}, pause() {}, reset: whole, stop: whole }
  const state = { n: parts.length }
  const timeline = gsap.timeline({ repeat: -1, paused: true })
    .to(state, { n: 0, duration: parts.length * eraseEach, ease: 'none', onUpdate: () => draw(state.n) }, hold)
    .to(state, { n: parts.length, duration: parts.length * typeEach, ease: 'none', onUpdate: () => draw(state.n) }, `+=${pause}`)
  return {
    play: () => timeline.play(),
    pause: () => timeline.pause(),
    reset() {
      timeline.pause(0)
      state.n = parts.length
      whole()
    },
    stop() {
      timeline.kill()
      whole()
    },
  }
}
