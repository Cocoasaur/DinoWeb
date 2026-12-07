import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import type { Around, Side } from '../board/camera'
import { lensGeometry, bend, glassInsets } from '../lens/warp'
import { whenBooted } from '../boot'
import { pixelRuns, PIXEL_ADVANCE, PIXEL_ROWS } from './pixelType'

// Edge signposts: the board's camera rests so one section fills the glass,
// and nothing shows of what lies beyond its sides. On demand, a tiny line of
// the CRT's own OSD lettering at the middle of a side names the section
// beyond it ("◀ ABOUT"). Never there at rest, except to teach:
// - all of them show for TEACH_MS as the camera comes to rest on a section,
//   for the first TEACH_ARRIVALS arrivals in this browser, so a visitor
//   learns the sides answer (unseen, they were never found); after that,
//   never;
// - with a mouse, a side's signpost also shows while the pointer is near
//   that side of the glass (ZONE_X, ZONE_Y), and a click on it flies there;
// - by finger they are only to look at: a tap meant for what is under one
//   (the home index's last line, under the bottom one) still reaches it.
// Each is drawn bent through the glass, pixel by pixel (lens/glass.js bend),
// once per screen size: they stay put on the screen, so nothing is redrawn
// as the board moves.

/** Share of the screen's width (each side) and height (top and bottom) where the pointer wakes a side's signpost. */
const ZONE_X = 0.14
const ZONE_Y = 0.16
/** How long the signposts show on arriving at a section (ms), and for how many arrivals per browser. */
const TEACH_MS = 2200
const TEACH_ARRIVALS = 3
const TEACH_KEY = 'signposts-taught'
/** The first lesson waits this long after the loading screen starts to lift (ms), so it is seen. */
const TEACH_AFTER_BOOT_MS = 700
/** One OSD pixel, in page px: by the screen's width, within these bounds (PHONE_PIXEL under 768 px). */
const PIXEL_PER_WIDTH = 1 / 720
const PIXEL_MIN = 2
const PIXEL_MAX = 3.2
const PHONE_PIXEL = 1.6
/** Under this screen width (px) the side signposts run along the edge, and pixels are PHONE_PIXEL. */
const VERTICAL_BELOW = 768
/** Along the edge: the gap between the name and its chevron, in pixels. */
const SPINE_GAP = 3
/** The knock-out outline round the letters, in the section's own colour (lens.css), px. */
const OUTLINE = 1.5
/** The gap between the glass's visible edge and a signpost, page px: across the sides, and at the top and bottom. */
const GAP_X = 0.012 // share of the width
const GAP_Y = 0.018 // share of the height
const GAP_MIN = 8
/** The least height of what a finger or pointer can hit (px), and the side padding. */
const HIT = 44
const HIT_PAD_X = 12
const HIT_PAD_Y = 8

const SIDES: Side[] = ['left', 'right', 'up', 'down']
const CHEVRON: Record<Side, string> = { left: '◀', right: '▶', up: '▲', down: '▼' }

/** What Lens gets: the camera's rests go straight to show(). */
export interface SignpostsHandle {
  show(around: Around | null): void
}

interface Props {
  ref?: Ref<SignpostsHandle>
  /** Hidden whatever the camera says (a full-screen view is open). */
  hidden?: boolean
  /** Fly to `el`, arriving at board height `at`. */
  onGo(el: HTMLElement, at: number): void
}

interface Drawn {
  /** The hit box, screen px. */
  box: { left: number; top: number; width: number; height: number }
  /** The drawing's own box (its viewBox), screen px. */
  view: string
  width: number
  height: number
  chevron: string
  name: string
  letters: number
  vertical: boolean
}

// One signpost's line, bent through the glass: runs of lit pixels as
// quadrilaterals whose corners each go through the barrel, one path for the
// chevron and one for the name (one path each, so neighbouring pixels never
// show a seam). Across the top and bottom, and the sides of a wide screen,
// the line reads across: "◀ ABOUT", "WORKS ▶". On a narrow screen the sides
// have no room beside the content: there the name runs along the edge like
// a book's spine (up the left, down the right), its chevron where it starts.
function draw(side: Side, label: string, width: number, height: number): Drawn {
  const px = width < VERTICAL_BELOW ? PHONE_PIXEL : Math.min(PIXEL_MAX, Math.max(PIXEL_MIN, width * PIXEL_PER_WIDTH))
  const inset = glassInsets(width, height)
  const gapX = Math.max(GAP_MIN, width * GAP_X)
  const gapY = Math.max(GAP_MIN, height * GAP_Y)
  const vertical = (side === 'left' || side === 'right') && width < VERTICAL_BELOW
  const name = pixelRuns(label)
  const chevron = pixelRuns(CHEVRON[side])
  // Each part's pixel (u along its line, v down its letters) to page px.
  type Place = (u: number, v: number) => [number, number]
  let placeName: Place
  let placeChevron: Place
  if (vertical) {
    // A column PIXEL_ROWS wide: the name, a gap, the chevron (upright).
    const span = (name.width + SPINE_GAP + PIXEL_ROWS) * px
    const top = height / 2 - span / 2
    const x = side === 'left' ? inset.left + gapX : width - inset.right - gapX - PIXEL_ROWS * px
    // (The chevron is 5 wide: centred in the column.)
    const cx = x + ((PIXEL_ROWS - (PIXEL_ADVANCE - 1)) / 2) * px
    if (side === 'left') {
      // Read upwards, the chevron below where the name starts.
      const foot = top + name.width * px
      placeName = (u, v) => [x + v * px, foot - u * px]
      placeChevron = (u, v) => [cx + u * px, foot + SPINE_GAP * px + v * px]
    } else {
      // Read downwards, the chevron above.
      const start = top + (PIXEL_ROWS + SPINE_GAP) * px
      placeChevron = (u, v) => [cx + u * px, top + v * px]
      placeName = (u, v) => [x + (PIXEL_ROWS - v) * px, start + u * px]
    }
  } else {
    // One line: chevron, a space, the name (the name first on the right).
    const units = name.width + PIXEL_ADVANCE * 2
    const w = units * px
    const h = PIXEL_ROWS * px
    const x = side === 'left' ? inset.left + gapX : side === 'right' ? width - inset.right - gapX - w : width / 2 - w / 2
    const y = side === 'up' ? inset.top + gapY : side === 'down' ? height - inset.bottom - gapY - h : height / 2 - h / 2
    const nameAt = side === 'right' ? 0 : PIXEL_ADVANCE * 2
    const chevronAt = side === 'right' ? name.width + 1 + PIXEL_ADVANCE : 0
    placeName = (u, v) => [x + (nameAt + u) * px, y + v * px]
    placeChevron = (u, v) => [x + (chevronAt + u) * px, y + v * px]
  }
  const g = lensGeometry({ left: 0, top: 0, width, height })
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const path = (runs: [number, number, number][], place: Place): string => runs.map(([ru, rv, length]) => {
    const corners = [[ru, rv], [ru + length, rv], [ru + length, rv + 1], [ru, rv + 1]].map(([u, v]) => bend(g, ...place(u, v)))
    for (const [cx, cy] of corners) {
      x0 = Math.min(x0, cx)
      y0 = Math.min(y0, cy)
      x1 = Math.max(x1, cx)
      y1 = Math.max(y1, cy)
    }
    return `M${corners.map(([cx, cy]) => `${cx.toFixed(2)} ${cy.toFixed(2)}`).join('L')}Z`
  }).join('')
  const namePath = path(name.runs, placeName)
  const chevronPath = path(chevron.runs, placeChevron)
  // (Room for the knock-out outline round the letters: OUTLINE px.)
  x0 -= OUTLINE
  y0 -= OUTLINE
  x1 += OUTLINE
  y1 += OUTLINE
  const padX = Math.max(HIT_PAD_X, (HIT - (x1 - x0)) / 2)
  const padY = Math.max(HIT_PAD_Y, (HIT - (y1 - y0)) / 2)
  return {
    box: { left: x0 - padX, top: y0 - padY, width: x1 - x0 + padX * 2, height: y1 - y0 + padY * 2 },
    view: `${x0.toFixed(2)} ${y0.toFixed(2)} ${(x1 - x0).toFixed(2)} ${(y1 - y0).toFixed(2)}`,
    width: x1 - x0,
    height: y1 - y0,
    chevron: chevronPath,
    name: namePath,
    letters: [...label].length + 2,
    vertical,
  }
}

// The side whose zone the pointer at (x, y) is in, on a `width` × `height`
// screen: in a corner, the one it is deeper into.
function zoneAt(x: number, y: number, width: number, height: number): Side | null {
  const sx = Math.min(x, width - x) / (width * ZONE_X)
  const sy = Math.min(y, height - y) / (height * ZONE_Y)
  if (sx >= 1 && sy >= 1) return null
  if (sx < sy) return x < width / 2 ? 'left' : 'right'
  return y < height / 2 ? 'up' : 'down'
}

const readTaught = (): number => {
  try {
    return Number(localStorage.getItem(TEACH_KEY)) || 0
  } catch {
    return TEACH_ARRIVALS
  }
}
const writeTaught = (count: number) => {
  try {
    localStorage.setItem(TEACH_KEY, String(count))
  } catch {
    // (No storage: taught for this visit only.)
  }
}

export function Signposts({ ref, hidden = false, onGo }: Props) {
  const [around, setAround] = useState<Around | null>(null)
  const [near, setNear] = useState<Side | null>(null)
  const [teaching, setTeaching] = useState(false)
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
  const [mouse] = useState(() => window.matchMedia('(hover: hover) and (pointer: fine)').matches)
  const booted = useRef(false)
  const latest = useRef<Around | null>(null)
  const taughtAt = useRef<HTMLElement | null>(null)
  const teachTimer = useRef(0)

  // A few first arrivals at a section show the way on (once the loading
  // screen is out of the way).
  const teach = useCallback((next: Around | null) => {
    if (!next || !booted.current || next.here === taughtAt.current) return
    taughtAt.current = next.here
    const taught = readTaught()
    if (taught >= TEACH_ARRIVALS || !Object.keys(next.beyond).length) return
    writeTaught(taught + 1)
    setTeaching(true)
    window.clearTimeout(teachTimer.current)
    teachTimer.current = window.setTimeout(() => setTeaching(false), TEACH_MS)
  }, [])

  useImperativeHandle(ref, () => ({
    show(next) {
      latest.current = next
      setAround(next)
      // (Moving again ends a lesson at once.)
      if (!next) {
        window.clearTimeout(teachTimer.current)
        setTeaching(false)
      }
      teach(next)
    },
  }), [teach])

  // (Home came to rest behind the loading screen: its lesson waits for it to lift.)
  useEffect(() => {
    let timer = 0
    const cancel = whenBooted(() => {
      timer = window.setTimeout(() => {
        booted.current = true
        teach(latest.current)
      }, TEACH_AFTER_BOOT_MS)
    })
    return () => {
      cancel()
      window.clearTimeout(timer)
    }
  }, [teach])
  useEffect(() => () => window.clearTimeout(teachTimer.current), [])

  // The glass's size (as Lens sizes it: the window's inner size).
  useLayoutEffect(() => {
    let timer = 0
    const resize = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setSize(last => (last.width === window.innerWidth && last.height === window.innerHeight ? last : { width: window.innerWidth, height: window.innerHeight })), 120)
    }
    window.addEventListener('resize', resize)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', resize)
    }
  }, [])

  // With a mouse: which side's zone the pointer is in, once a frame at most,
  // and only a change re-renders.
  useEffect(() => {
    if (!mouse) return undefined
    let frame = 0
    let at: { x: number; y: number } | null = null
    let shown: Side | null = null
    const apply = () => {
      frame = 0
      const side = at ? zoneAt(at.x, at.y, window.innerWidth, window.innerHeight) : null
      if (side === shown) return
      shown = side
      setNear(side)
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      at = { x: event.clientX, y: event.clientY }
      frame ||= requestAnimationFrame(apply)
    }
    const away = (event: PointerEvent) => {
      if (event.relatedTarget) return
      at = null
      frame ||= requestAnimationFrame(apply)
    }
    window.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('pointerout', away)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      document.removeEventListener('pointerout', away)
    }
  }, [mouse])

  // Each side's drawing, for the section beyond it, at this screen size.
  const drawn = useMemo(() => {
    const out: Partial<Record<Side, Drawn & { el: HTMLElement; at: number }>> = {}
    if (!around) return out
    for (const side of SIDES) {
      const beyond = around.beyond[side]
      if (!beyond) continue
      const label = beyond.el.dataset.clusterName ?? beyond.el.dataset.clusterKey ?? ''
      out[side] = { ...draw(side, label, size.width, size.height), ...beyond }
    }
    return out
  }, [around, size])

  return (
    <div className="signposts" aria-hidden="true" data-touch={mouse ? undefined : ''}>
      {SIDES.map(side => {
        const post = drawn[side]
        if (!post) return null
        const on = !hidden && (near === side || teaching)
        return (
          <a
            key={`${side}:${post.el.id}`}
            className="signpost"
            href={`#${post.el.id}`}
            tabIndex={-1}
            data-side={side}
            data-spine={post.vertical ? '' : undefined}
            data-on={on ? '' : undefined}
            style={{ left: post.box.left, top: post.box.top, width: post.box.width, height: post.box.height, '--letters': post.letters }}
            onClick={event => {
              event.preventDefault()
              onGo(post.el, post.at)
            }}
          >
            <svg viewBox={post.view} width={post.width} height={post.height} aria-hidden="true">
              <path className="signpost__chevron" d={post.chevron} />
              <path d={post.name} />
            </svg>
          </a>
        )
      })}
    </div>
  )
}
