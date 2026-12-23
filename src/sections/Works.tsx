import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react'
import type { Project } from '../content/types'
import { useLayout } from '../board/useMode'
import { Photo } from '../ui/Photo'
import { PROJECTS } from '../content/projects'
import { CONTACT } from '../content/profile'
import { two, longestWord } from '../ui/format'
import { pageScroller, onPageScroll } from '../lens/scroller'

const GITHUB = CONTACT.socials.find(social => social.label === 'GitHub')?.href
// The channel guide on the board: each screenshot's left, top and width in vw,
// staggered so titles overlap the picture next to them.
// The spots span the width between the section's insets (7vw each side).
const INSET_SCALE = 0.86
// …and start below the section's heading.
const GUIDE_TOP = 8
type Spot = { x: number; y: number; w: number }
/** Opens project `index`, zooming in from the card's button. */
type OnOpen = (index: number, from: HTMLElement) => void

const SPOTS: Spot[] = [
  { x: 3, y: 13, w: 46 },
  { x: 54, y: 8, w: 40 },
  { x: 58, y: 44, w: 37 },
  { x: 5, y: 53, w: 42 },
  { x: 49, y: 76, w: 45 },
  { x: 6, y: 97, w: 40 },
  { x: 52, y: 114, w: 40 },
  { x: 6, y: 135, w: 40 },
]

/**
 * Selected works as channels: each a bare screenshot. On the board, as on
 * ntch.design, a card's category and title show only while it is pointed
 * at, focused, or the card nearest the middle of the glass ([data-near]);
 * pointed at, the beam redraws its title and a scanline sweeps the picture;
 * clicking tunes in, full screen.
 */
export default function Works({ onOpen }: { onOpen: OnOpen }) {
  // (The channel guide is the wide board's; phones and tablets get the reel.)
  const board = useLayout() === 'board'
  const section = useRef<HTMLElement>(null)

  // Which card is nearest the middle of the glass (only while the works
  // are on screen and the board is moving, and once it comes to rest).
  useEffect(() => {
    if (!board) return undefined
    const el = section.current
    if (!el) return undefined
    let timer = 0
    let near: Element | null = null
    const check = () => {
      const W = window.innerWidth
      const H = window.innerHeight
      let best: Element | null = null
      let bestDistance = Infinity
      for (const card of el.querySelectorAll('.work')) {
        const image = card.querySelector('.work__image')
        if (!image) continue
        const r = image.getBoundingClientRect()
        if (r.right < 0 || r.left > W || r.bottom < 0 || r.top > H) continue
        const distance = Math.hypot(r.left + r.width / 2 - W / 2, r.top + r.height / 2 - H / 2)
        if (distance < bestDistance) {
          bestDistance = distance
          best = card
        }
      }
      // (Only one well inside the glass counts.)
      if (best && bestDistance > Math.hypot(W, H) * 0.3) best = null
      if (best !== near) {
        near?.removeAttribute('data-near')
        best?.setAttribute('data-near', '')
        near = best
      }
    }
    // Only while the board moves (camera.ts: data-moving) can another card
    // come nearest: checked a few times a second then, and once at rest.
    const html = document.documentElement
    let inView = false
    // (Looked at just after a frame has been drawn, when the page's layout is
    // settled: asked in the middle of one, the browser had to settle it there
    // and then, 20 ms of a flight's frame.)
    let frame = 0
    let after = 0
    const soon = () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(after)
      frame = requestAnimationFrame(() => { after = window.setTimeout(() => { if (inView) check() }) })
    }
    const follow = () => {
      window.clearInterval(timer)
      timer = 0
      if (!inView) return
      if (html.hasAttribute('data-moving')) timer = window.setInterval(soon, 160)
      soon()
    }
    const motion = new MutationObserver(follow)
    motion.observe(html, { attributes: true, attributeFilter: ['data-moving'] })
    const sight = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      if (!inView) {
        near?.removeAttribute('data-near')
        near = null
      }
      follow()
    })
    sight.observe(el)
    return () => {
      sight.disconnect()
      motion.disconnect()
      window.clearInterval(timer)
      cancelAnimationFrame(frame)
      window.clearTimeout(after)
      near?.removeAttribute('data-near')
    }
  }, [board])

  const head = (
    <header className="works__head">
      <p className="label" data-lens="words" data-r="scramble">[01] channel guide — {two(PROJECTS.length)} works</p>
      <h2 id="works-title" className="works__title display" data-lens="words" data-r="chars">Works</h2>
    </header>
  )
  const all = GITHUB && <a className="works__all link" href={GITHUB} target="_blank" rel="noreferrer" data-lens="words">all repositories</a>

  return (
    <section ref={section} id="works" className={`works${board ? ' works--board' : ''}`} data-screen="blue" data-cluster-key="works" data-cluster-name="Works" aria-labelledby="works-title">
      {board ? (
        <>
          {head}
          {PROJECTS.map((project, index) => <Work key={project.slug} project={project} index={index} spot={SPOTS[index % SPOTS.length]} onOpen={onOpen} />)}
          {all}
        </>
      ) : <Reel section={section} head={head} all={all} onOpen={onOpen} />}
    </section>
  )
}

// Scroll-driven animations (sections.css runs the slide natively where
// they exist; elsewhere a scroll listener moves the row the same way).
const SCROLL_DRIVEN = typeof CSS !== 'undefined' && CSS.supports?.('(animation-timeline: scroll()) and (animation-range: 0% 100%)')
// The progress meter's cells, each bent with the glass, so the row curves.
const SEGMENTS = Array.from({ length: 20 }, (_, i) => i)
// (Still: under reduced motion, and on the board on a phone, where nothing
// scrolls to slide the row: the cards stack.)
const still = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector<HTMLElement>('.lens')?.dataset.mode === 'board'

/**
 * On phones and tablets (the scrolling page) the page's own scroll slides
 * the works: the section pins, and scrolling down moves the row of cards in
 * from the right, scrubbed both ways, until the last card is in front; then
 * the page carries on. (The section is the row's run taller than the
 * screen; sections.css ties the row to the section's view timeline.) The
 * pin and the row are lens frames, so the cards bend where they show. With
 * reduced motion nothing pins: the cards stack.
 */
function Reel({ section, head, all, onOpen }: { section: RefObject<HTMLElement | null>; head: ReactNode; all: ReactNode; onOpen: OnOpen }) {
  const pin = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const count = PROJECTS.length

  useEffect(() => {
    const host = section.current
    const box = pin.current
    const row = track.current
    if (!host || !box || !row) return undefined
    let run = 0
    let frame = 0
    // Read once per layout, never per scroll frame (a read there, after the
    // lens has written its bends, forced the browser to restyle mid-frame):
    // where the section starts on the page, how long it stays pinned, and
    // where each card starts along the row.
    let top = 0
    let span = 0
    let starts: number[] = []
    // How far the row has to travel: until the last card rests where the
    // first one did (centred, sections.css).
    const measure = () => {
      const first = row.firstElementChild as HTMLElement | null
      const last = row.lastElementChild as HTMLElement | null
      run = still() || !first || !last ? 0 : Math.max(0, Math.round(last.offsetLeft - first.offsetLeft))
      host.style.setProperty('--works-run', `${run}px`)
      y = pageScroller().scrollTop
      top = host.getBoundingClientRect().top + y
      span = host.offsetHeight - box.offsetHeight
      starts = [...row.children].map(card => (card as HTMLElement).offsetLeft - (first?.offsetLeft ?? 0))
      shown = -1
      follow()
    }
    // Where the page is in the section's pinned span (0 → 1). The scroll
    // offset is read in the scroll event, never here: in the frame callback,
    // after the lens has written its bends, reading it forced the browser to
    // restyle and lay out the whole page mid-frame, on every frame of every
    // scroll, the biggest single cost of scrolling on a phone.
    let y = pageScroller().scrollTop
    let shown = -1 // the progress last applied
    const follow = () => {
      frame = 0
      const p = span > 0 ? Math.min(1, Math.max(0, (y - top) / span)) : 0
      // (Elsewhere on the page it stays at 0 or 1: nothing to do.)
      if (p === shown) return
      shown = p
      if (!SCROLL_DRIVEN && !still()) {
        row.style.translate = `${(-p * run).toFixed(1)}px 0`
        box.querySelectorAll<HTMLElement>('.works__fill').forEach((fill, i) => { fill.style.opacity = p * SEGMENTS.length > i ? '1' : '0' })
      }
      // (The card in front: the one whose start the row has slid to.)
      const slid = p * run
      let best = 0
      starts.forEach((start, index) => { if (Math.abs(start - slid) < Math.abs(starts[best] - slid)) best = index })
      setAt(p >= 0.999 ? count - 1 : best)
    }
    const onScroll = () => {
      y = pageScroller().scrollTop
      if (!frame) frame = requestAnimationFrame(follow)
    }
    // Tabbing to a card scrolls the page to where that card is in front.
    const onFocus = (event: FocusEvent) => {
      const card = event.target instanceof Element ? event.target.closest<HTMLElement>('.work') : null
      if (!card || still()) return
      const first = row.children[0] as HTMLElement
      const span = host.offsetHeight - box.offsetHeight
      // (How far through the run this card's start lines up with the first's.)
      const share = run ? Math.min(1, (card.offsetLeft - first.offsetLeft) / run) : 0
      // (A frame on, after the browser's own scroll to the focused element,
      // which would otherwise cut this one short.)
      requestAnimationFrame(() => {
        const top = pageScroller().scrollTop + host.getBoundingClientRect().top + span * share
        pageScroller().scrollTo({ top, behavior: 'smooth' })
      })
    }
    measure()
    const sizes = new ResizeObserver(measure)
    sizes.observe(row)
    sizes.observe(box)
    // (Anything above growing or shrinking moves where the section starts.)
    sizes.observe(document.body)
    document.fonts?.ready.then(measure)
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    motion.addEventListener('change', measure)
    const stopScroll = onPageScroll(onScroll)
    row.addEventListener('focusin', onFocus)
    return () => {
      sizes.disconnect()
      motion.removeEventListener('change', measure)
      stopScroll()
      row.removeEventListener('focusin', onFocus)
      cancelAnimationFrame(frame)
      host.style.removeProperty('--works-run')
    }
  }, [section, count])

  return (
    <div ref={pin} className="works__pin" data-lens-frame="">
      {head}
      <div ref={track} className="works__track" data-lens-frame="" role="group" aria-roledescription="carousel" aria-label="Works">
        {PROJECTS.map((project, index) => <Work key={project.slug} project={project} index={index} spot={null} onOpen={onOpen} />)}
      </div>
      <div className="works__progress label">
        <span className="works__rail" data-lens="words" aria-hidden="true" style={{ '--n': SEGMENTS.length }}>
          {SEGMENTS.map(i => <span key={i} className="works__seg lens-unit" style={{ '--i': i }}><span className="works__fill" /></span>)}
        </span>
        <p className="works__count" data-lens="" aria-live="polite">{two(at + 1)} / {two(count)}</p>
      </div>
      {all}
    </div>
  )
}

function Work({ project, index, spot, onOpen }: { project: Project; index: number; spot: Spot | null; onOpen: OnOpen }) {
  // (The guide's spots, set inside the section's inset: clear of the rim.)
  const style = spot ? { left: `calc(var(--inset) + ${spot.x * INSET_SCALE}vw)`, top: `${spot.y + GUIDE_TOP}vw`, width: `${spot.w * INSET_SCALE}vw` } : undefined
  // The screen zooms in on this card (App).
  const open = (event: MouseEvent<HTMLButtonElement>) => onOpen(index, event.currentTarget)

  return (
    <figure className="work" style={style} data-slug={project.slug} data-beam-host="">
      <button type="button" className="work__image" onClick={open} aria-label={`Open ${project.title}`} data-cursor="plus" data-lens="">
        <Photo src={project.images[0]} alt={`${project.title}, first screen`} data-bent="work" />
        <span className="work__sweep" aria-hidden="true" />
      </button>
      <figcaption className="work__caption" style={{ '--longest': longestWord(project.title) }}>
        {/* (The boxed chip bends whole, box and text together: in pieces its
            words would bend off its flat box. The title letter by letter.) */}
        <span className="label" data-lens="" data-lens-box="">ch {two(index + 1)} · {project.category}</span>
        <h3 className="work__title display" data-lens="words">{project.title}</h3>
      </figcaption>
    </figure>
  )
}
