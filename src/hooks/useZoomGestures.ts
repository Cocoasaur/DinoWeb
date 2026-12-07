import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

// How far two fingers must spread (or close) to step the zoom once.
const PINCH_IN = 1.3
const PINCH_OUT = 1 / PINCH_IN
// Two taps this close together (ms, px) are a double tap.
const TAP_MS = 320
const TAP_PX = 24

/**
 * Zooming a picture in a full-screen view (a document's pages, a
 * certificate) by hand, in steps, on every kind of screen:
 *
 * - Ctrl/⌘ + wheel, and a trackpad's pinch (which arrives as one);
 * - two fingers spread or closed on a touch screen;
 * - a double click or double tap: in to `tapZoom` at that point, or back out;
 * - with a mouse, dragging pans the scrolling element while zoomed in. (A
 *   finger pans it the browser's own way: the element sets
 *   `touch-action: pan-x pan-y`, which also keeps the browser from zooming
 *   the whole page on a pinch.)
 *
 * `ref`: the scrolling element. `zoom`: the current step. `zoomTo(step, at)`
 * zooms to a step keeping the screen point `at` ({ x, y }) where it is.
 * `isPicture(target)`: whether an event's target is the picture itself (only
 * there does a double tap zoom, or a drag pan).
 */
type Point = { x: number; y: number }

export interface ZoomGestures {
  /** The current step (0: whole). */
  zoom: number
  /** Zooms to a step, keeping the screen point `at` where it is. */
  zoomTo: (step: number, at: Point) => void
  /** The step a double tap zooms in to. */
  tapZoom?: number
  /** Whether an event's target is the picture itself. */
  isPicture?: (target: EventTarget | null) => boolean
  enabled?: boolean
}

export function useZoomGestures(ref: RefObject<HTMLElement | null>, { zoom, zoomTo, tapZoom = 2, isPicture = () => true, enabled = true }: ZoomGestures): void {
  // (The latest values, read by listeners attached once.)
  const latest = useRef({ zoom, zoomTo, tapZoom, isPicture, enabled })
  useLayoutEffect(() => {
    latest.current = { zoom, zoomTo, tapZoom, isPicture, enabled }
  })

  // (Attached again when it is enabled: an element shown only then, as an
  // enlarged picture's stage, is not there to listen on before.)
  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return undefined
    const touches = new Map<number, Point>() // pointerId -> { x, y }
    let pinch: { base: number } | null = null // the fingers' distance the last step was taken at
    let pan: { x: number; y: number; left: number; top: number } | null = null // a mouse drag: where it began, and the scroll then
    let lastTap: { t: number; x: number; y: number } | null = null
    let tapped = 0 // when a double tap last zoomed (the browser may follow it with a dblclick)
    let panned = false

    const spread = () => {
      const [a, b] = [...touches.values()]
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    const middle = () => {
      const [a, b] = [...touches.values()]
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }

    const wheel = (event: WheelEvent) => {
      const now = latest.current
      if (!now.enabled || (!event.ctrlKey && !event.metaKey)) return
      event.preventDefault()
      now.zoomTo(now.zoom + (event.deltaY < 0 ? 1 : -1), { x: event.clientX, y: event.clientY })
    }

    const down = (event: PointerEvent) => {
      const now = latest.current
      if (!now.enabled) return
      if (event.pointerType === 'touch') {
        touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (touches.size === 2) pinch = { base: spread() }
        return
      }
      if (now.zoom === 0 || event.button !== 0 || !now.isPicture(event.target)) return
      pan = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop }
      panned = false
      el.setAttribute('data-panning', '')
    }

    const move = (event: PointerEvent) => {
      if (touches.has(event.pointerId)) {
        touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (!pinch || touches.size !== 2) return
        const ratio = spread() / (pinch.base || 1)
        const now = latest.current
        if (ratio >= PINCH_IN || ratio <= PINCH_OUT) {
          now.zoomTo(now.zoom + (ratio > 1 ? 1 : -1), middle())
          pinch.base = spread()
        }
        return
      }
      if (!pan) return
      const dx = event.clientX - pan.x
      const dy = event.clientY - pan.y
      if (Math.abs(dx) + Math.abs(dy) > 3) panned = true
      el.scrollLeft = pan.left - dx
      el.scrollTop = pan.top - dy
    }

    const up = (event: PointerEvent) => {
      if (touches.has(event.pointerId)) {
        touches.delete(event.pointerId)
        if (touches.size < 2) pinch = null
      }
      if (pan) {
        pan = null
        el.removeAttribute('data-panning')
      }
    }

    // A double click (or a double tap: two quick taps in one place).
    const zoomAt = (x: number, y: number, target: EventTarget | null) => {
      const now = latest.current
      if (!now.enabled || !now.isPicture(target)) return
      now.zoomTo(now.zoom === 0 ? now.tapZoom : 0, { x, y })
    }
    const dblclick = (event: MouseEvent) => {
      if (performance.now() - tapped < 600) return
      zoomAt(event.clientX, event.clientY, event.target)
    }
    const tap = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || touches.size) return
      const t = performance.now()
      const was = lastTap
      lastTap = { t, x: event.clientX, y: event.clientY }
      if (was && t - was.t < TAP_MS && Math.hypot(event.clientX - was.x, event.clientY - was.y) < TAP_PX) {
        lastTap = null
        tapped = t
        zoomAt(event.clientX, event.clientY, event.target)
      }
    }
    // (A drag that panned is not a click: the view stays open.)
    const click = (event: MouseEvent) => {
      if (!panned) return
      panned = false
      event.stopPropagation()
      event.preventDefault()
    }

    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    el.addEventListener('pointerup', tap)
    el.addEventListener('dblclick', dblclick)
    el.addEventListener('click', click, true)
    return () => {
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.removeEventListener('pointerup', tap)
      el.removeEventListener('dblclick', dblclick)
      el.removeEventListener('click', click, true)
    }
  }, [ref, enabled])
}
