import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useZoomGestures } from '../hooks/useZoomGestures'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useParallax } from '../hooks/useParallax'
import { Static, type StaticHandle } from '../ui/Static'
import { BentImage } from '../ui/BentImage'
import { Arrow } from '../ui/Arrow'
import { DOCUMENTS } from '../content/experience'
import { two } from '../ui/format'

/**
 * The résumé or the CV, full screen on the CRT: its pages, near full height,
 * in a column to scroll through (images of the PDF, so it reads the same in
 * every browser and inside the glass). The screen zooms in on the link and
 * cuts here through static (App); it drifts in depth with the pointer, and
 * Esc cuts back.
 * ← → ↑ ↓ step through the pages; + − 0 (the HUD's buttons, Ctrl/⌘ + wheel
 * or a pinch) zoom in on them, and dragging pans while zoomed; the real PDF
 * is one click away.
 *
 * `id`: which document.
 */
// How close the pages can be looked at.
const ZOOMS = [1, 1.5, 2, 3]

export function DocView({ id, onClose }: { id: string; onClose: () => void }) {
  // (App opens it only for a document's own id.)
  const doc = DOCUMENTS.find(item => item.id === id) ?? DOCUMENTS[0]
  const count = doc.images.length
  const [page, setPage] = useState(0)
  const [zoom, setZoom] = useState(0) // index into ZOOMS
  // Where to keep still while zooming: a point of the pages (0–1 of their
  // scrolling size) and where it is on screen.
  const anchor = useRef<{ u: number; v: number; x: number; y: number } | null>(null)
  const reducedMotion = useReducedMotion()
  const root = useRef<HTMLDivElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLElement>(null)
  const hud = useRef<HTMLDivElement>(null)
  const noise = useRef<StaticHandle>(null)
  const close = useRef<HTMLButtonElement>(null)
  const leaving = useRef(false)

  useParallax(root, { disabled: reducedMotion })

  // Arrived (the screen has zoomed in and cut here through static): focus.
  useLayoutEffect(() => {
    close.current?.focus({ preventScroll: true })
  }, [])

  // The page underneath doesn't scroll while a document is up.
  useEffect(() => {
    const html = document.documentElement
    const overflow = html.style.overflow
    html.style.overflow = 'hidden'
    return () => { html.style.overflow = overflow }
  }, [])

  // The pages centre in the room above the details bar, which wraps to two
  // rows on narrow screens: its height, for the strip's padding (sections.css).
  useLayoutEffect(() => {
    const bar = hud.current
    const view = root.current
    if (!bar || !view) return undefined
    const write = () => view.style.setProperty('--doc-hud', `${bar.offsetHeight}px`)
    write()
    const observer = new ResizeObserver(write)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [])

  // The page counter follows the scroll.
  useEffect(() => {
    const scroller = strip.current
    if (!scroller) return undefined
    const pages = [...scroller.querySelectorAll('.doc__page')]
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setPage(pages.indexOf(entry.target))
    }, { root: scroller, threshold: 0.55 })
    for (const el of pages) observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Zoom, keeping the point under the pointer (or the middle) where it is.
  function zoomTo(next: number, at?: { x: number; y: number }) {
    const target = Math.max(0, Math.min(ZOOMS.length - 1, next))
    if (target === zoom) return
    const el = strip.current
    if (!el) return
    const box = el.getBoundingClientRect()
    const x = at ? at.x - box.left : box.width / 2
    const y = at ? at.y - box.top : box.height / 2
    anchor.current = { u: (el.scrollLeft + x) / el.scrollWidth, v: (el.scrollTop + y) / el.scrollHeight, x, y }
    setZoom(target)
  }
  useLayoutEffect(() => {
    const el = strip.current
    const a = anchor.current
    if (!a || !el) return
    anchor.current = null
    el.scrollLeft = a.u * el.scrollWidth - a.x
    el.scrollTop = a.v * el.scrollHeight - a.y
    // The bent pages draw again at their new size.
    document.dispatchEvent(new Event('lens:measure'))
  }, [zoom])

  // Ctrl/⌘ + wheel or a trackpad's pinch, two fingers on a touch screen,
  // or a double tap zoom; dragging pans when zoomed (useZoomGestures).
  useZoomGestures(strip, { zoom, zoomTo, isPicture: target => target instanceof Element && Boolean(target.closest('.doc__page')) })

  function go(step: number) {
    const next = Math.max(0, Math.min(count - 1, page + step))
    strip.current?.querySelectorAll('.doc__page')[next]?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' })
    setPage(next)
  }

  // Esc, the close button or a click outside: App cuts back to the board.
  function dismiss() {
    if (leaving.current) return
    leaving.current = true
    onClose()
  }

  // Keys: ← → ↑ ↓ pages, Esc back. (Before the first paint: the view shows
  // on it, and a key pressed the moment it appears must not be missed.)
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss()
      else if (event.key === '+' || event.key === '=') zoomTo(zoom + 1)
      else if (event.key === '-' || event.key === '_') zoomTo(zoom - 1)
      else if (event.key === '0') zoomTo(0)
      else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') go(1)
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') go(-1)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div ref={root} className="doc" role="dialog" aria-modal="true" aria-label={doc.label} data-screen="paper" data-lens-frame="" data-lens-amount="0.7" data-lens-split="off">
      <div ref={backdrop} className="doc__backdrop" data-backdrop="0.7" onClick={dismiss} />
      <Static ref={noise} className="doc__static" />
      <div ref={strip} className="doc__strip" style={{ '--zoom': ZOOMS[zoom] }} data-zoomed={zoom > 0 ? '' : undefined}>
        {doc.images.map((source, at) => (
          <BentImage key={source} ref={at === 0 ? first : undefined} className="doc__page" data-depth="14 9" src={source} full alt={`${doc.label}, page ${at + 1} of ${count}`} ratio={1020 / 1320} />
        ))}
      </div>
      <svg className="lens__surface" aria-hidden="true" />
      <div ref={hud} className="doc__hud label" data-lens="words" data-surface="hud">
        <span className="label--ink">{doc.label}</span>
        <span aria-live="polite" data-lens-whole="">page {two(page + 1)} / {two(count)}</span>
        <span className="doc__zoom">
          <button type="button" className="link" onClick={() => zoomTo(zoom - 1)} disabled={zoom === 0} aria-label="Zoom out">−</button>
          <button type="button" className="link doc__zoom-level" onClick={() => zoomTo(0)} aria-label={`Zoom ${Math.round(ZOOMS[zoom] * 100)}%, reset`} data-lens-whole=""><span aria-live="polite">{Math.round(ZOOMS[zoom] * 100)}%</span></button>
          <button type="button" className="link" onClick={() => zoomTo(zoom + 1)} disabled={zoom === ZOOMS.length - 1} aria-label="Zoom in">+</button>
        </span>
        <a className="link label--ink" href={doc.href} download={doc.filename}>download pdf <Arrow /></a>
        <button ref={close} type="button" className="doc__close link" onClick={dismiss}>[esc] close</button>
      </div>
    </div>
  )
}
