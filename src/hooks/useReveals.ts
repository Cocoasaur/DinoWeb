import { useEffect, type DependencyList, type RefObject } from 'react'
import { gsap } from '../motion/gsap'
import { splitChars, typeText, hideText } from '../motion/text'
import { splitUnits } from '../lens/units'
import { whenBooted } from '../boot'
import { pageScroller, onPageScroll } from '../lens/scroller'

// How far (a share of the block's width) a sliding entrance's mask reaches
// past the block's sides. The glass bends text near its rim outwards, past
// the block's own box; a mask flush with the box sliced those words off
// while the entrance played.
export const REVEAL_BLEED = 0.2
const BLEED = `${REVEAL_BLEED * -100}%`
// The same above a block, for masks that open downwards: near the top of the
// glass the bend carries a block's first line up past its box, and a mask
// flush with the box's top sliced it (home's "species · frontend developer"
// row, cut off until its entrance ended). A mask that starts empty opens
// from this far above the box to this far below it. A share of the box
// alone fell short on a short box (that same row, sliced again on a
// 1440 × 820 screen): the lift is the glass's, in screen terms, so the
// bleed also reaches TOP_BLEED_EM above it. (Every inset that tweens is
// written calc(share + em), so GSAP matches their numbers one for one.)
const TOP_BLEED_EM = 3
const TOP_BLEED = `calc(-25% - ${TOP_BLEED_EM}em)`
const SHUT = `calc(125% + ${TOP_BLEED_EM}em)` // a bottom inset that, with TOP_BLEED on top, shows nothing
/** An open bottom inset (`share` % below the box), written as SHUT is. */
const open = (share: number) => `calc(${share}% + 0em)`

// Entrances for anything marked data-r, by kind. They move the element
// through CSS variables read by its `translate` and `scale` (sections.css),
// because the lens owns `transform`.
const REVEALS: Record<string, { from: gsap.TweenVars; to: gsap.TweenVars; duration: number; ease: string }> = {
  up: { from: { clipPath: `inset(${TOP_BLEED} ${BLEED} ${SHUT} ${BLEED})`, '--ry': '0.7em' }, to: { clipPath: `inset(${TOP_BLEED} ${BLEED} ${open(-20)} ${BLEED})`, '--ry': '0em' }, duration: 0.9, ease: 'power4.out' },
  rule: { from: { '--rsx': 0 }, to: { '--rsx': 1 }, duration: 1.1, ease: 'power4.inOut' },
  fade: { from: { autoAlpha: 0 }, to: { autoAlpha: 1 }, duration: 0.5, ease: 'steps(4)' },
  pop: { from: { '--rs': 0 }, to: { '--rs': 1 }, duration: 0.45, ease: 'steps(3)' },
}
const CLEAR = ['--ry', '--rs', '--rsx', 'clip-path', 'opacity', 'visibility']

// Kinds that animate the element's insides rather than the element itself.
type Entrance = (el: HTMLElement, delay: number) => gsap.core.Tween | null
const INSIDE: Record<string, Entrance> = {
  // Letters rise out of their word, each a beat after the last.
  chars(el, delay) {
    const chars = splitChars(el)
    return gsap.from(chars, { yPercent: 115, rotate: 6, duration: 1.05, ease: 'crt', stagger: Math.min(0.03, 0.6 / chars.length), delay })
  },
  // Text types itself in behind a block caret, the CRT way. (Still called
  // "scramble" in the markup: data-r="scramble".)
  scramble(el, delay) {
    // (Split into its bend pieces first, so the typing shows them in turn
    // rather than rewriting the text under them.)
    const block = el.closest('[data-lens="words"]')
    if (block) splitUnits(block)
    hideText(el)
    return typeText(el, { speed: 0.03, delay, hold: 0.3 })
  },
  // A hairline draws itself across.
  draw(el, delay) {
    return gsap.fromTo(el, { scaleX: 0 }, { scaleX: 1, duration: 1.2, ease: 'power4.inOut', delay, clearProps: 'transform' })
  },
  // A block slides up out of a mask.
  lines(el, delay) {
    return gsap.fromTo(el, { clipPath: `inset(${TOP_BLEED} ${BLEED} ${SHUT} ${BLEED})`, '--ry': '0.9em' }, { clipPath: `inset(${TOP_BLEED} ${BLEED} ${open(-25)} ${BLEED})`, '--ry': '0em', duration: 1, ease: 'crt', delay, onComplete: () => { el.style.removeProperty('clip-path'); el.style.removeProperty('--ry') } })
  },
}
const MAX_ANIMATED = 16

// Whether the board is moving past `el` rather than arriving at it: flying
// elsewhere, zoomed out (everything tiny), or dragged, flung or panned
// there by hand. Then it simply shows: an entrance seen in passing only
// looks half-built. (A drag caught the sliding mask mid-sweep, which read as
// text sliced in half.) A flight to a section still plays its entrances.
// (The board coasts on after a drag is let go, and a wheel pans it: for this
// long (ms) after either, it still counts as moved by hand.)
const HAND_COAST_MS = 700
let handAt = -Infinity
// The same on the scrolling page (phones): what a fling or a fast swipe
// carries into view simply shows, and an entrance still playing as one
// starts jumps to its end. (A row of the toolkit caught mid-sweep, its tiles
// cut off halfway down, read as the page failing to load.) Fast is past
// FLING_SPEED px a millisecond (a reading pace is well under 1), and stays
// fast for FLING_HOLD_MS after it slows.
const FLING_SPEED = 1.5
const FLING_HOLD_MS = 250
let flingUntil = -Infinity
function passing(el: Element, destination: Element | null): boolean {
  const html = document.documentElement
  if (!html.hasAttribute('data-board')) return performance.now() < flingUntil
  if (html.hasAttribute('data-far') || html.hasAttribute('data-overview')) return true
  if (html.hasAttribute('data-flying')) return !destination?.contains(el)
  return html.hasAttribute('data-dragging') || performance.now() - handAt < HAND_COAST_MS
}

/**
 * Plays each [data-r] element's entrance the first time it scrolls into
 * view. Elements that arrive together are staggered in document order.
 * `data-delay` adds seconds. With reduced motion everything simply shows.
 * On the board, a flight to a section plays its entrances on the way, so
 * they are done by the time it lands; whatever the camera only passes
 * shows at once.
 */
export function useReveals(rootRef: RefObject<HTMLElement | null>, { disabled = false, deps = [] }: { disabled?: boolean; deps?: DependencyList } = {}): void {
  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const pending = [...root.querySelectorAll<HTMLElement>('[data-r]:not([data-shown])')]
    if (disabled) {
      for (const el of pending) el.dataset.shown = ''
      return undefined
    }
    let queue: HTMLElement[] = []
    let frame = 0
    // Entrances under way, to finish at once if a fling starts. (Not the
    // typing, which shows its text in turn rather than sliding it.)
    let live = new Set<gsap.core.Tween>()
    const playing = (tween: gsap.core.Tween | null, kind?: string) => {
      if (!tween || kind === 'scramble' || typeof tween.progress !== 'function') return
      for (const done of live) if (done.progress() >= 1) live.delete(done)
      live.add(tween)
    }
    // How fast the page scrolls (phones): fast, and what arrives shows.
    let lastY = pageScroller().scrollTop
    let lastAt = performance.now()
    const stopScroll = onPageScroll(() => {
      if (document.documentElement.hasAttribute('data-board')) return
      const y = pageScroller().scrollTop
      const at = performance.now()
      const speed = Math.abs(y - lastY) / Math.max(1, at - lastAt)
      lastY = y
      lastAt = at
      if (speed < FLING_SPEED) return
      if (at >= flingUntil) {
        for (const tween of live) tween.progress(1)
        live = new Set()
      }
      flingUntil = at + FLING_HOLD_MS
    })
    let destination: Element | null = null // the section a flight is landing on
    let landing = false // this batch is a flight's destination: built quickly
    const flush = () => {
      frame = 0
      const batch = queue.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      queue = []
      const quick = landing
      landing = false
      const step = Math.min(quick ? 0.03 : 0.06, 0.9 / Math.max(batch.length, 1))
      let animated = 0
      batch.forEach(el => {
        // Past the first few of a batch, things simply appear: dozens of
        // entrances at once would cost more than they show. So does
        // whatever the camera only passes.
        if (el.dataset.shown !== undefined) return
        el.dataset.shown = ''
        if (animated >= MAX_ANIMATED || (!quick && passing(el, destination))) return
        const index = animated++
        const delay = index * step + (quick ? Math.min(0.3, Number(el.dataset.delay || 0)) : Number(el.dataset.delay || 0))
        const kind = el.dataset.r ?? ''
        const inside = INSIDE[kind]
        if (inside) {
          playing(inside(el, delay), kind)
          return
        }
        const { from, to, duration, ease } = REVEALS[kind] ?? REVEALS.fade
        playing(gsap.fromTo(el, from, { ...to, duration, ease, delay, onComplete: () => { for (const name of CLEAR) el.style.removeProperty(name) } }))
      })
    }
    const seen = (entries: IntersectionObserverEntry[]) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        observer.unobserve(entry.target)
        queue.push(entry.target as HTMLElement)
      }
      if (queue.length && !frame) frame = requestAnimationFrame(flush)
    }
    // On the board, a little ahead of the glass (a drag brings things in
    // already building); on the scrolling page, once well into view.
    const html = document.documentElement
    const margin = () => (html.hasAttribute('data-board') ? '15% 0px 15% 0px' : '0px 0px -8% 0px')
    let observer = new IntersectionObserver(seen, { rootMargin: margin() })
    let booted = false
    const watch = () => { for (const el of root.querySelectorAll('[data-r]:not([data-shown])')) observer.observe(el) }
    // (Not under the boot screen: entrances wait for it to clear.)
    const cancel = whenBooted(() => {
      booted = true
      watch()
    })
    // Switching between the board and the page: watch with the other margin.
    let board = html.hasAttribute('data-board')
    const modes = new MutationObserver(() => {
      if (html.hasAttribute('data-board') === board) return
      board = !board
      observer.disconnect()
      observer = new IntersectionObserver(seen, { rootMargin: margin() })
      if (booted) watch()
    })
    modes.observe(html, { attributes: true, attributeFilter: ['data-board'] })
    // When the board was last moved by hand (passing): a drag, while it
    // lasts and as it is let go, or a wheel pan.
    const hand = () => { if (html.hasAttribute('data-board')) handAt = performance.now() }
    const drags = new MutationObserver(hand)
    drags.observe(html, { attributes: true, attributeFilter: ['data-dragging'] })
    window.addEventListener('wheel', hand, { passive: true })
    // A flight to a section: its entrances start now, on the way.
    const flight = (event: Event) => {
      destination = (event as CustomEvent<{ target?: Element } | undefined>).detail?.target ?? null
      if (!booted || !destination) return
      const waiting = [...destination.querySelectorAll<HTMLElement>('[data-r]:not([data-shown])')]
      if (!waiting.length) return
      for (const el of waiting) {
        observer.unobserve(el)
        queue.push(el)
      }
      landing = true
      if (!frame) frame = requestAnimationFrame(flush)
    }
    window.addEventListener('board:flight', flight)
    // Elements that arrive later (a remount, a hot reload, a section that
    // renders again) get their entrance too, instead of staying hidden.
    const added = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue
          if (!booted) continue
          if (node.matches('[data-r]:not([data-shown])')) observer.observe(node)
          for (const el of node.querySelectorAll('[data-r]:not([data-shown])')) observer.observe(el)
        }
      }
    })
    added.observe(root, { childList: true, subtree: true })
    // Tabbing to something not yet revealed shows it at once, so keyboard
    // users can always reach and read what they focus.
    const focused = (event: FocusEvent) => {
      const start = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-r]:not([data-shown])') : null
      for (let el: HTMLElement | null | undefined = start; el; el = el.parentElement?.closest<HTMLElement>('[data-r]:not([data-shown])')) {
        observer.unobserve(el)
        el.dataset.shown = ''
      }
    }
    root.addEventListener('focusin', focused)
    return () => {
      stopScroll()
      root.removeEventListener('focusin', focused)
      window.removeEventListener('board:flight', flight)
      modes.disconnect()
      drags.disconnect()
      window.removeEventListener('wheel', hand)
      cancel()
      added.disconnect()
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootRef, disabled, ...deps])
}
