import { gsap, SplitText } from './gsap'
import { noteSplit } from '../lens/units'

// The availability line's loop (loopType): seconds per character typing in,
// and erasing. Both scale with the line's length, so every line types at the
// same pace whatever it says.
export const TYPE_PER_CHAR = 0.019
export const ERASE_PER_CHAR = 0.011

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Splits `el` into letters once (kept, so hover effects and the lens can
 * reuse them) and returns them. Words stay whole for wrapping; each letter
 * sits in a mask of its own (`.split-char-mask`), which the lens bends while
 * the letter animates inside it.
 */
export function splitChars(el) {
  if (!el.__chars) {
    const split = SplitText.create(el, { type: 'words,chars', mask: 'chars', wordsClass: 'split-word', charsClass: 'split-char', aria: 'none' })
    el.__chars = split.chars
  }
  return el.__chars
}

/**
 * The letters `el` types in, one per character, or null when its text isn't
 * in pieces. Display type has its letters already (splitChars); text the lens
 * bends word by word (units.js) has each word split once more into plain
 * letters, inside the word, so the lens still bends words and the caret
 * moves a letter at a time. (Kept on the element.)
 */
export function typeChars(el) {
  if (el.__chars) return el.__chars
  if (el.__typeChars) return el.__typeChars
  const words = [...el.querySelectorAll('.lens-word')]
  if (el.classList.contains('lens-word')) words.unshift(el)
  if (!words.length) return null
  const chars = []
  for (const word of words) {
    const split = SplitText.create(word, { type: 'chars', charsClass: 'type-char', aria: 'none' })
    // Inline, not SplitText's inline-block: a browser reads a run of
    // inline-blocks with a space between each, so a link split into letters
    // was named "r e p o s i t o r y" to a screen reader, and a paragraph
    // spelled out. (Letters only hide and show; nothing moves them.)
    for (const char of split.chars) char.style.display = 'inline'
    chars.push(...split.chars)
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
export function hideText(el) {
  const parts = pieces(el)
  if (parts) {
    for (const part of parts) part.style.visibility = 'hidden'
    el.__shown = 0
    return
  }
  el.__text ??= el.textContent
  el.textContent = ''
}

/** Shows `el`'s text whole again. */
export function showText(el) {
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
export function typeText(el, { speed = 0.045, delay = 0, hold = 0.6 } = {}) {
  // A split element (bent piece by piece) types by showing its pieces in
  // turn, a block caret on the next one, so the pieces stay in place.
  const parts = pieces(el)
  if (parts) return revealText(el, parts, { speed, delay, hold })
  const text = el.__text ?? (el.__text = el.textContent)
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
      if (n !== el.textContent.length) el.textContent = text.slice(0, n)
    },
    onComplete: () => {
      el.textContent = text
      gsap.delayedCall(hold, () => el.classList.remove('is-typing'))
    },
  })
}

function revealText(el, parts, { speed, delay, hold }) {
  if (reduced()) {
    showText(el)
    return null
  }
  gsap.killTweensOf(el.__typing ?? {})
  const state = (el.__typing = { n: 0 })
  let caret = null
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
const hostOf = node => node?.closest?.('[data-beam-host]') ?? node?.closest?.('a, button')

function beamPieces(host) {
  const units = [...host.querySelectorAll('.lens-unit')].filter(el => !el.parentElement.closest('.lens-unit') && (el.textContent.trim() || el.tagName === 'svg'))
  if (units.length) return units
  return host.textContent.trim() ? [host] : []
}

function light(host) {
  const pieces = beamPieces(host)
  if (!pieces.length) return
  const boxes = pieces.map(piece => piece.getBoundingClientRect())
  const left = Math.min(...boxes.map(box => box.left))
  const right = Math.max(...boxes.map(box => box.right))
  const span = Math.max(1, right - left)
  pieces.forEach((piece, i) => {
    const box = boxes[i]
    piece.classList.add('beam')
    piece.style.setProperty('--beam-in', `${(((box.left - left) / span) * BEAM).toFixed(3)}s`)
    piece.style.setProperty('--beam-out', `${(((right - box.right) / span) * BEAM).toFixed(3)}s`)
    piece.style.setProperty('--beam-time', `${Math.max(0.03, (box.width / span) * BEAM).toFixed(3)}s`)
  })
  host.setAttribute('data-beam-host', host.getAttribute('data-beam-host') ?? '')
  host.setAttribute('data-lit', '')
}

const unlight = host => host.removeAttribute('data-lit')

/** Starts the beam on every text button; returns a function that stops it. */
export function startHoverEffects() {
  const over = event => {
    const host = hostOf(event.target)
    if (host && !(event.relatedTarget && host.contains(event.relatedTarget))) light(host)
  }
  const out = event => {
    const host = hostOf(event.target)
    if (host && !(event.relatedTarget && host.contains(event.relatedTarget)) && !host.contains(document.activeElement)) unlight(host)
  }
  const focus = event => {
    const host = hostOf(event.target)
    if (host && event.target.matches?.(':focus-visible')) light(host)
  }
  const blur = event => {
    const host = hostOf(event.target)
    if (host && !host.matches(':hover')) unlight(host)
  }
  document.addEventListener('pointerover', over)
  document.addEventListener('pointerout', out)
  document.addEventListener('focusin', focus)
  document.addEventListener('focusout', blur)
  return () => {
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
export function loopType(el, caret, { hold = 5, typeEach = TYPE_PER_CHAR, eraseEach = ERASE_PER_CHAR, pause = 0.45 } = {}) {
  const parts = splitChars(el)
  let shown = parts.length
  let marked = null
  const draw = n => {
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
