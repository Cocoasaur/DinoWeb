import { gsap } from './gsap'
import { splitUnits, unitsOf } from '../lens/units'
import { typeChars } from './text'

// How close (a share of the screen's height) a line may come to the scroll
// box's edge before it types itself out: far enough that it is gone before
// the box would slice it.
// (The lens hides a view's hairlines in the same band: warp.ts SCROLL_EDGE.)
const EDGE = 0.03
// Seconds per character: typing a line in, and typing it out. Both scale
// with the line's length, so every line runs at the same pace.
export const TYPE = 0.012
export const ERASE = 0.005
// Pieces whose tops are this close (px) are on one line.
const SAME_LINE = 4

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// `el`'s top in `scroller`'s content (flat layout, before the lens's bend).
interface Line { pieces: HTMLElement[]; top: number; bottom: number }

function topIn(el: HTMLElement, scroller: HTMLElement): number | null {
  let y = 0
  for (let node: HTMLElement | null = el; node && node !== scroller; node = node.offsetParent as HTMLElement | null) {
    if (!node.offsetParent) return null
    y += node.offsetTop
  }
  return y
}

// The scroller's lines: each { pieces (in reading order), top, bottom }. A
// piece is a letter (of a word the lens bends, or of display type), or for
// what has no letters (a bullet, a chip, a button) the element itself.
function linesOf(scroller: HTMLElement): Line[] {
  splitUnits(scroller)
  const lines: Line[] = []
  for (const block of scroller.querySelectorAll<HTMLElement>('[data-lens]')) {
    // (A block inside another is a piece of that one.)
    const outer = block.parentElement?.closest('[data-lens]')
    if (outer && scroller.contains(outer)) continue
    const units: HTMLElement[] = block.dataset.lens === 'words' ? unitsOf(block) : []
    const placed = (units.length ? units : [block]).flatMap(el => {
      const top = topIn(el, scroller)
      return top === null || !el.offsetHeight ? [] : [{ el, top, bottom: top + el.offsetHeight }]
    })
    let line: Line | null = null
    for (const piece of placed) {
      if (!line || Math.abs(piece.top - line.top) > SAME_LINE) {
        line = { pieces: [], top: piece.top, bottom: piece.bottom }
        lines.push(line)
      }
      // (A word types letter by letter, inside the word the lens bends.)
      const letters = piece.el.classList.contains('lens-word') ? typeChars(piece.el) : null
      line.pieces.push(...(letters?.length ? letters : [piece.el]))
      line.bottom = Math.max(line.bottom, piece.bottom)
    }
  }
  return lines
}

/**
 * Types a scroll box's text out, line by line, as it scrolls towards the
 * box's edge, and back in as it comes away: the CRT way, a block caret
 * running along the line a letter at a time, rather than letting the edge
 * slice it. Letters only hide (no reflow), so bent lines stay where they
 * are. `delay` waits for an entrance to finish first. Returns a function
 * that stops it (everything shown again). Nothing happens with reduced
 * motion or when the box doesn't scroll.
 */
/** A line as it types: how much of it shows, and the tween moving it. */
interface TypedLine extends Line {
  state: { n: number; moving: boolean }
  shown: number
  inside: boolean
  caret: HTMLElement | null
  tween: gsap.core.Tween | null
}

export function scrollType(scroller: HTMLElement | null, { delay = 0 }: { delay?: number } = {}): () => void {
  if (!scroller || reduced()) return () => {}
  let lines: TypedLine[] = []
  let frame = 0
  let stopped = false
  let started = false

  // (Only the letters whose state changed are written.)
  const draw = (line: TypedLine) => {
    const n = Math.round(line.state.n)
    if (n !== line.shown) {
      for (let i = Math.min(n, line.shown); i < Math.max(n, line.shown); i++) line.pieces[i].style.visibility = i < n ? '' : 'hidden'
      line.shown = n
    }
    // The caret on the first hidden letter, while the line is changing.
    const next = line.state.moving && n < line.pieces.length ? line.pieces[n] : null
    if (next !== line.caret) {
      line.caret?.removeAttribute('data-caret')
      next?.setAttribute('data-caret', '')
      line.caret = next
    }
  }

  const set = (line: TypedLine, inside: boolean, now = false) => {
    if (line.inside === inside) return
    line.inside = inside
    line.tween?.kill()
    const to = inside ? line.pieces.length : 0
    if (now) {
      line.state.n = to
      line.state.moving = false
      draw(line)
      return
    }
    line.state.moving = true
    line.tween = gsap.to(line.state, {
      n: to,
      duration: Math.abs(to - line.state.n) * (inside ? TYPE : ERASE),
      ease: 'none',
      onUpdate: () => draw(line),
      onComplete: () => {
        line.state.moving = false
        draw(line)
      },
    })
  }

  const check = (now = false) => {
    frame = 0
    if (stopped) return
    const edge = window.innerHeight * EDGE
    const top = scroller.scrollTop + edge
    const bottom = scroller.scrollTop + scroller.clientHeight - edge
    for (const line of lines) set(line, line.top >= top && line.bottom <= bottom, now)
  }
  const onScroll = () => { if (!frame) frame = requestAnimationFrame(() => check()) }

  const showAll = () => {
    for (const line of lines) {
      line.tween?.kill()
      line.caret?.removeAttribute('data-caret')
      for (let i = line.shown; i < line.pieces.length; i++) line.pieces[i].style.visibility = ''
      line.shown = line.pieces.length
    }
  }
  const measure = () => {
    if (stopped) return
    showAll()
    // (Only where the box really scrolls: not the phone's one long page.)
    if (getComputedStyle(scroller).overflowY === 'visible') {
      lines = []
      return
    }
    lines = linesOf(scroller).map(line => ({ ...line, state: { n: line.pieces.length, moving: false }, shown: line.pieces.length, inside: true, caret: null, tween: null }))
    check(true)
  }

  const sizes = new ResizeObserver(() => { if (started) measure() })
  const start = gsap.delayedCall(delay, () => {
    started = true
    measure()
    scroller.addEventListener('scroll', onScroll, { passive: true })
    sizes.observe(scroller)
    for (const child of scroller.children) sizes.observe(child)
    document.fonts?.ready.then(measure)
  })

  return () => {
    stopped = true
    start.kill()
    cancelAnimationFrame(frame)
    scroller.removeEventListener('scroll', onScroll)
    sizes.disconnect()
    showAll()
  }
}
