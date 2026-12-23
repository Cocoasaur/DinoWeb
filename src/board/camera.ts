import { gsap } from '../motion/gsap'
import { FLIGHT, flightEase } from '../motion/pace'
import { placeClusters, type Box, type Bounds } from './layout'
import { glassInsets, type Frame } from '../lens/warp'

type Point = { x: number; y: number }
/** The camera: the board point at the middle of the screen, and the zoom. */
export type Pose = { x: number; y: number; z: number }
/** Where the middle of the screen may rest. */
type Cover = { minX: number; maxX: number; minY: number; maxY: number }
/** A cluster's content's extent, board px. */
type Content = { x0: number; x1: number; y0: number; y1: number }
type Insets = { top: number; right: number; bottom: number; left: number }
export interface FlyOptions { duration?: number; ease?: string | ((t: number) => number); instant?: boolean; busy?: boolean; maxZoom?: number; hop?: boolean; at?: number }
/** A side of the screen. */
export type Side = 'left' | 'right' | 'up' | 'down'
/** A section beyond one side of the screen, and the board height to arrive at in it (flyToElement's `at`). */
export interface Beyond { el: HTMLElement; at: number }
/** At rest: the section filling the screen, and the sections beyond its sides. */
export interface Around { here: HTMLElement; beyond: Partial<Record<Side, Beyond>> }

interface CameraOptions {
  /** The board's world: it holds the clusters, and the camera moves it. */
  world: Frame
  onNearest?: (index: number, cluster: HTMLElement) => void
  onOverview?: (open: boolean) => void
  onLayout?: () => void
  onZoom?: (far: boolean) => void
  /**
   * What lies beyond each side of the screen, at full size on the sections:
   * while the camera moves (by hand or in flight; `still` false) and once it
   * comes to rest (`still` true). Null where there is nothing to say: zoomed
   * in or out, the map, a pinch, a view open. Only on a change (a different
   * section beyond a side, coming to rest, moving again), never per frame.
   * The lean towards the pointer doesn't count as moving. `out`: the view
   * is breathed out (PRESS_ZOOM: dragged, swiped, coasting, or easing back
   * in after), told as it starts and as it ends.
   */
  onAround?: (around: Around | null, still: boolean, out: boolean) => void
}

/** The board's camera (createBoardCamera). */
export interface BoardCamera {
  flyTo(pose: { x: number; y: number; z?: number }, options?: FlyOptions): void
  flyToElement(el: Element, options?: FlyOptions): void
  focus(box: Box, options?: { duration?: number }): void
  focusOn(el: Element, options?: { duration?: number }): void
  release(options?: { duration?: number }): void
  handBack(el: Element | null): void
  goHome(): void
  readonly pose: Pose
  destroy(): void
}

// After ntch.design's board camera (WORLD and PAN in its bundle): zoom up to
// 1, an elastic edge (rubberCamera, 0.55), arrow keys at 640 px/s, the view
// breathing out while you drag (its
// "press"), and leaning towards the pointer (its "look"). Unlike ntch there
// is no magnet: the board stays exactly where you leave it.
const MAX_ZOOM = 1
// Zooming in on something being opened may go this far.
const FOCUS_ZOOM = 2.6
const MIN_ZOOM = 0.25
const OVERVIEW_MAX = 0.55
const RUBBER = 0.55
const FRICTION = 0.3 // seconds for a fling to lose ~63% of its speed
const DRAG_START = 5 // px before a press becomes a drag
// …by finger: a tap wobbles more than a click, and must stay a tap.
const TOUCH_DRAG_START = 10
// A pinch let go zoomed out past this opens the map of the board (the
// overview); short of it, the board springs back in to a section. Never an
// in-between zoom, with columns cut off side by side.
const PINCH_MAP = 0.8
// Two fingers spread zoom in, up to this, and it stays there (to read small
// print, or look closer at a picture); pinched back, out again. Let go
// within PINCH_WHOLE of full size, it settles at full size; a pinch that
// begins zoomed in stops at full size, and the next opens the map. (A mouse's Ctrl
// + wheel still stops at full size: MAX_ZOOM.)
const PINCH_MAX_ZOOM = 2.5
const PINCH_WHOLE = 1.06
const PAN_SPEED = 640 // px/s, arrow keys
// A mouse wheel turns in notches, each a jump of 100 px or so: the board
// glides over each instead, most of it in the first frames and all of it in
// about 0.12 s (it closes this much of what is left, by e, every WHEEL_EASE
// seconds). A trackpad's small steps are a movement already: they stay 1:1.
const WHEEL_EASE = 0.035
const WHEEL_REST = 0.5 // px: within this a glide has arrived
const WHEEL_NOTCH = 120 // what browsers call one notch (wheelDelta)
const WHEEL_NOTCH_LEAST = 40 // px: a step smaller than this is no notch, whatever it is called
// A flight taken over by hand (a drag, the wheel) part-way through a zoom:
// the zoom still arrives, eased by this (seconds), under the hand.
const ZOOM_ARRIVE = 0.12
// A long flight used to hop out (to 0.75) on the way: that showed the open
// board between and beyond the sections. Flights keep their zoom now, and
// their path keeps to the sections (flyTo: GUIDED_PATH).
const HOP_ZOOM = 1
// The middle of the screen may rest no further out than the outermost
// clusters' edges allow: the screen never shows the open board past them.
const SLACK = 0 // how far past the outermost clusters the centre may rest, in screens
// Dragged past where it may rest, the board creeps at most this share of a
// screen (was a quarter): only a glimpse of the open board, then it springs back.
const RUBBER_REACH = 0.1
// A flight's path is drawn towards where the camera may rest (allowed: on
// or near a cluster) along the way, so it travels over sections rather than
// cutting across the board's empty corners; its ends stay exact.
const GUIDED_PATH = true
const PATH_SAMPLES = 64
const PATH_SMOOTH = 6 // samples: the bend's smoothing (a Gaussian's sigma)
// While it moves by hand (a drag, the wheel, the arrow keys, a fling) the
// middle of the screen may roam this close to some cluster (a share of the
// screen's width and height, at the zoom it is at): the board's empty
// corners (under Contact, beside Certificates) are not somewhere to go.
// Dragged further, the board creeps and springs back. Once it comes to
// rest it settles on a section (SNAP).
const GUIDE_X = 0.08
const GUIDE_Y = 0.1
// A cluster with nothing under it on the board (the end of its column:
// Contact, Certificates) doesn't let the view rest past its bottom: at most
// this share of the screen's height of the field below its content shows
// above the glass's bottom edge (instead of GUIDE_Y past it, which left the
// bottom half of the screen empty paper). Dragged further, it creeps and springs back.
const CONTACT_BOTTOM_PAD = 0.04
// At rest the screen shows one section edge to edge, never the open board
// between sections: the camera settles where the nearest cluster covers the
// whole screen (the band the glass's rim hides along each side may run past
// it), and the lean towards the pointer stays within that too. A cluster
// smaller than the screen (zoomed out) is centred.
const SNAP = true
// Coming to rest between two sections of a column (the middle of the
// screen within the column's width), it settles on one of them rather than
// on a section beside the column: a sideways step out of the column counts
// this many times as far as the same step up or down. (On a tall phone
// screen the next column's side lay nearer than the next section down, and
// a straight swipe down from home came to rest on About, to the side.) Out
// in the open board between columns, every way counts the same.
const SNAP_ACROSS = 2
// A section counts as beyond a side of the screen (onAround) if it is the
// nearest one past that side whose span covers at least this share of what
// the screen shows across that side: beside the part of a tall section on
// screen, not merely somewhere beside it (Certificates' foot has open board
// to its right, so nothing is beyond its right side there).
const BEYOND_OVERLAP = 0.4
// …and lies within this share of a screen past that side: the next column
// or the next section down, never one further off across open board.
const BEYOND_REACH = 0.5
// A section flown to keeps its content inside what the glass shows (its
// glassInsets), with this share of the screen's width to spare: the flight
// zooms out just enough if it wouldn't fit, and until the board is moved by
// hand again the lean may not push it under the rim (Contact's email fills
// the screen's width, and the lean is ~12% of it).
// (0.012 let a section's text sit in the rim's darkened, haloed band, where
// it read as cut off and soft: Experience's company column.)
const FRAME_PAD = 0.035
// Whether that lean limit applies at all (false: the lean is as free after
// a flight as anywhere else, and a wide section can run under the rim).
const FLIGHT_LEAN_GUARD = true
// The lean never pushes a section's content under the rim at the top or
// bottom, anywhere (not only after a flight): what shows of it stays in view.
const LEAN_KEEPS_CONTENT = true
const CONTENT_MS = 1000
// The view leans towards the pointer: twice ntch's WORLD.lookPx (90 × 60 of
// its 1512 × 982 layout px), which across a whole section is too slight to
// notice. The pointer is smoothed first (ntch's eye, 180 ms), then the lean
// follows it (lookEaseMs 300); halved in the overview (lookOpenScale).
const LOOK_X = 180 / 1512
const LOOK_Y = 120 / 982
const EYE_EASE = 0.18 // seconds
const LOOK_EASE = 0.3 // seconds
const LOOK_OVERVIEW = 0.5
const LOOK_REST = 0.5 // px: within this the lean has arrived
// While you drag (or a fling coasts) the view breathes out by this share,
// around the point you grabbed, and back in once it stops: ntch's press
// (zoom · (1 − 0.08 · press), rising over ~160 ms, falling over 280 ms).
const PRESS_ZOOM = 0.1
// Zoomed out past this the board counts as far (the glass goes dark between
// the fields); back in past FAR_OUT it is near again. A flight never
// zooms out on the way, so never crosses it.
// At rest a section may sit a little under full size (poseFor zooms out
// just enough that its content clears the glass's curved edge: on a tablet
// or a phone on its side, about 0.97). Down to here still counts as among
// the sections (onAround); zoomed in never does.
const AMONG_LEAST = 0.9
const FAR_IN = 0.68
const FAR_OUT = 0.74
// The world keeps its own GPU layer (will-change) only while it moves, so at
// rest the browser draws it again at the zoom it stopped at (sharp text close
// up, few tiles zoomed out) instead of scaling one drawing for good.
const MOVING_MS = 280
// Pointer moves under this many px don't move the lean.
const LOOK_JITTER = 6
const PRESS_IN = 0.16 // seconds
const PRESS_OUT = 0.28 // seconds

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

// ntch's rubber band: past [min, max] a value only creeps, up to `range`.
function rubber(value: number, min: number, max: number, range: number): number {
  const give = (d: number) => range * (1 - 1 / ((d * RUBBER) / range + 1))
  return value < min ? min - give(min - value) : value > max ? max + give(value - max) : value
}

/**
 * The free-roam camera over the board. `world` holds the clusters
 * ([data-cluster-key], laid out by placeClusters). The camera is the board
 * point at the middle of the screen and a zoom; it is written to `world` as
 * one transform each frame, and to `world.lensScale` for the lens.
 *
 * Drag (with fling), wheel (pans; Ctrl zooms about the cursor), arrow keys,
 * +/-, 0 for home, M for the overview, 1–7 for each cluster, hash links and
 * keyboard focus all move it. When it comes to rest near a cluster it eases
 * onto it. On top of that the view leans a little towards the pointer (a
 * display-only offset: nothing that reasons about the camera sees it).
 * `onNearest(index, cluster)` reports the cluster nearest the middle, and
 * `onLayout()` that the clusters have been (re)placed.
 */
export function createBoardCamera({ world, onNearest, onOverview, onLayout, onZoom, onAround }: CameraOptions): BoardCamera {
  const root = document.documentElement
  const cam: Pose = { x: 0, y: 0, z: 1 }
  const vel = { x: 0, y: 0 }
  const look = { x: 0, y: 0 } // the lean towards the pointer, screen px
  let pointer: Point | null = null
  let eye: Point | null = null // the pointer, smoothed
  let far = false // zoomed out past FAR_IN
  let press = 0 // 0–1: how far the view has breathed out for a drag
  let pressBack: { from: number; t: number } | null = null // { from, t } while it breathes back in
  let pressAt = { x: 0, y: 0 } // the screen point the drag grabbed
  let W = 0
  let H = 0
  let clusters: HTMLElement[] = []
  let boxes = new Map<HTMLElement, Box>()
  // (Placed by layout(), before anything reads them.)
  let bounds: Bounds = { left: 0, top: 0, right: 0, bottom: 0 }
  let floors = new Set<Box>() // the clusters at the end of their column (CONTACT_BOTTOM_PAD)
  let floorInset = 0 // how much of the screen's bottom the glass hides (px)
  let home: Pose = { x: 0, y: 0, z: 1 }
  let drag: { id: number; touch: boolean; x: number; y: number; lastX: number; lastY: number; moving: boolean } | null = null // a press, and once it moves, a drag
  // Fingers on the board (pointerId → where), and while two are down a
  // pinch: { d, mid, cam, z } as it started.
  const fingers = new Map<number, Point>()
  let pinch: { d: number; mid: Point; cam: Pose; last?: Point } | null = null
  let free: Pose | null = null // where a drag or wheel gesture would put the camera without the edge
  let flight: gsap.core.Tween | null = null
  let flightTo: Pose | null = null // where the flight under way will land
  let zoomTo: number | null = null // the zoom a flight cut short was making for
  const glide = { x: 0, y: 0 } // what is left of the wheel's notches, screen px
  let overview: Pose | null = null // the pose to return to
  let focused: Pose | null = null // while a panel is open: the pose to return to
  const contents = new Map<HTMLElement, { box: Content | null; at: number }>() // each cluster's content box for the lean ({ box, at })
  let framed: Content | null = null // the content of the section a flight landed on ({ x0, x1 }, board px), until the board is moved by hand
  let insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 } // what the glass hides along each side (glassInsets)
  let settleTimer = 0
  let layoutTimer = 0
  let nearest = -1
  let written = ''
  const keys = new Set<string>()
  let releasedAt = -Infinity
  let heldOver: Element | null = null
  const samples: { t: number; x: number; y: number }[] = []
  let movedAt = 0
  let moving = false
  let told = '' // what onAround was last told (aroundKey)
  let restStale = false // the layout changed under a rest already told

  function layout() {
    W = window.innerWidth
    H = window.innerHeight
    clusters = [...world.querySelectorAll<HTMLElement>('[data-cluster-key]')]
    ;({ boxes, bounds } = placeClusters(clusters, W, H))
    contents.clear()
    // The clusters with nothing under them (none overlapping them across).
    const all = [...boxes.values()]
    // (Measured from where the glass's visible bottom is: it hides a band
    // along the screen's bottom edge.)
    insets = glassInsets(W, H)
    floorInset = insets.bottom
    floors = new Set(all.filter(b => !all.some(o => o !== b && o.y >= b.y + b.h && o.x < b.x + b.w && o.x + o.w > b.x)))
    const intro = clusters.find(el => el.dataset.clusterKey === 'intro')
    const hero = (intro && boxes.get(intro)) ?? boxes.values().next().value
    if (hero) home = { x: hero.x + W / 2, y: hero.y + H / 2, z: 1 }
    written = ''
    // (Told again what is around, from the new layout, at the next frame at rest.)
    restStale = true
    onLayout?.()
  }

  // Where the middle of the screen may rest at zoom z.
  function limits(z: number): Cover {
    const halfW = W / (2 * z)
    const halfH = H / (2 * z)
    let minX = bounds.left + halfW - SLACK * W
    let maxX = bounds.right - halfW + SLACK * W
    let minY = bounds.top + halfH - SLACK * H
    let maxY = bounds.bottom - halfH + SLACK * H
    if (minX > maxX) minX = maxX = (bounds.left + bounds.right) / 2
    if (minY > maxY) minY = maxY = (bounds.top + bounds.bottom) / 2
    return { minX, maxX, minY, maxY }
  }

  // Where the middle of the screen may be while the board moves by hand at
  // zoom z: on or near a cluster (GUIDE_X, GUIDE_Y), inside the outer bounds.
  function roam(x: number, y: number, z: number): Point {
    const box = limits(z)
    const gx = (GUIDE_X * W) / z
    const gy = (GUIDE_Y * H) / z
    let best: Point | null = null
    let bestDistance = Infinity
    for (const b of boxes.values()) {
      const nx = clamp(x, b.x - gx, b.x + b.w + gx)
      // (At the end of a column: no lower than where its bottom, plus
      // CONTACT_BOTTOM_PAD, meets the glass's visible bottom; zoomed out far enough
      // to see all of it, its middle.)
      const low = floors.has(b) ? Math.max(b.y + b.h / 2, b.y + b.h - (H / 2 - floorInset - CONTACT_BOTTOM_PAD * H) / z) : b.y + b.h + gy
      const ny = clamp(y, b.y - gy, low)
      const distance = (nx - x) ** 2 + (ny - y) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = { x: nx, y: ny }
      }
      if (!distance) break
    }
    best ??= { x, y }
    return { x: clamp(best.x, box.minX, box.maxX), y: clamp(best.y, box.minY, box.maxY) }
  }

  // Where the middle of the screen may rest over cluster `b` at zoom z: the
  // range in which `b` covers the whole screen (less the rim's hidden band).
  function coverOf(b: Box, z: number): Cover {
    const halfW = W / (2 * z)
    const halfH = H / (2 * z)
    let minX = b.x + halfW - insets.left / z
    let maxX = b.x + b.w - halfW + insets.right / z
    let minY = b.y + halfH - insets.top / z
    let maxY = b.y + b.h - halfH + insets.bottom / z
    if (minX > maxX) minX = maxX = b.x + b.w / 2
    if (minY > maxY) minY = maxY = b.y + b.h / 2
    return { minX, maxX, minY, maxY }
  }
  // How much a sideways step to cluster `b`'s cover counts, from board x
  // (SNAP_ACROSS): more only out of the column the middle of the screen is in.
  function acrossWeightFor(x: number, b: Box): number {
    if (x >= b.x && x <= b.x + b.w) return 1
    for (const o of boxes.values()) if (x >= o.x && x <= o.x + o.w) return SNAP_ACROSS
    return 1
  }
  // The cluster whose cover is nearest (x, y) at zoom z, and that cover.
  function nearestCover(x: number, y: number, z: number): Cover | null {
    let best: Cover | null = null
    let bestDistance = Infinity
    for (const b of boxes.values()) {
      const c = coverOf(b, z)
      const distance = (acrossWeightFor(x, b) * (clamp(x, c.minX, c.maxX) - x)) ** 2 + (clamp(y, c.minY, c.maxY) - y) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = c
      }
    }
    return best
  }
  // The cluster whose cover is nearest (x, y) at zoom z.
  function coverCluster(x: number, y: number, z: number): HTMLElement | null {
    let best: HTMLElement | null = null
    let bestDistance = Infinity
    for (const [el, b] of boxes) {
      const c = coverOf(b, z)
      const distance = (acrossWeightFor(x, b) * (clamp(x, c.minX, c.maxX) - x)) ** 2 + (clamp(y, c.minY, c.maxY) - y) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = el
      }
    }
    return best
  }

  // Whether the camera is at rest on a section: nothing moving it (by hand
  // or in flight), nothing open, not zoomed out, and settled where it may
  // rest. (The lean is display only: it never counts.)
  // On the sections at full size, nothing over them: where what is around
  // means something (onAround).
  function amongSections(): boolean {
    if (pinch || focused || overview || far || !boxes.size || cam.z < AMONG_LEAST || cam.z > 1.02) return false
    return !root.hasAttribute('data-view')
  }
  function restingNow(): boolean {
    if (drag?.moving || free || flight || zoomTo !== null || keys.size || vel.x || vel.y) return false
    const to = inside(cam)
    return Math.abs(to.x - cam.x) < 0.5 && Math.abs(to.y - cam.y) < 0.5
  }
  // (What onAround is told, as a key: only a change is told again.)
  const aroundKey = (a: Around | null, still: boolean, out: boolean): string => {
    if (!a) return 'none'
    const sides = (Object.keys(a.beyond) as Side[]).map(side => `${side}:${a.beyond[side]!.el.id}`).join(',')
    return `${still ? 'still' : 'moving'}${out ? '+out' : ''}|${a.here.id}|${sides}`
  }

  // The section filling the screen, and the nearest section beyond each of
  // the screen's sides (BEYOND_OVERLAP), with where to arrive in it: level
  // with the screen beside it, at its foot above, at its top below.
  function around(): Around | null {
    const here = coverCluster(cam.x, cam.y, cam.z)
    const at = here && boxes.get(here)
    if (!here || !at) return null
    const halfW = W / (2 * cam.z)
    const halfH = H / (2 * cam.z)
    const view = { x0: cam.x - halfW, x1: cam.x + halfW, y0: cam.y - halfH, y1: cam.y + halfH }
    const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))
    const beyond: Partial<Record<Side, Beyond>> = {}
    // (Per side: the best so far, as [gap, overlap]: the nearest wins, and
    // of two as near, the one more of the screen is beside.)
    const best: Partial<Record<Side, [number, number]>> = {}
    const near = 1 // px: what touches counts as beyond
    for (const [el, b] of boxes) {
      if (el === here) continue
      const across = overlap(b.y, b.y + b.h, view.y0, view.y1)
      const along = overlap(b.x, b.x + b.w, view.x0, view.x1)
      const offer = (side: Side, gap: number, share: number, reach: number, arrive: number) => {
        if (gap < -near || gap > reach) return
        const [bestGap, bestShare] = best[side] ?? [Infinity, 0]
        if (gap > bestGap + near || (gap > bestGap - near && share <= bestShare)) return
        best[side] = [gap, share]
        beyond[side] = { el, at: arrive }
      }
      if (across >= BEYOND_OVERLAP * halfH * 2) {
        offer('right', b.x - (at.x + at.w), across, BEYOND_REACH * halfW * 2, cam.y)
        offer('left', at.x - (b.x + b.w), across, BEYOND_REACH * halfW * 2, cam.y)
      }
      if (along >= BEYOND_OVERLAP * halfW * 2) {
        offer('down', b.y - (at.y + at.h), along, BEYOND_REACH * halfH * 2, b.y)
        offer('up', at.y - (b.y + b.h), along, BEYOND_REACH * halfH * 2, b.y + b.h)
      }
    }
    return { here, beyond }
  }

  // The nearest place the middle of the screen may rest at zoom z: where a
  // section fills the screen (SNAP); else anywhere it may roam. (Zoomed out
  // far, no section can fill it: the board is a map to pick from then.)
  function allowed(x: number, y: number, z: number): Point {
    const c = SNAP && boxes.size && z >= FAR_IN ? nearestCover(x, y, z) : null
    if (!c) return roam(x, y, z)
    return { x: clamp(x, c.minX, c.maxX), y: clamp(y, c.minY, c.maxY) }
  }

  const inside = (pose: Pose): Pose => ({ ...pose, ...allowed(pose.x, pose.y, pose.z) })
  const roaming = (pose: Pose): Pose => ({ ...pose, ...roam(pose.x, pose.y, pose.z) })

  // A flight's path, bent towards where the camera may rest: the straight
  // line from `from` to `to`, sampled, each sample drawn to its nearest
  // allowed place (fully mid-way, not at all at the ends), then smoothed so
  // the bend never jumps where the nearest cluster changes. Offsets from the
  // straight line, by t.
  function pathBend(from: Pose, to: Pose): number[][] {
    const N = PATH_SAMPLES
    const raw: number[][] = []
    for (let i = 0; i <= N; i++) {
      const t = i / N
      const x = lerp(from.x, to.x, t)
      const y = lerp(from.y, to.y, t)
      const on = roam(x, y, lerp(from.z, to.z, t))
      const k = Math.sin(Math.PI * t)
      raw.push([(on.x - x) * k, (on.y - y) * k])
    }
    // (A Gaussian over the samples, the ends held at zero.)
    const out = raw.map((_, i) => {
      if (i === 0 || i === N) return [0, 0]
      let sx = 0
      let sy = 0
      let sw = 0
      for (let j = Math.max(0, i - 3 * PATH_SMOOTH); j <= Math.min(N, i + 3 * PATH_SMOOTH); j++) {
        const w = Math.exp(-(((j - i) / PATH_SMOOTH) ** 2) / 2)
        sx += raw[j][0] * w
        sy += raw[j][1] * w
        sw += w
      }
      const k = Math.sin((Math.PI * i) / N)
      return [(sx / sw) * k, (sy / sw) * k]
    })
    return out
  }
  function bendAt(bend: number[][], t: number): [number, number] {
    const at = Math.min(bend.length - 1, Math.max(0, t * (bend.length - 1)))
    const i = Math.floor(at)
    const f = at - i
    const a = bend[i]
    const b = bend[Math.min(bend.length - 1, i + 1)]
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
  }

  // Past where it may rest, each axis only creeps (ntch's rubber band), from
  // the nearest place it may.
  function rubbered(pose: Pose): Pose {
    const to = roam(pose.x, pose.y, pose.z)
    return {
      x: rubber(pose.x, to.x, to.x, (RUBBER_REACH * W) / pose.z),
      y: rubber(pose.y, to.y, to.y, (RUBBER_REACH * H) / pose.z),
      z: pose.z,
    }
  }

  function write() {
    // The view: the camera, leaning towards the pointer, and breathed out
    // around the grabbed point while a drag is on.
    const shown = cam.z * (1 - PRESS_ZOOM * press)
    const keep = 1 / cam.z - 1 / shown
    const viewX = cam.x + look.x / cam.z + (pressAt.x - W / 2) * keep
    const viewY = cam.y + look.y / cam.z + (pressAt.y - H / 2) * keep
    const tx = Number((W / 2 - viewX * shown).toFixed(2))
    const ty = Number((H / 2 - viewY * shown).toFixed(2))
    const transform = `translate3d(${tx}px,${ty}px,0) scale(${shown.toFixed(4)})`
    if (transform === written) return
    written = transform
    movedAt = performance.now()
    if (!moving) {
      moving = true
      root.setAttribute('data-moving', '')
    }
    const nowFar = far ? cam.z < FAR_OUT : cam.z < FAR_IN
    if (nowFar !== far) {
      far = nowFar
      // Zoomed out works like the overview: sections are zoom targets.
      root.toggleAttribute('data-far', far)
      onZoom?.(far)
    }
    world.style.transform = transform
    world.lensScale = shown
    // (Where the world's origin is on screen: the lens reads it from here
    // rather than measuring the world every frame.)
    world.lensOrigin = { x: tx, y: ty, scale: shown }
    // The cluster nearest the middle of the screen.
    let best = -1
    let bestDistance = Infinity
    clusters.forEach((el, index) => {
      const box = boxes.get(el)
      if (!box) return
      const dx = Math.max(box.x - cam.x, 0, cam.x - box.x - box.w)
      const dy = Math.max(box.y - cam.y, 0, cam.y - box.y - box.h)
      const distance = Math.hypot(dx, dy)
      if (distance < bestDistance) {
        bestDistance = distance
        best = index
      }
    })
    if (best !== nearest) {
      nearest = best
      onNearest?.(best, clusters[best])
    }
  }

  function tick() {
    const dt = Math.min(gsap.ticker.deltaRatio() / 60, 0.05)
    if (keys.size && !flight) {
      const dx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)
      const dy = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0)
      const wanted = { ...cam, x: cam.x + (dx * PAN_SPEED * dt) / cam.z, y: cam.y + (dy * PAN_SPEED * dt) / cam.z }
      Object.assign(cam, roaming(wanted))
    }
    // The wheel's notches, gliding.
    if ((glide.x || glide.y) && !flight) {
      const loose = (free ??= { ...cam })
      const share = 1 - Math.exp(-dt / WHEEL_EASE)
      for (const axis of ['x', 'y'] as const) {
        const by = Math.abs(glide[axis]) < WHEEL_REST ? glide[axis] : glide[axis] * share
        glide[axis] -= by
        loose[axis] += by / cam.z
      }
      Object.assign(cam, rubbered(loose))
    }
    // A flight's zoom, cut short by hand: it still arrives, about the point
    // held (or the middle of the screen), so nothing slides from under it.
    if (zoomTo !== null && !flight && !pinch) {
      const z = Math.abs(zoomTo - cam.z) < 0.001 ? zoomTo : cam.z + (zoomTo - cam.z) * (1 - Math.exp(-dt / ZOOM_ARRIVE))
      const held = drag?.moving ? drag : null
      const by = 1 / cam.z - 1 / z
      const pose = free ?? cam
      pose.x += ((held?.lastX ?? W / 2) - W / 2) * by
      pose.y += ((held?.lastY ?? H / 2) - H / 2) * by
      pose.z = z
      if (free) Object.assign(cam, rubbered(free))
      if (z === zoomTo) zoomTo = null
    }
    // The lean eases towards where the pointer is; none while dragging (the
    // drag stays 1:1), with the pointer away, or under a project page.
    if (pointer) {
      const follow = 1 - Math.exp(-dt / EYE_EASE)
      eye = eye ? { x: eye.x + (pointer.x - eye.x) * follow, y: eye.y + (pointer.y - eye.y) * follow } : { ...pointer }
      // Close enough is there: lets the board come to rest instead of
      // creeping for seconds after the pointer stops.
      if (Math.abs(pointer.x - eye.x) + Math.abs(pointer.y - eye.y) < LOOK_REST) eye = { ...pointer }
    } else eye = null
    let lookX = 0
    let lookY = 0
    if (eye && !drag?.moving && !focused && !root.hasAttribute('data-view')) {
      const share = overview ? LOOK_OVERVIEW : 1
      lookX = clamp((eye.x - W / 2) / (W / 2), -1, 1) * LOOK_X * W * share
      lookY = clamp((eye.y - H / 2) / (H / 2), -1, 1) * LOOK_Y * H * share
    }
    // A section just flown to: the lean keeps its content inside the glass.
    if (FLIGHT_LEAN_GUARD && framed) {
      const pad = FRAME_PAD * W
      const left = (framed.x0 - cam.x) * cam.z + W / 2 - insets.left - pad
      const right = W - insets.right - pad - ((framed.x1 - cam.x) * cam.z + W / 2)
      lookX = clamp(lookX, -Math.max(0, right), Math.max(0, left))
    }
    // Nor does it push the section's words under the rim, top or bottom
    // (home's field-guide lines sit near the top of the glass): an edge of
    // its content that shows stays inside what the glass shows.
    if (LEAN_KEEPS_CONTENT && !overview && !far && boxes.size) {
      const content = contentHere()
      if (content) {
        const pad = FRAME_PAD * H
        const up = (content.y0 - cam.y) * cam.z + H / 2 - insets.top - pad
        const down = (content.y1 - cam.y) * cam.z + H / 2 - (H - insets.bottom - pad)
        lookY = clamp(lookY, Math.min(0, down), Math.max(0, up))
      }
    }
    // At rest near a section, the lean never shows the open board around it.
    const c = SNAP && !overview && !far && boxes.size ? nearestCover(cam.x, cam.y, cam.z) : null
    if (c) {
      lookX = clamp(lookX, Math.min(0, (c.minX - cam.x) * cam.z), Math.max(0, (c.maxX - cam.x) * cam.z))
      lookY = clamp(lookY, Math.min(0, (c.minY - cam.y) * cam.z), Math.max(0, (c.maxY - cam.y) * cam.z))
    }
    const ease = 1 - Math.exp(-dt / LOOK_EASE)
    look.x = Math.abs(lookX - look.x) < LOOK_REST ? lookX : look.x + (lookX - look.x) * ease
    look.y = Math.abs(lookY - look.y) < LOOK_REST ? lookY : look.y + (lookY - look.y) * ease

    // Breathe out while dragging or coasting; back in, smoothly, after.
    if (drag?.moving || pinch || vel.x || vel.y) {
      pressBack = null
      press += (1 - press) * (1 - Math.exp(-dt / PRESS_IN))
    } else if (press > 0) {
      pressBack ??= { from: press, t: 0 }
      pressBack.t += dt
      const k = Math.min(1, pressBack.t / PRESS_OUT)
      press = pressBack.from * (1 - k * k * (3 - 2 * k))
      if (k >= 1) {
        press = 0
        pressBack = null
      }
    }

    if (!drag?.moving && !pinch && !free && !flight && !keys.size) {
      // A fling coasts and slows.
      if (vel.x || vel.y) {
        cam.x += vel.x * dt
        cam.y += vel.y * dt
        const keep = Math.exp(-dt / FRICTION)
        vel.x *= keep
        vel.y *= keep
        if (Math.hypot(vel.x, vel.y) * cam.z < 12) {
          vel.x = vel.y = 0
          settle()
        }
      }
      // Past the edge it springs back: while a fling coasts, to where it may
      // roam; once it has stopped, onto a section (SNAP).
      const target = vel.x || vel.y ? roaming(cam) : inside(cam)
      const pull = 1 - Math.exp(-dt / 0.12)
      for (const axis of ['x', 'y'] as const) {
        if (Math.abs(target[axis] - cam[axis]) < 0.5) cam[axis] = target[axis]
        else {
          cam[axis] += (target[axis] - cam[axis]) * pull
          vel[axis] = 0
        }
      }
    }
    write()
    // Moving or come to rest: say what is around (onAround), on a change.
    if (onAround) {
      const among = amongSections()
      const still = among && restingNow()
      const out = press > 0
      // (At rest and already told, breathed out or not: nothing to look up.)
      if (!(still && told.startsWith(out ? 'still+out|' : 'still|') && !restStale)) {
        const now = among ? around() : null
        const key = aroundKey(now, still, out)
        if (key !== told || (still && restStale)) {
          told = key
          if (still) restStale = false
          onAround(now, still, out)
        }
      }
    }
    if (moving && performance.now() - movedAt > MOVING_MS) {
      moving = false
      root.removeAttribute('data-moving')
    }
  }

  function stop() {
    framed = null
    if (flight && flightTo && Math.abs(flightTo.z - cam.z) > 0.001) zoomTo = flightTo.z
    flight?.kill()
    flight = null
    flightTo = null
    glide.x = glide.y = 0
    root.removeAttribute('data-flying')
    vel.x = vel.y = 0
    window.clearTimeout(settleTimer)
  }

  /** Flies to `pose` (x, y, z), hopping out on long trips. `busy` shows the hourglass meanwhile. */
  function flyTo(pose: { x: number; y: number; z?: number }, { duration = FLIGHT, ease = flightEase, instant = false, busy = false, maxZoom = MAX_ZOOM, hop = true }: FlyOptions = {}) {
    stop()
    free = null
    zoomTo = null
    const to = inside({ ...pose, z: clamp(pose.z ?? cam.z, MIN_ZOOM / 2, maxZoom) })
    if (instant) {
      Object.assign(cam, to)
      write()
      return
    }
    const from = { ...cam }
    const far = hop && Math.hypot(to.x - from.x, to.y - from.y) * Math.min(from.z, to.z) > W
    // (Not for zooming in on something being opened, nor out of it.)
    const bend = GUIDED_PATH && hop && !instant ? pathBend(from, to) : null
    const progress = { t: 0 }
    if (busy) root.setAttribute('data-flying', '')
    flightTo = { ...to }
    flight = gsap.to(progress, {
      t: 1,
      duration,
      ease,
      onUpdate() {
        const t = progress.t
        const level = lerp(from.z, to.z, t)
        cam.z = far ? level - (level - Math.min(level, HOP_ZOOM)) * Math.sin(Math.PI * t) : level
        const x = lerp(from.x, to.x, t)
        const y = lerp(from.y, to.y, t)
        const [ox, oy] = bend ? bendAt(bend, t) : [0, 0]
        cam.x = x + ox
        cam.y = y + oy
      },
      onComplete() {
        flight = null
        flightTo = null
        root.removeAttribute('data-flying')
      },
    })
  }

  // The pose that frames `el` (a cluster, or something inside one): the
  // cluster's column, and as close to `el` (or to board height `at`, where
  // a click landed) as the cluster's height allows.
  function poseFor(el: Element, at?: number): Pose | null {
    const cluster = el.closest<HTMLElement>('[data-cluster-key]')
    const box = cluster && boxes.get(cluster)
    if (!box) return null
    const half = H / 2
    let y = box.y + half
    if (at !== undefined) y = at
    else if (el !== cluster) {
      // (On screen it is drawn with the lean; take that back out.)
      const rect = el.getBoundingClientRect()
      y = cam.y + (look.y + rect.top + rect.height / 2 - H / 2) / cam.z
    }
    // Zoomed out just enough that its content fits inside what the glass
    // shows (FRAME_PAD to spare), never in.
    const x = box.x + box.w / 2
    const content = contentOf(cluster)
    const reach = content ? Math.max(x - content.x0, content.x1 - x) : 0
    const room = W / 2 - Math.max(insets.left, insets.right) - FRAME_PAD * W
    const z = reach > room ? clamp(room / reach, MIN_ZOOM, 1) : 1
    const shown = H / (2 * z)
    y = box.h > H / z ? clamp(y, box.y + shown, box.y + box.h - shown) : box.y + box.h / 2
    return { x, y, z }
  }

  // The horizontal extent of a cluster's content (its lens blocks), board px.
  function contentOf(cluster: Element): Content | null {
    let x0 = Infinity
    let x1 = -Infinity
    let y0 = Infinity
    let y1 = -Infinity
    for (const el of cluster.querySelectorAll<HTMLElement>('[data-lens]')) {
      if (!el.offsetWidth) continue
      let x = 0
      let y = 0
      let node: HTMLElement | null = el
      while (node && node !== world) {
        x += node.offsetLeft
        y += node.offsetTop
        node = node.offsetParent as HTMLElement | null
      }
      if (node !== world) continue
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x + el.offsetWidth)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y + el.offsetHeight)
    }
    return x1 > x0 ? { x0, x1, y0, y1 } : null
  }
  // The content of the cluster under the middle of the screen, for the
  // lean (measured at most every CONTENT_MS: sections mount and grow).
  function contentHere(): Content | null {
    let best: HTMLElement | null = null
    let bestDistance = Infinity
    for (const [el, b] of boxes) {
      const distance = (clamp(cam.x, b.x, b.x + b.w) - cam.x) ** 2 + (clamp(cam.y, b.y, b.y + b.h) - cam.y) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = el
      }
    }
    if (!best) return null
    const now = performance.now()
    const cached = contents.get(best)
    if (cached && now - cached.at < CONTENT_MS) return cached.box
    const box = contentOf(best)
    contents.set(best, { box, at: now })
    return box
  }

  function flyToElement(el: Element, options?: FlyOptions) {
    const pose = poseFor(el, options?.at)
    if (!pose) return
    setOverview(false, { fly: false })
    flyTo(pose, options)
    const cluster = el.closest('[data-cluster-key]')
    framed = cluster && contentOf(cluster)
    // (Where it lands, so that section's entrances can play on the way:
    // useReveals.)
    window.dispatchEvent(new CustomEvent('board:flight', { detail: { target: el.closest('[data-cluster-key]'), duration: options?.duration ?? FLIGHT } }))
  }

  /**
   * Flies so `box` ({ x, y, w, h } in board px) fills the screen and holds the
   * board still (no drag, wheel or lean) until release(). For opening a
   * project in place.
   */
  function focusBox(box: Box, { duration = 1 }: { duration?: number } = {}) {
    focused ??= { ...cam }
    setOverview(false, { fly: false })
    const inset = glassInsets(W, H)
    const z = clamp(Math.min(((W - inset.left - inset.right) * 0.98) / box.w, ((H - inset.top - inset.bottom) * 0.98) / box.h), MIN_ZOOM, MAX_ZOOM)
    flyTo({ x: box.x + box.w / 2, y: box.y + box.h / 2, z }, { duration, ease: 'power3.inOut' })
  }

  /**
   * Opening something (a project, a certificate, a document): the whole
   * picture zooms in on `el` until it nearly fills the glass, past the
   * board's usual zoom, and the board holds still until release().
   */
  function focusOn(el: Element, { duration = 0.75 }: { duration?: number } = {}) {
    // (A link can name the words to zoom in on, `data-zoom-on`: the document
    // links' names, not their whole row with its page count. pageZoom.ts
    // does the same.)
    const spot = (el.querySelector?.('[data-zoom-on]') ?? el) as HTMLElement
    let x = 0
    let y = 0
    let node: HTMLElement | null = spot
    while (node && node !== world) {
      x += node.offsetLeft
      y += node.offsetTop
      node = node.offsetParent as HTMLElement | null
    }
    if (node !== world) return
    // (Opened mid-flight, or while the last thing opened still flies back:
    // closing it returns to where that flight was going, not to mid-air.)
    focused ??= { ...(flightTo ?? cam) }
    setOverview(false, { fly: false })
    const box = { x, y, w: spot.offsetWidth, h: spot.offsetHeight }
    // (Within what the glass shows: its magnified middle hides a band along each side.)
    const inset = glassInsets(W, H)
    const z = clamp(Math.min(((W - inset.left - inset.right) * 0.92) / box.w, ((H - inset.top - inset.bottom) * 0.92) / box.h), MIN_ZOOM, FOCUS_ZOOM)
    flyTo({ x: box.x + box.w / 2, y: box.y + box.h / 2, z }, { duration, maxZoom: FOCUS_ZOOM, hop: false })
  }

  /** Lets the board go again and flies back to where it was before focus(). */
  function release({ duration = 0.9 }: { duration?: number } = {}) {
    const back = focused
    focused = null
    releasedAt = performance.now()
    // (Wherever the pointer went over the view, the board settles back
    // unleaned, until the pointer moves over it again.)
    pointer = null
    if (back) flyTo(back, { duration, ease: 'power3.out', maxZoom: FOCUS_ZOOM, hop: false })
  }

  /**
   * Hands focus back to `el`, what opened a view that has closed, without the
   * board following it there: it is flying back to where it was. (Not left
   * to the time since release(): a slow machine hands focus back later.)
   */
  let handing = false
  function handBack(el: Element | null) {
    handing = true
    try {
      ;(el as HTMLElement | null)?.focus?.({ preventScroll: true })
    } finally {
      handing = false
    }
  }

  // A gesture has ended. The board stays where it was left (no magnet); only
  // past the outer edge does it spring back, in tick().
  function settle() {
    free = null
    glide.x = glide.y = 0
  }

  function settleSoon(delay: number) {
    window.clearTimeout(settleTimer)
    settleTimer = window.setTimeout(settle, delay)
  }

  function setOverview(open: boolean, { fly = true }: { fly?: boolean } = {}) {
    if (Boolean(overview) === open) return
    if (open) {
      overview = { ...cam }
      const z = clamp(Math.min(W / ((bounds.right - bounds.left) * 1.08), H / ((bounds.bottom - bounds.top) * 1.08)), 0.08, OVERVIEW_MAX)
      if (fly) flyTo({ x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2, z }, { busy: true })
    } else {
      const back = overview
      overview = null
      if (fly && back) flyTo(back, { busy: true })
    }
    root.toggleAttribute('data-overview', open)
    onOverview?.(open)
  }

  function zoomAt(clientX: number, clientY: number, factor: number) {
    zoomTo = null
    const z = clamp(cam.z * factor, overview ? Math.min(MIN_ZOOM, cam.z) : MIN_ZOOM, MAX_ZOOM)
    const wx = cam.x + (clientX - W / 2) / cam.z
    const wy = cam.y + (clientY - H / 2) / cam.z
    cam.x = wx - (clientX - W / 2) / z
    cam.y = wy - (clientY - H / 2) / z
    cam.z = z
    if (overview && z > OVERVIEW_MAX + 0.05) {
      overview = null
      root.removeAttribute('data-overview')
      onOverview?.(false)
    }
  }

  const blocked = (target: EventTarget | null) => (target as Element | null)?.closest?.('[role="dialog"], .hud')

  // ---- pointer drag ----
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || blocked(event.target) || focused) return
    if (event.pointerType === 'touch') {
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      // A second finger: the drag becomes a pinch.
      if (fingers.size === 2) {
        startPinch()
        return
      }
      if (fingers.size > 2) return
    }
    drag = { id: event.pointerId, touch: event.pointerType === 'touch', x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moving: false }
  }

  // ---- two fingers: pinch to zoom (and pan with their middle) ----
  const pair = () => {
    const [a, b] = [...fingers.values()] as [Point, Point]
    return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  }
  function startPinch() {
    stop()
    zoomTo = null
    if (drag?.moving) {
      // (The drag so far stays where it got to.)
      free = null
      samples.length = 0
    }
    drag = null
    vel.x = vel.y = 0
    cam.x += look.x / cam.z
    cam.y += look.y / cam.z
    look.x = look.y = 0
    const { d, mid } = pair()
    pinch = { d, mid, cam: { ...cam } }
    root.setAttribute('data-dragging', '')
  }
  function movePinch() {
    if (!pinch) return
    const { d, mid } = pair()
    pinch.last = mid
    const from = pinch.cam
    // (A pinch that begins zoomed in stops at full size: the map is the
    // next pinch, never an overshoot.)
    const least = from.z > 1.001 ? 1 : overview ? Math.min(MIN_ZOOM, from.z) : MIN_ZOOM
    const z = clamp(from.z * (d / pinch.d), least, PINCH_MAX_ZOOM)
    // The board point that was under the fingers' middle stays under it.
    const wx = from.x + (pinch.mid.x - W / 2) / from.z
    const wy = from.y + (pinch.mid.y - H / 2) / from.z
    Object.assign(cam, rubbered({ x: wx - (mid.x - W / 2) / z, y: wy - (mid.y - H / 2) / z, z }))
    if (overview && z > OVERVIEW_MAX + 0.05) {
      overview = null
      root.removeAttribute('data-overview')
      onOverview?.(false)
    }
  }
  function endPinch() {
    if (!pinch) return
    const at = pinch.last ?? pinch.mid
    pinch = null
    root.removeAttribute('data-dragging')
    // (The click a lifting finger may send is not a click.)
    window.addEventListener('click', swallow, { capture: true, once: true })
    window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 60)
    if (overview) return
    if (cam.z < PINCH_MAP) {
      setOverview(true)
      // (Back from the map: where the pinch began, at full size.)
      overview = { ...cam, z: 1 }
      return
    }
    // Zoomed in: it stays as it is, settling onto the section (tick).
    if (cam.z > PINCH_WHOLE) return
    // Near full size, or between it and the map: to full size about the
    // fingers' middle, onto a section (never an in-between zoom, with the
    // open board showing beside the section).
    const wx = cam.x + (at.x - W / 2) / cam.z
    const wy = cam.y + (at.y - H / 2) / cam.z
    flyTo({ x: wx - (at.x - W / 2), y: wy - (at.y - H / 2), z: 1 }, { duration: 0.45, ease: 'power3.out', hop: false })
  }
  const move = (event: PointerEvent) => {
    // (Pointer jitter under LOOK_JITTER px doesn't move the lean. Over something to
    // click the lean holds where the pointer arrived on it, so the target
    // can't slide from under the pointer. A hand arrives from just beside it,
    // so the lean has all but caught up already.)
    const target = drag ? null : (event.target as Element).closest?.('a, button, [data-beam-host], [tabindex]:not([tabindex="-1"]), .chess__sq') ?? null
    const holding = target && target === heldOver
    heldOver = target
    if (!holding && event.pointerType !== 'touch' && (!pointer || Math.abs(event.clientX - pointer.x) + Math.abs(event.clientY - pointer.y) >= LOOK_JITTER)) pointer = { x: event.clientX, y: event.clientY }
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinch) {
      if (fingers.size === 2) movePinch()
      return
    }
    if (!drag || event.pointerId !== drag.id) return
    if (!drag.moving) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < (drag.touch ? TOUCH_DRAG_START : DRAG_START)) return
      drag.moving = true
      stop()
      // Keep where the board is drawn: fold the lean into the camera, so the
      // board doesn't drift under the hand as the lean lets go.
      cam.x += look.x / cam.z
      cam.y += look.y / cam.z
      look.x = look.y = 0
      // The view breathes out around the point that was grabbed (kept from
      // the last drag while it is still breathing back in, so nothing jumps).
      if (press < 0.01) pressAt = { x: drag.x, y: drag.y }
      free = { ...cam }
      samples.length = 0
      // (Only when there is one: clearing an empty selection still costs a
      // full selection update. Read before the root changes, which would
      // make it settle the page's styles there and then.)
      const selection = window.getSelection()
      if (selection && !selection.isCollapsed) selection.removeAllRanges()
      root.setAttribute('data-dragging', '')
    }
    const loose = free!
    loose.x -= (event.clientX - drag.lastX) / cam.z
    loose.y -= (event.clientY - drag.lastY) / cam.z
    drag.lastX = event.clientX
    drag.lastY = event.clientY
    Object.assign(cam, rubbered(loose))
    const now = performance.now()
    samples.push({ t: now, x: cam.x, y: cam.y })
    while (samples.length && now - samples[0].t > 90) samples.shift()
  }
  // A drag never starts a selection (text stays selectable otherwise).
  const noSelect = (event: Event) => { if (drag?.moving || pinch) event.preventDefault() }
  // The pointer left the window: the lean settles back.
  const away = (event: PointerEvent) => { if (!event.relatedTarget) pointer = null }
  const swallow = (event: Event) => {
    event.preventDefault()
    event.stopPropagation()
  }
  const up = (event: PointerEvent) => {
    fingers.delete(event.pointerId)
    if (pinch) {
      // (Down to one finger: the pinch ends, and that finger moves nothing
      // until it lifts too.)
      if (fingers.size < 2) endPinch()
      return
    }
    if (!drag || event.pointerId !== drag.id) return
    const moved = drag.moving
    drag = null
    if (!moved) return
    root.removeAttribute('data-dragging')
    free = null
    // The click that ends a drag is not a click.
    window.addEventListener('click', swallow, { capture: true, once: true })
    window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 60)
    const first = samples[0]
    const last = samples[samples.length - 1]
    const span = first && last ? (last.t - first.t) / 1000 : 0
    if (span > 0.016 && performance.now() - last.t < 60) {
      vel.x = (last.x - first.x) / span
      vel.y = (last.y - first.y) / span
    }
    if (!vel.x && !vel.y) settleSoon(120)
  }

  // ---- wheel: pan, or zoom with Ctrl (trackpad pinch arrives as Ctrl+wheel) ----
  // (Whole notches of a mouse wheel: scrolled by lines, or by whole multiples
  // of a notch. Every browser says so in wheelDelta.)
  const notched = (event: WheelEvent) => {
    if (event.deltaMode !== 0) return true
    const turned = (event as WheelEvent & { wheelDelta?: number }).wheelDelta ?? 0
    return turned !== 0 && turned % WHEEL_NOTCH === 0 && Math.max(Math.abs(event.deltaX), Math.abs(event.deltaY)) >= WHEEL_NOTCH_LEAST
  }
  const wheel = (event: WheelEvent) => {
    if (blocked(event.target)) return
    event.preventDefault()
    if (focused) return
    const left = { ...glide }
    stop()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? H : 1
    if (event.ctrlKey) {
      free = null
      zoomAt(event.clientX, event.clientY, Math.exp(-event.deltaY * unit * 0.0025))
    } else if (notched(event)) {
      // (Notches add up; turned the other way, what was left is dropped.)
      const by = { x: event.deltaX * unit, y: event.deltaY * unit }
      for (const axis of ['x', 'y'] as const) glide[axis] = by[axis] + (left[axis] * by[axis] < 0 ? 0 : left[axis])
    } else {
      const loose = (free ??= { ...cam })
      loose.x += (event.deltaX * unit) / cam.z
      loose.y += (event.deltaY * unit) / cam.z
      Object.assign(cam, rubbered(loose))
    }
    settleSoon(180)
  }

  // ---- keys ----
  const typing = (target: EventTarget | null) => target instanceof HTMLElement && (/^(input|textarea|select)$/i.test(target.tagName) || target.isContentEditable)
  const keydown = (event: KeyboardEvent) => {
    // (A key something on the board has used already: a toolkit board's ← →.)
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || typing(event.target) || focused || root.hasAttribute('data-view')) return
    if (event.key.startsWith('Arrow')) {
      event.preventDefault()
      stop()
      keys.add(event.key)
    } else if (event.key === '+' || event.key === '=') zoomAt(W / 2, H / 2, 1.25)
    else if (event.key === '-' || event.key === '_') zoomAt(W / 2, H / 2, 0.8)
    else if (event.key === '0' || event.key === 'Home') {
      setOverview(false, { fly: false })
      flyTo(home, { busy: true })
    } else if (event.key === 'm' || event.key === 'M') setOverview(!overview)
    else if (event.key === 'Escape') setOverview(false)
    else if (/^[1-9]$/.test(event.key) && clusters[Number(event.key) - 1]) flyToElement(clusters[Number(event.key) - 1], { busy: true })
  }
  const keyup = (event: KeyboardEvent) => {
    if (!keys.delete(event.key) || keys.size) return
    settleSoon(150)
  }

  // ---- links and focus fly the camera ----
  const link = (event: MouseEvent) => {
    if (event.defaultPrevented) return
    const anchor = (event.target as Element | null)?.closest?.('a[href^="#"]')
    if (!anchor) return
    const id = decodeURIComponent((anchor.getAttribute('href') ?? '').slice(1))
    // #overview: the whole board at once.
    if (id === 'overview') {
      event.preventDefault()
      setOverview(true)
      return
    }
    const target = id && document.getElementById(id)
    if (!target || !world.contains(target)) return
    event.preventDefault()
    window.history.replaceState(null, '', `#${id}`)
    if (id === 'top') {
      setOverview(false, { fly: false })
      flyTo(home, { busy: true })
    } else flyToElement(target, { busy: true })
  }
  // In the overview, or zoomed out, a click on a cluster flies into it,
  // to where it was clicked (as near as the section allows), not its top.
  const pick = (event: MouseEvent) => {
    if (!overview && !far) return
    const cluster = (event.target as Element | null)?.closest?.('[data-cluster-key]')
    if (!cluster) return
    swallow(event)
    // (The board height under the click: on screen it is drawn with the
    // lean, so take that back out, as poseFor does.)
    const at = cam.y + (look.y + event.clientY - H / 2) / cam.z
    flyToElement(cluster, { busy: true, at })
  }
  const focus = (event: FocusEvent) => {
    const target = event.target as Element
    // (Focus handed back to what opened a view, as it closes: the board is
    // already flying back to where it was.)
    if (handing || !target.matches?.(':focus-visible') || focused || performance.now() - releasedAt < 1500) return
    const rect = target.getBoundingClientRect()
    if (rect.top > H * 0.08 && rect.bottom < H * 0.92 && rect.left > W * 0.05 && rect.right < W * 0.95) return
    flyToElement(target, { duration: 0.6 })
  }

  // ---- size ----
  const relayout = () => {
    window.clearTimeout(layoutTimer)
    layoutTimer = window.setTimeout(() => {
      const cluster = clusters[nearest]
      const before = cluster && boxes.get(cluster)
      const offset = before && { x: cam.x - before.x, y: cam.y - before.y }
      layout()
      const after = cluster && boxes.get(cluster)
      if (before && after && offset) Object.assign(cam, inside({ ...cam, x: after.x + offset.x * (W / before.w), y: after.y + offset.y }))
    }, 120)
  }
  const sizes = new ResizeObserver(relayout)

  layout()
  // Every visit starts at home, whatever the address says.
  flyTo(home, { instant: true })
  document.fonts?.ready.then(relayout)
  for (const el of clusters) sizes.observe(el)
  // Sections that arrive later (App mounts them one by one) join the layout.
  const arrivals = new MutationObserver(() => {
    const now = [...world.querySelectorAll<HTMLElement>('[data-cluster-key]')]
    if (now.length === clusters.length && now.every((el, i) => el === clusters[i])) return
    for (const el of now) sizes.observe(el)
    // (Still at home, untouched: home again in the new layout. Moved: kept.)
    const atHome = Math.abs(cam.x - home.x) + Math.abs(cam.y - home.y) < 1 && Math.abs(cam.z - home.z) < 0.01
    layout()
    if (atHome) flyTo(home, { instant: true })
  })
  arrivals.observe(world, { childList: true, subtree: true })
  root.setAttribute('data-board', '')
  // First in each frame, so the lens (warp.ts) bends blocks and traces the
  // section fields from where the camera is now, not a frame behind.
  gsap.ticker.add(tick, false, true)
  window.addEventListener('pointerdown', down)
  window.addEventListener('pointermove', move, { passive: true })
  document.addEventListener('selectstart', noSelect)
  document.addEventListener('pointerout', away)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
  window.addEventListener('wheel', wheel, { passive: false })
  window.addEventListener('keydown', keydown)
  window.addEventListener('keyup', keyup)
  window.addEventListener('resize', relayout)
  document.addEventListener('click', link)
  world.addEventListener('click', pick, true)
  world.addEventListener('focusin', focus)

  return {
    flyTo,
    flyToElement,
    focus: focusBox,
    focusOn,
    release,
    handBack,
    goHome: () => {
      setOverview(false, { fly: false })
      flyTo(home)
    },
    get pose() { return { ...cam } },
    destroy() {
      stop()
      gsap.ticker.remove(tick)
      window.clearTimeout(layoutTimer)
      sizes.disconnect()
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      document.removeEventListener('selectstart', noSelect)
      document.removeEventListener('pointerout', away)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('resize', relayout)
      arrivals.disconnect()
      window.removeEventListener('click', swallow, { capture: true })
      document.removeEventListener('click', link)
      world.removeEventListener('click', pick, true)
      world.removeEventListener('focusin', focus)
      fingers.clear()
      pinch = null
      for (const name of ['data-board', 'data-dragging', 'data-overview', 'data-far', 'data-flying', 'data-moving']) root.removeAttribute(name)
      world.style.transform = ''
      world.lensScale = 1
      delete world.lensOrigin
      for (const el of clusters) {
        el.style.left = ''
        el.style.top = ''
      }
    },
  }
}
