import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap } from '../motion/gsap'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useParallax } from '../hooks/useParallax'
import { BentImage } from '../ui/BentImage'
import { createFlight, coverCrop } from '../lens/pictures'
import { flatRect, K, FIT } from '../lens/warp'
import { TRAINING } from '../content/experience'
import { two } from '../ui/format'
import { Marquee } from '../ui/Marquee'

const CERTIFICATES = TRAINING.filter(item => item.image)
const IDLE_MS = 2200
// The view bends a little less than the board (its data-lens-amount).
const AMOUNT = 0.7
// Opening: the camera zooms in on the card (App) while the picture rides
// it for the first HOLD of the time, then grows into its full-screen place.
const OPEN = 1.15
const HOLD = 0.35
const CLOSE = 1
const SLIDE = 0.42
const ease = gsap.parseEase('power2.inOut')
const clamp01 = value => Math.min(1, Math.max(0, value))
const mix = (a, b, k) => a + (b - a) * k

// A certificate's picture on the board.
const cardOf = index => document.querySelector(`[data-cert="${index}"] img`)
const absolute = src => new URL(src, window.location.href).href

// A picture's place for the flight: on its card (cropped to the card's box,
// rounded like it, bent fully) …
function onCard(img) {
  const box = flatRect(img)
  if (!box || !img.naturalWidth) return null
  const scale = box.width / (img.offsetWidth || 1)
  return {
    box,
    crop: coverCrop(img.naturalWidth / img.naturalHeight, box.width / box.height),
    radius: (parseFloat(getComputedStyle(img).borderTopLeftRadius) || 0) * scale,
    amount: 1,
  }
}
// … or in the view (whole, square-cornered, bent as the view bends).
function inView(wrapper) {
  const r = wrapper.getBoundingClientRect()
  return { box: { left: r.left, top: r.top, width: r.width, height: r.height }, crop: [0, 0, 1, 1], radius: 0, amount: AMOUNT }
}
function between(a, b, k) {
  return {
    box: { left: mix(a.box.left, b.box.left, k), top: mix(a.box.top, b.box.top, k), width: mix(a.box.width, b.box.width, k), height: mix(a.box.height, b.box.height, k) },
    crop: a.crop.map((value, i) => mix(value, b.crop[i], k)),
    radius: mix(a.radius, b.radius, k),
    amount: mix(a.amount, b.amount, k),
  }
}

/**
 * A certificate, full screen. No static: the screen zooms in on its card
 * (App) while the certificate lifts off the board and grows into its place,
 * bowing with the glass at every step, as the screen dims around it; Esc
 * flies it back onto its card as the screen zooms out. It drifts in depth
 * with the pointer, and its details ride in a thin bar along the bottom that
 * steps away when the pointer rests. ← → slide through the others.
 *
 * `from`: the card's picture on the board. `onClose`: the way back has begun
 * (App zooms out); `onClosed`: it has landed.
 */
export function CertView({ index: first, from, onClose, onClosed }) {
  const [index, setIndex] = useState(first)
  const [idle, setIdle] = useState(false)
  const [here, setHere] = useState(false)
  const cert = CERTIFICATES[index]
  const count = CERTIFICATES.length
  const reducedMotion = useReducedMotion()
  const root = useRef(null)
  const backdrop = useRef(null)
  const picture = useRef(null)
  const canvas = useRef(null)
  const flight = useRef(null)
  const close = useRef(null)
  const leaving = useRef(false)
  const moving = useRef(false)
  const lifted = useRef(null)
  const tween = useRef(null)

  // (Still while the picture flies, so it lands exactly where it rests.)
  useParallax(root, { disabled: reducedMotion || !here })

  const lift = img => {
    lifted.current?.removeAttribute('data-lifted')
    lifted.current = img
    img?.setAttribute('data-lifted', '')
  }
  // The view's picture has drawn `src` (or give up waiting after a moment).
  const whenDrawn = (src, done) => {
    const wrapper = picture.current
    const drawn = () => wrapper?.querySelector('canvas')?.dataset.drawnSrc === absolute(src)
    if (!wrapper || drawn()) {
      done()
      return
    }
    let timer = 0
    const finish = () => {
      window.clearTimeout(timer)
      wrapper.removeEventListener('bent:drawn', check)
      done()
    }
    const check = () => { if (drawn()) finish() }
    wrapper.addEventListener('bent:drawn', check)
    timer = window.setTimeout(finish, 900)
  }

  // Arriving. Before the first paint: the board still shows (data-flying),
  // the screen is undimmed, and the picture flies from its card.
  useLayoutEffect(() => {
    const el = root.current
    close.current?.focus({ preventScroll: true })
    const renderer = reducedMotion || !from ? null : createFlight(canvas.current, { k: K, fit: FIT })
    flight.current = renderer
    if (!renderer) {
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
      const b = inView(picture.current)
      const q = ease(clamp01((state.t - HOLD) / (1 - HOLD)))
      if (a) renderer.draw([{ img: from, ...between(a, b, q), opacity: 1 }])
      backdrop.current.style.opacity = clamp01((state.t - 0.45) / 0.55)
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

  // The page underneath doesn't scroll while a certificate is up.
  useEffect(() => {
    const html = document.documentElement
    const overflow = html.style.overflow
    html.style.overflow = 'hidden'
    return () => { html.style.overflow = overflow }
  }, [])

  // The details bar steps away while the pointer rests, and back on a move.
  useEffect(() => {
    let timer = 0
    const wake = () => {
      setIdle(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setIdle(true), IDLE_MS)
    }
    wake()
    window.addEventListener('pointermove', wake, { passive: true })
    window.addEventListener('keydown', wake)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('keydown', wake)
    }
  }, [])

  // Another certificate: this one slides away and the next slides in, both
  // drawn through the glass as they go.
  function show(step) {
    if (leaving.current || moving.current || !here) return
    const next = (index + step + count) % count
    const renderer = flight.current
    if (reducedMotion || !renderer) {
      setIndex(next)
      return
    }
    moving.current = true
    const el = root.current
    const out = new Image()
    out.src = cert.image
    const incoming = new Image()
    incoming.src = CERTIFICATES[next].image
    Promise.all([out.decode(), incoming.decode()].map(promise => promise.catch(() => {}))).then(() => {
      if (leaving.current) return
      const start = inView(picture.current)
      const shift = window.innerWidth * 0.08 * step
      const state = { t: 0 }
      const draw = () => {
        const end = inView(picture.current)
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
    const renderer = flight.current
    const card = cardOf(index)
    const source = picture.current?.querySelector('.bent__source')
    if (!renderer || !card || !source?.naturalWidth) {
      if (reducedMotion) onClosed()
      else gsap.to(root.current, { opacity: 0, duration: 0.25, ease: 'power2.in', onComplete: onClosed })
      return
    }
    lift(card)
    const el = root.current
    const view = inView(picture.current)
    const state = { t: 0 }
    const draw = () => {
      const a = onCard(card)
      const q = 1 - ease(state.t)
      if (a) renderer.draw([{ img: source, ...between(a, view, q), opacity: 1 }])
      backdrop.current.style.opacity = 1 - clamp01(state.t / 0.6)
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
  const keys = useRef(null)
  useEffect(() => {
    keys.current = event => {
      if (event.key === 'Escape') dismiss()
      else if (event.key === 'ArrowRight') show(1)
      else if (event.key === 'ArrowLeft') show(-1)
      else return
      event.preventDefault()
    }
  })
  useEffect(() => {
    const onKey = event => keys.current?.(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div ref={root} className={`cert${idle ? ' is-idle' : ''}${here ? ' is-here' : ''}`} role="dialog" aria-modal="true" aria-label={cert.title} data-screen="butter" data-lens-frame="" data-lens-amount={AMOUNT} data-lens-split="off">
      <div ref={backdrop} className="cert__backdrop" data-backdrop="0.82" onClick={dismiss} />
      <canvas ref={canvas} className="cert__flight" aria-hidden="true" />
      <BentImage ref={picture} className="cert__image" data-depth="16 11" src={cert.image} alt={`${cert.title} certificate from ${cert.issuer}`} ratio={1.48} />

      {/* The details bar's box, drawn curved by the lens (data-surface). */}
      <svg className="lens__surface" aria-hidden="true" />
      {/* One line, like a project's channel: the name (swiping where it is
          too long), the steps, the close. */}
      <div className="cert__hud label" data-surface="hud">
        {/* (Keyed: each certificate's name arrives as a new element to bend.) */}
        <Marquee key={`n${index}`} as="h2" className="cert__name" data-lens="" aria-live="polite">
          <span className="cert__title">{cert.title}</span>
          <span className="cert__meta">{cert.issuer} · {cert.date}</span>
        </Marquee>
        <div className="tv__nav">
          <button type="button" className="tv__step link label" data-lens="words" onClick={() => show(-1)} aria-label="Previous certificate">[←] prev</button>
          <p className="tv__count label" data-lens="">{two(index + 1)} / {two(count)}</p>
          <button type="button" className="tv__step link label" data-lens="words" onClick={() => show(1)} aria-label="Next certificate">next [→]</button>
        </div>
        <button ref={close} type="button" className="cert__close link" data-lens="words" onClick={dismiss}>[esc] close</button>
      </div>
    </div>
  )
}
