import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap } from '../motion/gsap'
import { CLOSE, OPEN, OPEN_HOLD, flightEase } from '../motion/pace'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useParallax } from '../hooks/useParallax'
import { useZoomGestures } from '../hooks/useZoomGestures'
import { BentImage } from '../ui/BentImage'
import { createFlight } from '../lens/pictures'
import { flatRect, K, FIT } from '../lens/warp'
import { onCard, inView as inViewAt, between, clamp01, whenDrawn as whenDrawnIn } from '../lens/flight'
import { TRAINING } from '../content/experience'
import { two } from '../ui/format'
import { Marquee } from '../ui/Marquee'

const CERTIFICATES = TRAINING.filter(item => item.image)
// How close the certificate can be looked at (as a document's pages).
const ZOOMS = [1, 1.5, 2, 3]
// The view bends a little less than the board (its data-lens-amount).
const AMOUNT = 0.7
// Opening: the camera zooms in on the card (App) while the picture rides
// it for the first OPEN_HOLD of the time, then grows into its full-screen
// place. Closing: back onto its card, from wherever it had got to.
// (Timings: motion/pace.ts.)
const SLIDE = 0.42
const ease = gsap.parseEase('power2.inOut')
// A certificate's picture on the board.
const cardOf = (index: number) => document.querySelector<HTMLImageElement>(`[data-cert="${index}"] img`)
// The picture in the view, for the flight.
const inView = (wrapper: Element) => inViewAt(wrapper, AMOUNT)

type Flight = NonNullable<ReturnType<typeof createFlight>>
type Point = { x: number; y: number }

interface CertViewProps {
  /** Which certificate (of those with a picture). */
  index: number
  /** Its card's picture on the board, which it flies from. */
  from: HTMLImageElement | null
  /** The way back has begun (App zooms out). */
  onClose: () => void
  /** It has landed. */
  onClosed: () => void
}

/**
 * A certificate, full screen. No static: the screen zooms in on its card
 * (App) while the certificate lifts off the board and grows into its place,
 * bowing with the glass at every step, as the screen dims around it; Esc
 * flies it back onto its card as the screen zooms out. It drifts in depth
 * with the pointer, and its details ride in a thin bar along the bottom,
 * always shown. ← → slide through the others. It can be looked at closer
 * (+ − 0, the bar's zoom, a pinch or a double tap), and panned while zoomed.
 *
 * `from`: the card's picture on the board. `onClose`: the way back has begun
 * (App zooms out); `onClosed`: it has landed.
 */
export function CertView({ index: first, from, onClose, onClosed }: CertViewProps) {
  const [index, setIndex] = useState(first)
  const [zoom, setZoom] = useState(0) // index into ZOOMS
  const [here, setHere] = useState(false)
  const cert = CERTIFICATES[index]
  const count = CERTIFICATES.length
  const reducedMotion = useReducedMotion()
  const root = useRef<HTMLDivElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const flight = useRef<Flight | null>(null)
  const close = useRef<HTMLButtonElement>(null)
  const leaving = useRef(false)
  const moving = useRef(false)
  const lifted = useRef<Element | null>(null)
  const tween = useRef<gsap.core.Tween | null>(null)
  // How far in the flight has got (its size, the view's light): 1 once here.
  const reached = useRef({ grown: 1, shown: 1 })
  const stage = useRef<HTMLDivElement>(null)
  // Where to keep still while zooming (as DocView): a point of the stage's
  // scrolling content (0–1) and where it is on screen.
  const anchor = useRef<{ u: number; v: number; x: number; y: number } | null>(null)

  // (Still while the picture flies, so it lands exactly where it rests.)
  // (And still while zoomed in: it is being read, and panned.)
  useParallax(root, { disabled: reducedMotion || !here || zoom > 0 })

  const lift = (img: Element | null) => {
    lifted.current?.removeAttribute('data-lifted')
    lifted.current = img
    img?.setAttribute('data-lifted', '')
  }
  // The view's picture has drawn `src` (or give up waiting after a moment).
  const whenDrawn = (src: string, done: () => void) => whenDrawnIn(picture.current, src, done)

  // Arriving. Before the first paint: the board still shows (data-flying),
  // the screen is undimmed, and the picture flies from its card.
  useLayoutEffect(() => {
    const el = root.current!
    close.current?.focus({ preventScroll: true })
    const renderer = reducedMotion || !from || !canvas.current ? null : createFlight(canvas.current, { k: K, fit: FIT })
    flight.current = renderer
    if (!renderer || !from) {
      // (No WebGL: the flat picture still zooms out of its card.)
      const card = from && flatRect(from)
      const wrapper = picture.current
      if (!reducedMotion && card && wrapper) {
        const box = wrapper.getBoundingClientRect()
        gsap.fromTo(backdrop.current, { opacity: 0 }, { opacity: 1, duration: OPEN * 0.6, delay: OPEN * 0.4, ease: 'power2.out' })
        tween.current = gsap.fromTo(wrapper, {
          x: card.left - box.left,
          y: card.top - box.top,
          scale: card.width / box.width,
          transformOrigin: '0 0',
        }, { x: 0, y: 0, scale: 1, duration: OPEN, ease: 'power2.inOut', clearProps: 'transform', onComplete: () => setHere(true) })
      } else setHere(true)
      return () => tween.current?.kill()
    }
    el.setAttribute('data-flying', '')
    gsap.set(backdrop.current, { opacity: 0 })
    lift(from)
    const state = { t: 0 }
    const draw = () => {
      const a = onCard(from)
      const b = inView(picture.current!)
      const q = ease(clamp01((state.t - OPEN_HOLD) / (1 - OPEN_HOLD)))
      if (a) renderer.draw([{ img: from, ...between(a, b, q), opacity: 1 }])
      reached.current = { grown: q, shown: clamp01((state.t - 0.45) / 0.55) }
      if (backdrop.current) backdrop.current.style.opacity = String(reached.current.shown)
    }
    draw()
    tween.current = gsap.to(state, {
      t: 1,
      duration: OPEN,
      ease: 'none',
      onUpdate: draw,
      onComplete: () => whenDrawn(cert.image, () => {
        el.removeAttribute('data-flying')
        renderer.clear()
        setHere(true)
      }),
    })
    return () => {
      // (All undone, so a second run (StrictMode, a remount) starts clean.)
      tween.current?.kill()
      renderer.destroy()
      lifted.current?.removeAttribute('data-lifted')
      lifted.current = null
      el.removeAttribute('data-flying')
    }
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The board's certificates turn to the page with this one (Certificates),
  // so the way back lands on its card.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('cert:showing', { detail: { index } }))
  }, [index])

  // The page underneath doesn't scroll while a certificate is up.
  useEffect(() => {
    const html = document.documentElement
    const overflow = html.style.overflow
    html.style.overflow = 'hidden'
    return () => { html.style.overflow = overflow }
  }, [])

  // Zoom, keeping the point under the pointer (or the middle) where it is.
  function zoomTo(next: number, at?: Point) {
    const target = Math.max(0, Math.min(ZOOMS.length - 1, next))
    if (target === zoom || !here || moving.current) return
    const el = stage.current
    if (!el) return
    const box = el.getBoundingClientRect()
    const x = at ? at.x - box.left : box.width / 2
    const y = at ? at.y - box.top : box.height / 2
    anchor.current = { u: (el.scrollLeft + x) / el.scrollWidth, v: (el.scrollTop + y) / el.scrollHeight, x, y }
    setZoom(target)
  }
  useLayoutEffect(() => {
    const el = stage.current
    const a = anchor.current
    if (!a || !el) return
    anchor.current = null
    el.scrollLeft = a.u * el.scrollWidth - a.x
    el.scrollTop = a.v * el.scrollHeight - a.y
    // The bent certificate draws again at its new size.
    document.dispatchEvent(new Event('lens:measure'))
  }, [zoom])
  useZoomGestures(stage, { zoom, zoomTo, isPicture: target => target instanceof Element && Boolean(target.closest('.cert__image')), enabled: here })

  // Another certificate: this one slides away and the next slides in, both
  // drawn through the glass as they go.
  function show(step: number) {
    if (leaving.current || moving.current || !here) return
    const next = (index + step + count) % count
    // (The next one arrives whole: back to 100% first.)
    if (zoom > 0) {
      setZoom(0)
      stage.current?.scrollTo(0, 0)
      document.dispatchEvent(new Event('lens:measure'))
    }
    const renderer = flight.current
    if (reducedMotion || !renderer) {
      setIndex(next)
      return
    }
    moving.current = true
    const el = root.current!
    const out = new Image()
    out.src = cert.image
    const incoming = new Image()
    incoming.src = CERTIFICATES[next].image
    Promise.all([out.decode(), incoming.decode()].map(promise => promise.catch(() => {}))).then(() => {
      if (leaving.current) return
      const start = inView(picture.current!)
      const shift = window.innerWidth * 0.08 * step
      const state = { t: 0 }
      const draw = () => {
        const end = inView(picture.current!)
        const k = state.t
        renderer.draw([
          { img: out, ...start, box: { ...start.box, left: start.box.left - shift * k }, opacity: 1 - k },
          { img: incoming, ...end, box: { ...end.box, left: end.box.left + shift * (1 - k) }, opacity: k },
        ])
      }
      draw()
      el.setAttribute('data-sliding', '')
      setIndex(next)
      tween.current = gsap.to(state, {
        t: 1,
        duration: SLIDE,
        ease: 'power3.out',
        onUpdate: draw,
        onComplete: () => whenDrawn(CERTIFICATES[next].image, () => {
          el.removeAttribute('data-sliding')
          renderer.clear()
          moving.current = false
        }),
      })
    })
  }

  // Esc, the close button or a click outside: the screen zooms back out
  // (App) while the certificate flies back onto its card.
  function dismiss() {
    if (leaving.current) return
    leaving.current = true
    tween.current?.kill()
    onClose()
    // (The board under it is live again: nothing here takes a press now.)
    if (root.current) root.current.inert = true
    const renderer = flight.current
    const card = cardOf(index)
    const source = picture.current?.querySelector<HTMLImageElement>('.bent__source')
    if (!renderer || !card || !source?.naturalWidth) {
      if (reducedMotion) onClosed()
      else gsap.to(root.current, { opacity: 0, duration: 0.25, ease: 'power2.in', onComplete: onClosed })
      return
    }
    lift(card)
    const el = root.current!
    const view = inView(picture.current!)
    const state = { t: 0 }
    // (Called off on its way in, it turns round where it is.)
    const { grown, shown } = reached.current
    const draw = () => {
      const a = onCard(card)
      const q = grown * (1 - flightEase(state.t))
      if (a) renderer.draw([{ img: source, ...between(a, view, q), opacity: 1 }])
      if (backdrop.current) backdrop.current.style.opacity = String(shown * (1 - clamp01(state.t / 0.6)))
    }
    draw()
    el.removeAttribute('data-sliding')
    el.setAttribute('data-flying', '')
    setHere(false)
    tween.current = gsap.to(state, {
      t: 1,
      duration: CLOSE,
      ease: 'none',
      onUpdate: draw,
      onComplete: () => {
        // The board draws the card again, exactly where the flight left it.
        lift(null)
        requestAnimationFrame(onClosed)
      },
    })
  }

  // Keys: ← → certificates, Esc back. One listener for the view's life,
  // reading the latest handlers: a key that wakes the details bar re-renders
  // the view mid-event, and a listener swapped out then would miss the key.
  const keys = useRef<((event: KeyboardEvent) => void) | null>(null)
  // (Both before the first paint, as the view shows on it.)
  useLayoutEffect(() => {
    keys.current = (event: KeyboardEvent) => {
      if (leaving.current) return
      // (Esc while zoomed in steps back to the whole certificate first.)
      if (event.key === 'Escape') {
        if (zoom > 0) zoomTo(0)
        else dismiss()
      } else if (event.key === '+' || event.key === '=') zoomTo(zoom + 1)
      else if (event.key === '-' || event.key === '_') zoomTo(zoom - 1)
      else if (event.key === '0') zoomTo(0)
      else if (event.key === 'ArrowRight') show(1)
      else if (event.key === 'ArrowLeft') show(-1)
      else return
      event.preventDefault()
    }
  })
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current?.(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div ref={root} className={`cert${here ? ' is-here' : ''}`} role="dialog" aria-modal="true" aria-label={cert.title} data-screen="butter" data-lens-frame="" data-lens-amount={AMOUNT} data-lens-split="off">
      <div ref={backdrop} className="cert__backdrop" data-backdrop="0.82" onClick={dismiss} />
      <canvas ref={canvas} className="cert__flight" aria-hidden="true" />
      {/* The certificate on a stage that scrolls once it is zoomed in (its
          own lens frame, so the bend follows the scroll); a click on the
          stage around it closes, as the backdrop's does. */}
      <div ref={stage} className="cert__stage" style={{ '--zoom': ZOOMS[zoom] }} data-zoomed={zoom > 0 ? '' : undefined} data-lens-frame="" data-lens-amount={AMOUNT} data-lens-split="off" onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
        <BentImage ref={picture} className="cert__image" data-depth="16 11" src={cert.image} full alt={`${cert.title} certificate from ${cert.issuer}`} ratio={1.48} />
      </div>

      {/* The details bar's box, drawn curved by the lens (data-surface). */}
      <svg className="lens__surface" aria-hidden="true" />
      {/* One line, like a project's channel: the name (swiping where it is
          too long), the steps, the close. */}
      <div className="cert__hud label" data-surface="hud">
        {/* (Keyed: each certificate's name arrives as a new element to bend.) */}
        <Marquee key={`n${index}`} as="h2" className="cert__name" data-lens="words" aria-live="polite">
          <span className="cert__title">{cert.title}</span>
          <span className="cert__meta">{cert.issuer} · {cert.date}</span>
        </Marquee>
        <div className="tv__nav">
          <button type="button" className="tv__step link label" data-lens="words" onClick={() => show(-1)} aria-label="Previous certificate">[←] prev</button>
          <p className="tv__count label" data-lens="">{two(index + 1)} / {two(count)}</p>
          <button type="button" className="tv__step link label" data-lens="words" onClick={() => show(1)} aria-label="Next certificate">next [→]</button>
        </div>
        <span className="doc__zoom cert__zoom">
          <button type="button" className="link" onClick={() => zoomTo(zoom - 1)} disabled={zoom === 0} aria-label="Zoom out" data-lens="">−</button>
          <button type="button" className="link doc__zoom-level" onClick={() => zoomTo(0)} aria-label={`Zoom ${Math.round(ZOOMS[zoom] * 100)}%, reset`} data-lens="" data-lens-whole=""><span aria-live="polite">{Math.round(ZOOMS[zoom] * 100)}%</span></button>
          <button type="button" className="link" onClick={() => zoomTo(zoom + 1)} disabled={zoom === ZOOMS.length - 1} aria-label="Zoom in" data-lens="">+</button>
        </span>
        <button ref={close} type="button" className="cert__close link" data-lens="words" onClick={dismiss}>[esc] close</button>
      </div>
    </div>
  )
}
