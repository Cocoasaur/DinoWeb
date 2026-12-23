import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { gsap } from '../motion/gsap'
import { CLOSE, OPEN, OPEN_HOLD, flightEase } from '../motion/pace'
import { typeText, hideText, showText, type TextEl } from '../motion/text'
import { splitUnits } from '../lens/units'
import { scrollType } from '../motion/scrollType'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useParallax } from '../hooks/useParallax'
import { useZoomGestures } from '../hooks/useZoomGestures'
import { BentImage } from '../ui/BentImage'
import { PROJECTS } from '../content/projects'
import { SKILL_GROUPS } from '../content/skills'
import { two, longestWord } from '../ui/format'
import { Marquee } from '../ui/Marquee'
import { createFlight, type Flight } from '../lens/pictures'
import { flatRect, K, FIT } from '../lens/warp'
import { onCard, inView, between, clamp01, whenDrawn, type Pose } from '../lens/flight'
import { useLayout } from '../board/useMode'
import type { Project } from '../content/types'

// A swipe across the screenshot (by finger, mostly sideways, past this many
// px) shows the next or previous one.
const SWIPE = 40
// How close the enlarged screenshot can be looked at (as a certificate).
const ZOOMS = [1, 1.5, 2, 3]

// The view bends a little less than the board (its data-lens-amount).
const AMOUNT = 0.7
// Opening: the camera zooms in on the card (App) while its screenshot rides
// it for the first OPEN_HOLD of the time, then grows into the album's
// picture on the left. Closing: back onto the card as the camera zooms out,
// from wherever it had got to. (Timings: motion/pace.ts.)
// A screenshot enlarging or going back into the album.
const SHOT = 0.6
const shotEase = gsap.parseEase('power3.inOut')
const ease = gsap.parseEase('power2.inOut')
// A project's picture on the board (its card's first screen).
const cardOf = (slug: string) => document.querySelector<HTMLImageElement>(`.work[data-slug="${slug}"] [data-bent] img`)

// Each tool's icon, by name, from the toolkit (About).
const ICONS = new Map(SKILL_GROUPS.flatMap(group => group.skills).flatMap(skill => (skill.icon ? [[skill.name, skill.icon] as const] : [])))

// "Team of 3 · 20 of 37 commits", from a project's `team`.
function teamLine(team: Project['team'] | undefined): string | null {
  if (!team?.size) return null
  const who = team.size === 1 ? 'Solo project' : `Team of ${team.size}`
  if (!team.commits || team.size === 1) return team.commits ? `${who} · ${team.commits[0]} commits` : who
  return `${who} · ${team.commits[0]} of ${team.commits[1]} commits`
}

/**
 * A project, full screen on the CRT, as a channel. Its screenshots on the
 * left as an album (the picture, ← → and a strip of thumbnails; the picture
 * opens larger, alone on the screen); on the right what it is, the tools it
 * was built with and what I did on it. No static on the way in: the
 * screen zooms in on the card (App) while its screenshot lifts off the
 * board and grows into the album's picture, bowing with the glass at every
 * step, as the channel fades up round it; then the title types in. The notes scroll
 * beside a tuning-dial rail; lines type out as they near the box's edge and
 * back in as they leave it. A screenshot changes like a CRT channel: the
 * picture collapses to a bright line and opens on the next.
 * ← → step through the screenshots, ↑ ↓ change project, Esc closes the
 * enlarged picture, then the channel, the screenshot flying back onto its
 * card. The enlarged picture can be looked at closer (+ − 0, its bar's zoom,
 * a pinch or a double tap), and panned while zoomed, as a certificate.
 *
 * `from`: the card's picture on the board (none when tuned in, ↑ ↓).
 * `onClose`: the way back has begun (App zooms out); `onClosed`: it has
 * landed.
 */
interface ProjectViewProps {
  /** Which project. */
  index: number
  /** Its card's picture on the board (none when tuned in, ↑ ↓). */
  from: HTMLImageElement | null
  /** The way back has begun (App zooms out). */
  onClose: () => void
  /** It has landed. */
  onClosed: () => void
  /** Change to another project. */
  onTune: (index: number) => void
}

type Tab = 'description' | 'screenshots'

export function ProjectView({ index, from, onClose, onClosed, onTune }: ProjectViewProps) {
  const project = PROJECTS[index]
  const shots = project.images
  const count = PROJECTS.length
  const [shot, setShot] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  // How close the enlarged picture is (an index into ZOOMS).
  const [bigZoom, setBigZoom] = useState(0)
  const reducedMotion = useReducedMotion()
  // Phones and tablets (the narrow layouts): the view fits one screen and
  // never scrolls, its screenshots and its notes on two tabs.
  const stacked = useLayout() === 'page'
  // (It opens on the description: what the work is, then what it looks like.)
  const [tab, setTab] = useState<Tab>('description')
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(-Infinity)
  const root = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLButtonElement>(null)
  const big = useRef<HTMLDivElement>(null)
  // The enlarged picture's stage, which scrolls once it is zoomed in.
  const stage = useRef<HTMLDivElement>(null)
  // Where to keep still while zooming (as CertView): a point of the stage's
  // scrolling content (0–1) and where it is on screen.
  const anchor = useRef<{ u: number; v: number; x: number; y: number } | null>(null)
  const title = useRef<HTMLHeadingElement & TextEl>(null)
  const off = useRef<HTMLButtonElement>(null)
  const shut = useRef<HTMLButtonElement>(null)
  const notes = useRef<HTMLDivElement>(null)
  const info = useRef<HTMLDivElement>(null)
  const leaving = useRef(false)
  const picture = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const flight = useRef<Flight | null>(null)
  const tween = useRef<gsap.core.Tween | null>(null)
  // How far in the flight has got (its size, the view's light): 1 once here.
  const reached = useRef({ grown: 1, shown: 1 })
  const lifted = useRef<Element | null>(null)
  const intro = useRef<gsap.core.Timeline | null>(null)
  const rail = useRef<HTMLDivElement>(null)
  const bigPicture = useRef<HTMLElement>(null)
  // A screenshot flying between the album and the enlarged view.
  const enlarging = useRef(false)
  const landing = useRef(() => {})
  // Flying in from a card: the notes wait for it to land. (Stacked, it opens
  // on the description, the screenshot a tab away: it fades up instead.)
  const arriving = Boolean(from) && !reducedMotion
  const flying = arriving && !stacked
  const [here, setHere] = useState(!flying)
  const links = ([['live site', project.links.live], ['repository', project.links.repo]] as const).flatMap(([text, href]) => (href ? [[text, href] as const] : []))
  const team = teamLine(project.team)
  // (The status only where the category doesn't already say it.)
  const status = project.status && !project.category.toLowerCase().includes(project.status.toLowerCase()) ? project.status : null
  const kicker = [project.category, status, project.role].filter(Boolean).join(' · ')

  // The title is fitted first: at most two lines across its column,
  // shrinking long names, and its height is held so nothing below moves
  // while it types in.
  useLayoutEffect(() => {
    // Its text in bend units first (the lens bends it piece by piece; typing
    // shows the pieces in turn).
    const el = title.current
    if (!el) return
    if (!reducedMotion) splitUnits(el)
    el.style.fontSize = ''
    el.style.minHeight = ''
    let size = parseFloat(getComputedStyle(el).fontSize)
    const lines = () => el.offsetHeight / (size * 0.9)
    for (let i = 0; i < 14 && size > 18 && (el.scrollWidth > el.clientWidth + 1 || lines() > 2.1); i++) {
      size *= 0.9
      el.style.fontSize = `${size}px`
    }
    el.style.minHeight = `${el.offsetHeight}px`
    // Once per channel: the view is remounted for each project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Build.
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return undefined
    const focus = () => off.current?.focus({ preventScroll: true })
    if (reducedMotion) {
      el.setAttribute('data-on', '')
      focus()
      return undefined
    }
    // The title types in (kept on the element, so a second run of this
    // effect, React's StrictMode, never loses it); the rest steps in.
    const typed = title.current ? [title.current] : []
    for (const node of typed) hideText(node)
    const parts = el.querySelectorAll('[data-in]')
    gsap.set(parts, { autoAlpha: 0 })

    // (Held while the screenshot flies in; the flight plays it on landing.)
    const tl = gsap.timeline({ paused: flying })
    intro.current = tl
    tl.call(() => { if (title.current) typeText(title.current, { speed: 0.05 }) }, undefined, 0.15)
    tl.to(parts, { autoAlpha: 1, duration: 0.35, ease: 'steps(3)', stagger: 0.05 }, 0.2)
    tl.call(focus, undefined, 0.2)
    // The rail and the scroll cue come on once the notes have stepped in.
    tl.call(() => el.setAttribute('data-on', ''), undefined, 0.2 + parts.length * 0.05 + 0.35)
    return () => {
      tl.kill()
      el.removeAttribute('data-on')
      for (const node of typed) {
        if (node.__typing) gsap.killTweensOf(node.__typing)
        showText(node)
        node.classList.remove('is-typing')
      }
    }
    // Runs once per channel: the view is remounted for each project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The page underneath doesn't scroll while a channel is on.
  useEffect(() => {
    const html = document.documentElement
    const overflow = html.style.overflow
    html.style.overflow = 'hidden'
    return () => { html.style.overflow = overflow }
  }, [])

  // The notes: lines type out at the scroll box's edges (after the title
  // has typed in), and the rail shows where in them you are.
  // (Later after a flight in: they wait for it to land. Once per channel.)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => scrollType(info.current, { delay: 1.4 + (flying ? OPEN : 0) }), [])
  useEffect(() => {
    const box = info.current
    const wrap = notes.current
    if (!box || !wrap) return undefined
    let frame = 0
    const meter = () => {
      frame = 0
      const room = box.scrollHeight - box.clientHeight
      const scrollable = getComputedStyle(box).overflowY !== 'visible' && room > 2
      wrap.toggleAttribute('data-scrollable', scrollable)
      if (!scrollable) return
      const pos = Math.min(1, Math.max(0, box.scrollTop / room))
      wrap.style.setProperty('--size', (box.clientHeight / box.scrollHeight).toFixed(4))
      wrap.style.setProperty('--pos', pos.toFixed(4))
      wrap.toggleAttribute('data-end', pos > 0.97)
    }
    const later = () => { if (!frame) frame = requestAnimationFrame(meter) }
    meter()
    box.addEventListener('scroll', later, { passive: true })
    const sizes = new ResizeObserver(later)
    sizes.observe(box)
    for (const child of box.children) sizes.observe(child)
    return () => {
      cancelAnimationFrame(frame)
      box.removeEventListener('scroll', later)
      sizes.disconnect()
    }
  }, [])

  // Stacked, the notes' type steps down a little (to 0.85 of its size at
  // most, so it stays easy to read) to fit their tab; what still doesn't
  // fit scrolls in its box.
  useEffect(() => {
    const box = info.current
    if (!stacked || !box) return undefined
    let frame = 0
    const fit = () => {
      frame = 0
      let scale = 1
      box.style.setProperty('--tv-fit', '1')
      while (box.scrollHeight > box.clientHeight + 1 && scale > 0.85) {
        scale = Math.round((scale - 0.05) * 100) / 100
        box.style.setProperty('--tv-fit', String(scale))
      }
      box.scrollTop = 0
    }
    const later = () => { if (!frame) frame = requestAnimationFrame(fit) }
    fit()
    const sizes = new ResizeObserver(later)
    sizes.observe(box)
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
    }
  }, [stacked])

  // A finger swiping across the screenshot changes it (and isn't a tap).
  const swipeStart = (event: ReactPointerEvent) => {
    swipe.current = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null
  }
  const swipeEnd = (event: ReactPointerEvent) => {
    const start = swipe.current
    swipe.current = null
    if (!start || shots.length < 2) return
    const dx = event.clientX - start.x
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(event.clientY - start.y)) return
    swiped.current = event.timeStamp
    showShot(shot + (dx < 0 ? 1 : -1))
  }

  const lift = (el: Element | null) => {
    lifted.current?.removeAttribute('data-lifted')
    lifted.current = el
    el?.setAttribute('data-lifted', '')
  }

  // Arriving. Before the first paint: the board still shows (data-flying),
  // the channel's screen is clear, and the screenshot flies from its card
  // into the album's picture.
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return undefined
    const renderer = flying ? createFlight(canvas.current, { k: K, fit: FIT }) : null
    flight.current = renderer
    if (!renderer || !from) {
      // (No flight, or no WebGL: the channel just fades up.)
      if (arriving) {
        tween.current = gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power2.out', onComplete: () => setHere(true) })
        intro.current?.play()
      }
      return () => tween.current?.kill()
    }
    el.setAttribute('data-flying', '')
    el.style.setProperty('--arrive', '0')
    lift(from.closest('[data-bent]'))
    const state = { t: 0 }
    const draw = () => {
      const a = onCard(from)
      const b = inView(picture.current!, AMOUNT)
      const q = ease(clamp01((state.t - OPEN_HOLD) / (1 - OPEN_HOLD)))
      if (a) renderer.draw([{ img: from, ...between(a, b, q), opacity: 1 }])
      reached.current = { grown: q, shown: clamp01((state.t - 0.45) / 0.55) }
      el.style.setProperty('--arrive', reached.current.shown.toFixed(3))
    }
    draw()
    let cancel = () => {}
    tween.current = gsap.to(state, {
      t: 1,
      duration: OPEN,
      ease: 'none',
      onUpdate: draw,
      onComplete: () => {
        cancel = whenDrawn(picture.current, shots[0], () => {
          el.removeAttribute('data-flying')
          el.style.removeProperty('--arrive')
          renderer.clear()
          setHere(true)
          intro.current?.play()
        })
      },
    })
    return () => {
      // (All undone, so a second run (StrictMode, a remount) starts clean.)
      tween.current?.kill()
      cancel()
      renderer.destroy()
      flight.current = null
      lift(null)
      el.removeAttribute('data-flying')
      el.style.removeProperty('--arrive')
    }
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // (A flight made for the way back, after tuning in, goes with the view.)
  useEffect(() => () => {
    flight.current?.destroy()
    flight.current = null
  }, [])

  // The rail is a scrollbar too: press on it to jump there, drag the knob
  // (or keep dragging after the jump) to scroll the notes. (Its box is bent
  // by the lens, so it is measured as drawn: getBoundingClientRect.)
  useEffect(() => {
    const track = rail.current
    const box = info.current
    if (!track || !box) return undefined
    let drag: { id: number; grab: number } | null = null
    const knobOf = () => (track.firstElementChild ?? track).getBoundingClientRect()
    const scrollTo = (y: number) => {
      const r = track.getBoundingClientRect()
      const knob = knobOf()
      const span = r.height - knob.height
      const pos = span > 0 ? Math.min(1, Math.max(0, (y - (drag?.grab ?? 0) - r.top) / span)) : 0
      box.scrollTop = pos * (box.scrollHeight - box.clientHeight)
    }
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || !notes.current?.hasAttribute('data-scrollable')) return
      event.preventDefault()
      const knob = knobOf()
      const onKnob = event.clientY >= knob.top && event.clientY <= knob.bottom
      // (Held where it was grabbed; from the track, by its middle.)
      drag = { id: event.pointerId, grab: onKnob ? event.clientY - knob.top : knob.height / 2 }
      track.setPointerCapture(event.pointerId)
      track.setAttribute('data-dragging', '')
      if (!onKnob) scrollTo(event.clientY)
    }
    const move = (event: PointerEvent) => { if (drag?.id === event.pointerId) scrollTo(event.clientY) }
    const up = (event: PointerEvent) => {
      if (drag?.id !== event.pointerId) return
      drag = null
      track.removeAttribute('data-dragging')
      if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId)
    }
    track.addEventListener('pointerdown', down)
    track.addEventListener('pointermove', move)
    track.addEventListener('pointerup', up)
    track.addEventListener('pointercancel', up)
    return () => {
      track.removeEventListener('pointerdown', down)
      track.removeEventListener('pointermove', move)
      track.removeEventListener('pointerup', up)
      track.removeEventListener('pointercancel', up)
    }
  }, [])

  // Depth: the layers drift against the pointer. (Still while the picture
  // flies, so it lands exactly where it rests; and while the enlarged
  // picture is zoomed in: it is being read, and panned.)
  useParallax(root, { disabled: reducedMotion || !here || bigZoom > 0 })

  // The flight renderer, made on demand (a view tuned in never flew in).
  const ensureFlight = () => {
    if (!flight.current && !reducedMotion) flight.current = createFlight(canvas.current, { k: K, fit: FIT })
    return flight.current
  }
  // A screenshot flies between two boxes in the view (the album's picture
  // and the enlarged one), as a certificate does, bent all the way; both
  // pictures wait (data-enlarging) until it lands.
  const flyShot = (from: Pose | (() => Pose), to: Element | null, source: HTMLImageElement | null | undefined, land: (done: () => void) => void) => {
    const renderer = ensureFlight()
    const el = root.current
    if (!el || !renderer || !source?.naturalWidth || !to) return false
    enlarging.current = true
    el.setAttribute('data-enlarging', '')
    const state = { t: 0 }
    const draw = () => {
      const a = typeof from === 'function' ? from() : from
      renderer.draw([{ img: source, ...between(a, inView(to, AMOUNT), shotEase(state.t)), opacity: 1 }])
    }
    draw()
    tween.current = gsap.to(state, {
      t: 1,
      duration: SHOT,
      ease: 'none',
      onUpdate: draw,
      onComplete: () => land(settle),
    })
    return true
  }
  // A screenshot's flight ends (landed, or cut short).
  const settle = () => {
    landing.current()
    landing.current = () => {}
    root.current?.removeAttribute('data-enlarging')
    flight.current?.clear()
    enlarging.current = false
  }
  function enlarge() {
    if (zoomed || enlarging.current || leaving.current) return
    setZoomed(true)
  }
  // Enlarged: the screenshot grows out of the album into its place.
  useLayoutEffect(() => {
    if (!zoomed || reducedMotion || !here || !picture.current) return undefined
    const from = inView(picture.current, AMOUNT)
    const source = picture.current.querySelector<HTMLImageElement>('.bent__source')
    flyShot(from, bigPicture.current, source, done => { landing.current = whenDrawn(bigPicture.current, shots[shot], done) })
    return () => landing.current()
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomed])
  // Back: it shrinks into the album again as the notes come back.
  function shrink() {
    if (!zoomed) return
    // (Still flying out: cut it short and go straight back.)
    if (enlarging.current) {
      tween.current?.kill()
      settle()
    }
    const big = bigPicture.current
    const source = big?.querySelector<HTMLImageElement>('.bent__source')
    const from = big && inView(big, AMOUNT)
    setZoomed(false)
    setBigZoom(0)
    if (reducedMotion || !from) return
    // (The album's picture is laid out again by the next frame: fly to it.)
    flyShot(from, picture.current, source, done => requestAnimationFrame(done))
  }

  // Zoom the enlarged picture, keeping the point under the pointer (or the
  // fingers, or the middle) where it is.
  function zoomTo(next: number, at?: { x: number; y: number }) {
    const target = Math.max(0, Math.min(ZOOMS.length - 1, next))
    if (target === bigZoom || !zoomed || enlarging.current || leaving.current) return
    const el = stage.current
    if (!el) return
    const box = el.getBoundingClientRect()
    const x = at ? at.x - box.left : box.width / 2
    const y = at ? at.y - box.top : box.height / 2
    anchor.current = { u: (el.scrollLeft + x) / el.scrollWidth, v: (el.scrollTop + y) / el.scrollHeight, x, y }
    setBigZoom(target)
  }
  useLayoutEffect(() => {
    const el = stage.current
    const a = anchor.current
    if (!a || !el) return
    anchor.current = null
    el.scrollLeft = a.u * el.scrollWidth - a.x
    el.scrollTop = a.v * el.scrollHeight - a.y
    // The bent picture draws again at its new size.
    document.dispatchEvent(new Event('lens:measure'))
  }, [bigZoom])
  // Ctrl/⌘ + wheel, a trackpad's pinch, two fingers on a touch screen, or a
  // double tap zoom it; dragging pans it while zoomed (useZoomGestures).
  useZoomGestures(stage, { zoom: bigZoom, zoomTo, isPicture: target => target instanceof Element && Boolean(target.closest('.tv__bigshot')), enabled: zoomed && here })

  // The enlarged picture takes focus while it is up, and hands it back.
  const wasZoomed = useRef(false)
  useEffect(() => {
    if (zoomed) shut.current?.focus({ preventScroll: true })
    else if (wasZoomed.current) screen.current?.focus({ preventScroll: true })
    wasZoomed.current = zoomed
    // (What the lens bends has moved: measure again.)
    document.dispatchEvent(new Event('lens:measure'))
  }, [zoomed])

  // Off: the notes step away and the screenshot flies back onto its card
  // as the screen zooms back out (App).
  function powerOff() {
    if (leaving.current) return
    leaving.current = true
    tween.current?.kill()
    onClose()
    // (The board under it is live again: nothing here takes a press now.)
    if (root.current) root.current.inert = true
    const shown = picture.current?.querySelector<HTMLImageElement>('.bent__source') ?? null
    const img = cardOf(project.slug)
    // (Closed the moment it was tuned in, neither the view's picture nor
    // the card's (off screen, never shown) may have loaded: wait a moment
    // for the view's.)
    if (!reducedMotion && shown && !shown.naturalWidth && !img?.naturalWidth) {
      let done = false
      const go = () => {
        if (done) return
        done = true
        flyHome(shown, img)
      }
      shown.addEventListener('load', go, { once: true })
      window.setTimeout(go, 400)
      return
    }
    flyHome(shown, img)
  }
  function flyHome(shown: HTMLImageElement | null, img: HTMLImageElement | null) {
    const el = root.current
    if (!el) return
    const renderer = flight.current ?? (reducedMotion ? null : createFlight(canvas.current, { k: K, fit: FIT }))
    flight.current = renderer
    // The card's frame (its box even before its picture has loaded), and
    // the picture to fly: the view's own, else the card's.
    const card = img?.closest<HTMLElement>('[data-bent]')
    const source = shown?.naturalWidth ? shown : img
    // (Closed from the description, there is no screenshot on screen to fly.)
    const away = el.querySelector<HTMLElement>('.tv__picture')?.dataset.tab === 'description'
    if (!renderer || !card || !source?.naturalWidth || !flatRect(card) || away || !picture.current) {
      if (reducedMotion) onClosed()
      else gsap.to(el, { opacity: 0, duration: 0.25, ease: 'power2.in', onComplete: onClosed })
      return
    }
    intro.current?.kill()
    el.removeAttribute('data-on')
    // (Everything but the flying picture, phones' title, tabs and other
    // projects included: left up, they hung over the board as it flew home.)
    gsap.to(el.querySelectorAll('.tv__notes, .tv__nav, .tv__thumbs, .tv__off, .tv__top, .tv__tabs, .tv__foot, .tv__more'), { autoAlpha: 0, duration: 0.2, ease: 'steps(3)' })
    const view = inView(picture.current, AMOUNT)
    lift(card)
    const state = { t: 0 }
    // (Called off on its way in, it turns round where it is.)
    const { grown, shown: lit } = reached.current
    const draw = () => {
      const a = onCard(card as HTMLImageElement, source)
      const q = grown * (1 - flightEase(state.t))
      if (a) renderer.draw([{ img: source, ...between(a, view, q), opacity: 1 }])
      el.style.setProperty('--arrive', (lit * (1 - clamp01(state.t / 0.6))).toFixed(3))
    }
    draw()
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

  // Another screenshot, as a CRT changes channel: the picture collapses to
  // a bright line, then a dot, and it opens on the next one.
  // (Clipped and brightened, never scaled: the bent picture is drawn for its
  // box, which stays put. The sides reach past the box, as the bow does.)
  function showShot(target: number) {
    const n = (target + shots.length) % shots.length
    if (n === shot) return
    // (The next one arrives whole: back to 100% first.)
    if (bigZoom > 0) {
      setBigZoom(0)
      stage.current?.scrollTo(0, 0)
      document.dispatchEvent(new Event('lens:measure'))
    }
    const picture = zoomed ? big.current : screen.current
    if (reducedMotion || !picture) {
      setShot(n)
      return
    }
    gsap.killTweensOf(picture)
    gsap.timeline()
      .fromTo(picture, { clipPath: 'inset(-20% -20% -20% -20%)', filter: 'brightness(1)' }, { clipPath: 'inset(49.4% -20% 49.4% -20%)', filter: 'brightness(2.4)', duration: 0.14, ease: 'power3.in' })
      .to(picture, { clipPath: 'inset(49.4% 50% 49.4% 50%)', duration: 0.07, ease: 'power2.in' })
      .call(() => setShot(n))
      .to(picture, { clipPath: 'inset(49.4% -20% 49.4% -20%)', duration: 0.08, ease: 'power2.out' }, '+=0.04')
      .to(picture, { clipPath: 'inset(-20% -20% -20% -20%)', filter: 'brightness(1)', duration: 0.18, ease: 'power3.out', clearProps: 'clipPath,filter' })
  }

  function tune(step: number) {
    if (leaving.current) return
    leaving.current = true
    onTune((index + step + count) % count)
  }

  // Keys: ← → screenshots, ↑ ↓ channels, + − 0 the enlarged picture's zoom,
  // Esc back to 100%, then the enlarged picture, then off.
  // (Before the first paint: the view shows on it, and a key pressed the
  // moment it appears must not be missed.)
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (leaving.current) return
      if (event.key === 'Escape') {
        if (zoomed && bigZoom > 0) zoomTo(0)
        else if (zoomed) shrink()
        else powerOff()
      } else if (zoomed && (event.key === '+' || event.key === '=')) zoomTo(bigZoom + 1)
      else if (zoomed && (event.key === '-' || event.key === '_')) zoomTo(bigZoom - 1)
      else if (zoomed && event.key === '0') zoomTo(0)
      else if (event.key === 'ArrowRight') showShot(shot + 1)
      else if (event.key === 'ArrowLeft') showShot(shot - 1)
      else if (event.key === 'ArrowDown' && !zoomed) tune(1)
      else if (event.key === 'ArrowUp' && !zoomed) tune(-1)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const many = shots.length > 1
  const label = `${project.title}, screen ${shot + 1} of ${shots.length}`

  // The album: the picture, its steps, and a strip of every screenshot.
  // Beside the notes on a wide screen; stacked (phones, tablets), on its
  // own tab, centred.
  const away = stacked && tab !== 'screenshots'
  const album = (
    <div className="tv__media" data-depth="16 10" aria-hidden={zoomed || away || undefined} inert={away || undefined}>
      <button ref={screen} type="button" className="tv__screen" onClick={event => { if (event.timeStamp - swiped.current > 400) enlarge() }} onPointerDown={swipeStart} onPointerUp={swipeEnd} onPointerCancel={() => { swipe.current = null }} aria-label={`Enlarge ${label}`} tabIndex={zoomed ? -1 : undefined}>
        <BentImage ref={picture} className="tv__shot" src={shots[shot]} full alt={label} />
      </button>
      {many && (
        <div className="tv__nav" data-in="">
          <button type="button" className="tv__step link label" data-lens="words" onClick={() => showShot(shot - 1)} aria-label="Previous screenshot" tabIndex={zoomed ? -1 : undefined}>[←] prev</button>
          <p className="tv__count label" data-lens="" aria-live="polite">{two(shot + 1)} / {two(shots.length)}</p>
          <button type="button" className="tv__step link label" data-lens="words" onClick={() => showShot(shot + 1)} aria-label="Next screenshot" tabIndex={zoomed ? -1 : undefined}>next [→]</button>
        </div>
      )}
      {many && (
        <ul className="tv__thumbs" data-in="" aria-label="Screenshots" style={{ '--n': shots.length }}>
          {shots.map((source, at) => (
            <li key={source}>
              <button type="button" className="tv__thumb" data-lens="" aria-current={at === shot || undefined} aria-label={`Screen ${at + 1} of ${shots.length}`} onClick={() => showShot(at)} tabIndex={zoomed ? -1 : undefined}>
                <img src={source} alt="" loading="lazy" decoding="async" draggable={false} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  const head = (
    <>
      <Marquee as="p" className="tv__kicker label" data-in="" data-lens="words">{kicker}</Marquee>
      <h2 ref={title} className="tv__title display" data-lens="words" style={{ '--longest': longestWord(project.title) }}>{project.title}</h2>
    </>
  )
  // The live site and the repository. (Stacked, under the title, on both tabs.)
  const linkLine = links.length > 0 && (
    <p className="tv__links" data-in="" data-lens="words">
      {links.map(([text, href]) => <a key={text} className="link" href={href} target="_blank" rel="noreferrer" tabIndex={zoomed ? -1 : undefined}>{text}</a>)}
    </p>
  )
  // The channels either side (↑ ↓), their names swiping where long.
  const tuner = (
    <nav className="tv__tune" data-in="" aria-label="Other projects">
      {([[-1, '↑', 'Previous project'], [1, '↓', 'Next project']] as const).map(([step, arrow, what]) => {
        const other = PROJECTS[(index + step + count) % count]
        return (
          <button key={step} type="button" className="tv__tuner link" data-lens="words" onClick={() => tune(step)} aria-label={`${what}: ${other.title}`} tabIndex={zoomed ? -1 : undefined}>
            <span className="label">[{arrow}]</span>
            <Marquee>{other.title}</Marquee>
          </button>
        )
      })}
    </nav>
  )
  const tabs: [Tab, string][] = [['description', 'Description'], ['screenshots', 'Screenshots']]

  return (
    <div ref={root} className={`tv${zoomed ? ' is-zoomed' : ''}${here ? ' is-here' : ''}`} role="dialog" aria-modal="true" aria-label={project.title} data-screen="blue" data-lens-frame="" data-lens-amount="0.7" data-lens-split="off">
      {/* The view's curved hairlines (warp.ts), over the backdrop. */}
      <svg className="lens__surface" aria-hidden="true" />
      {/* (Each part that can scroll is a lens frame of its own, so the bend
          follows its scroll: the whole view on a phone, the notes here.) */}
      <div className="tv__picture" data-backdrop="1" data-lens-frame="" data-lens-amount="0.7" data-lens-split="off" data-tab={stacked ? tab : undefined}>
        {stacked && (
          <>
            <header className="tv__top" aria-hidden={zoomed || undefined}>{head}{linkLine}</header>
            <div className="tv__tabs" role="tablist" aria-label="Show" aria-hidden={zoomed || undefined}>
              {tabs.map(([key, name]) => (
                <button key={key} type="button" role="tab" className="tv__tab link label" data-lens="words" aria-selected={tab === key} onClick={() => setTab(key)} tabIndex={zoomed ? -1 : undefined}><span className="tv__tabname">{name}</span></button>
              ))}
            </div>
          </>
        )}
        {album}

        <div ref={notes} className="tv__notes" data-depth="10 6" inert={(stacked && tab !== 'description') || undefined}>
          <div ref={info} className="tv__info" data-lens-frame="" data-lens-amount="0.7" data-lens-split="off" aria-hidden={zoomed || (stacked && tab !== 'description') || undefined}>
            {!stacked && head}
            <p className="tv__summary" data-in="" data-lens="words">{project.description ?? project.summary}</p>

            <section className="tv__block" data-in="" aria-labelledby="tv-stack">
              <h3 id="tv-stack" className="tv__head label" data-rule="top" data-lens="words">Tech stack</h3>
              <ul className="tv__stack">
                {project.stack.map(name => (
                  <li key={name} className="tv__chip" data-lens="">
                    {ICONS.has(name) && <img src={ICONS.get(name)} alt="" width="16" height="16" />}
                    <span>{name}</span>
                  </li>
                ))}
              </ul>
            </section>

            {(project.contribution?.length ?? 0) > 0 && (
              <section className="tv__block" data-in="" aria-labelledby="tv-mine">
                <h3 id="tv-mine" className="tv__head label" data-rule="top" data-lens="words">My contribution</h3>
                <ul className="tv__mine">
                  {project.contribution?.map(line => <li key={line} data-lens="words"><span className="tv__dot" aria-hidden="true" />{line}</li>)}
                </ul>
                {team && <p className="tv__team label" data-lens="words">{team}</p>}
              </section>
            )}

            {!stacked && linkLine}

            {!stacked && tuner}
          </div>
          {/* Where in the notes you are: a tuning dial down the right, and a
              cue while there is more below. */}
          <div ref={rail} className="tv__rail" data-lens="" data-cursor="drag" aria-hidden="true"><span className="tv__knob" /></div>
          <p className="tv__more label" data-lens="words" aria-hidden="true">[↓] scroll</p>
        </div>
        {stacked && <div className="tv__foot" aria-hidden={zoomed || undefined}>{tuner}</div>}

        {zoomed && (
          <div className="tv__lightbox" role="group" aria-label={`${project.title} screenshots, enlarged`}>
            {/* The picture on a stage that scrolls once it is zoomed in (its
                own lens frame, so the bend follows the scroll); a click on
                the stage around it goes back, as [esc] back does. */}
            <div ref={stage} className="tv__stage" style={{ '--zoom': ZOOMS[bigZoom] }} data-zoomed={bigZoom > 0 ? '' : undefined} data-lens-frame="" data-lens-amount={AMOUNT} data-lens-split="off" onClick={event => { if (event.target === event.currentTarget) shrink() }}>
              <div className="tv__big" ref={big} data-depth="8 5">
                <BentImage ref={bigPicture} className="tv__bigshot" src={shots[shot]} full alt={label} />
              </div>
            </div>
            {/* One line, as a certificate's (CertView: its classes, so the
                two bars stay one design): the project (swiping where it is
                too long), the steps, the zoom, the way back. */}
            <div className="tv__hud label" data-surface="hud">
              <Marquee as="p" className="cert__name" data-lens="words">
                <span className="cert__title">{project.title}</span>
                <span className="cert__meta">{kicker}</span>
              </Marquee>
              {many && (
                <div className="tv__nav">
                  <button type="button" className="tv__step link label" data-lens="words" onClick={() => showShot(shot - 1)} aria-label="Previous screenshot">[←] prev</button>
                  <p className="tv__count label" data-lens="" aria-live="polite">{two(shot + 1)} / {two(shots.length)}</p>
                  <button type="button" className="tv__step link label" data-lens="words" onClick={() => showShot(shot + 1)} aria-label="Next screenshot">next [→]</button>
                </div>
              )}
              <span className="doc__zoom tv__zoom">
                <button type="button" className="link" onClick={() => zoomTo(bigZoom - 1)} disabled={bigZoom === 0} aria-label="Zoom out" data-lens="">−</button>
                <button type="button" className="link doc__zoom-level" onClick={() => zoomTo(0)} aria-label={`Zoom ${Math.round(ZOOMS[bigZoom] * 100)}%, reset`} data-lens="" data-lens-whole=""><span aria-live="polite">{Math.round(ZOOMS[bigZoom] * 100)}%</span></button>
                <button type="button" className="link" onClick={() => zoomTo(bigZoom + 1)} disabled={bigZoom === ZOOMS.length - 1} aria-label="Zoom in" data-lens="">+</button>
              </span>
              <button ref={shut} type="button" className="cert__close tv__shut link label" data-lens="words" onClick={shrink} aria-label="Close the enlarged screenshot (Esc)">[esc] back</button>
            </div>
          </div>
        )}

        {/* The screenshot in flight between its card and the album. */}
        <canvas ref={canvas} className="tv__flight" aria-hidden="true" />

        <button ref={off} type="button" className="tv__off link label" data-lens="words" onClick={powerOff} hidden={zoomed} aria-label={`Close ${project.title} (Esc). Left and right arrows change the screenshot, up and down change the project.`}>[esc] close</button>
      </div>
    </div>
  )
}
