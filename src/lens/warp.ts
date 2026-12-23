import { gsap } from '../motion/gsap'
import { createPictures, type Origin, type Pictures } from './pictures'
import { createSurface, MARKS, SURFACE_FRINGE_TAPS, LITE_SURFACE_FRINGE_TAPS, type Field, type Surface } from './surface'
import { createGL, mark, rgbOf, type Band, type GLContext } from './gl'
import { frameWindows, isLite, isSoftware, pictureScale, readSessionNumber, surfaceScale, touchOnly, writeSessionNumber } from './quality'
import { splitUnits, unitsOf, takeFreshSplits, takeReworded } from './units'
import { bowsIn, drawBow, flattenBow, type Bow } from './bow'
import type { PrepareDetail } from '../preload'
// The glass itself, ntch's (glass.js).
import { CURVATURE, barrelFor, lensGeometry, warpPoint, bend, rimThickness, glassInsets, glassUniforms, EDGE_FRINGE, edgeBand, edgeFringe, outlineFringe, EDGE_FRINGE_ALPHA, EDGE_FRINGE_MIN_PX, EDGE_FRINGE_SMEAR, EDGE_FRINGE_LITE, EDGE_FRINGE_DEPTH, MOBILE_EDGE_FRINGE, MOBILE_EDGE_FRINGE_SCALE, MOBILE_EDGE_FRINGE_DEPTH, FRINGE_COLOURS } from './glass'

export { CURVATURE, barrelFor, lensGeometry, warpPoint, bend, rimThickness, glassInsets, glassUniforms }

/** A box on screen (viewport px). */
export type Rect = { left: number; top: number; width: number; height: number }
type Point = { x: number; y: number }
/** A box in its frame, by layout. */
type Place = Point & { w: number; h: number }
/** The glass, in the terms the warp is written in (glass.js lensGeometry). */
export interface Glass extends Rect { cx: number; cy: number; hw: number; hh: number; ax: number; ay: number; diag2: number; k: number; fit: number }
/** A frame the lens places blocks in; a zoomed one says how much (the board's world). */
export type Frame = HTMLElement & { lensScale?: number; lensOrigin?: Origin }
/** The barrel's local mapping for a box (mapping()). */
type Mapping = ReturnType<typeof mapping>
/** The linear part of a mapping and its centre: what the fringe reads. */
type Affine = { cx: number; cy: number; xx: number; xy: number; yx: number; yy: number }
/** What the colour fringe needs to know of a block. */
type Fringeable = { sharp: boolean; fringing: boolean; shapes: boolean; shape: boolean; tone: string }
/** A block or piece whose fringe is written as --lens-fringe. */
type Fringed = { el: HTMLElement | SVGElement; fringe: string }
/** A text block's piece (units.ts), with its flat place in the frame. */
interface Unit extends Place, Fringed { el: HTMLElement; swipe: Element | null; key: string; at: Six; written: boolean }
/** A CSS matrix's six numbers. */
type Six = readonly [number, number, number, number, number, number]
/** A box bent as one, which its pieces bend from (liftOf). */
type Lift = { a: number; b: number; c: number; d: number; tx: number; ty: number; cx: number; cy: number }
/** A [data-lens] block. */
interface Item extends Place, Fringeable, Fringed {
  el: HTMLElement
  frame: Frame
  swipes: boolean
  amount: number
  key: string
  words: boolean
  units: Unit[] | null
  filter: string
  rim: boolean
  written: boolean
  pieces: boolean
  lift?: Lift | null
  /** Its hairline or its box is traced from where the page shows it (a view's: drawRules, drawBoxes), so it never takes a bend of its own. */
  traced: boolean
  /** Line art in it (bow.ts). */
  bows: Bow[]
}
/** A section's colour field (the surface draws it). */
interface Area extends Place { el: HTMLElement; frame: Frame; rgb: number[]; mark: number }
/** One edge of a curved hairline, and its fringe's copies. */
interface Edge { y: number; side: string; width: number; path: SVGPathElement; red: SVGPathElement; blue: SVGPathElement; fringe: string; d?: string; fw?: number; w?: number; o?: string }
interface Rule { el: HTMLElement; frame: Frame; x: number; y: number; w: number; amount: number; live: boolean; clip: HTMLElement | null; gate: Element | null; edges: Edge[] }
/** A view's curved box ([data-surface]). */
interface SurfaceBox { el: HTMLElement; frame: Frame; amount: number; path: SVGPathElement; d?: string }
/** A fringe-only element (data-lens-fringe). */
interface Extra extends Place, Fringeable { el: HTMLElement | SVGElement; frame: Frame; filter: string }
type Line = { x1: number; y1: number; x2: number; y2: number; opacity: number; width: number }
/** Line art fringed line by line (svg[data-lens-lines]). */
interface LineSet { svg: SVGSVGElement; group: SVGGElement; frame: Frame; x: number; y: number; s: number; vb: DOMRect; lines: Line[]; red: SVGPathElement; blue: SVGPathElement; d: string }
type Origins = Map<Element, Origin>

/** The lens's warp (createWarp). */
export interface Warp {
  invalidate(): void
  setEnabled(next: boolean): void
  /** The curved rules and pictures, on or off. */
  setCurves(next: boolean): void
  readonly moving: boolean
  destroy(): void
}
type Colours = Record<string, { red: string; blue: string }>
export const VIGNETTE = 0.6
// The colour fringe (glass.js: edgeFringe) on everything the glass shows,
// live: only blocks reaching into the thin band along the glass's edge get
// it, recomputed on every frame the board moves and written only when it
// changes (to a quarter of a device pixel, a 32nd of strength). Text takes
// it as a two-colour text-shadow (the --lens-fringe property, composed with
// any shadow of its own: index.css); icons, chips and pictures as a pair of
// drop-shadows beside the rim's blur. Display type bent piece by piece takes
// it per piece, so a big word fades across the band. Never where
// data-lens-sharp is set.
// A block leaves the band only once its fringe drops under this share of
// EDGE_FRINGE_MIN_PX (it enters at all of it), so it never flickers on the line.
const FRINGE_LEAVE = 0.6
// Points sampled along each side of a block's bent box to find whether any
// of it reaches the band (the whole box, not only its corners).
const FRINGE_SIDE_SAMPLES = 4
// Each fringe is written in steps: its offsets (and blur) to this many
// device pixels, its strength to 1/FRINGE_ALPHA_STEPS. Each change repaints
// the block, so the steps set how often a block crossing the band is
// repainted: finer steps (0.5 px, 1/16) doubled Firefox's p95 frame time
// mid-drag (33 ms against 17), 1 px and eighths matched the fringe off.
const FRINGE_STEP_DEVICE_PX = 1
const FRINGE_ALPHA_STEPS = 8
// Text takes its fringe as this many pairs of shadows per colour, each a
// step further out and fainter (2: half the offset at full strength, all of
// it at half): a short spectral smear, nearer ntch's than one blurred copy.
// Drop-shadows (icons, boxes) stay one pair: chained filters shadow each
// other's shadows.
const TEXT_FRINGE_PAIRS = 2
// A screen colour under this luminance (0–1) is 'ink' (FRINGE_COLOURS).
const INK_LUMINANCE = 0.4
// The bend stays at full strength at every zoom: zoomed out, the whole
// board curves through the fisheye too (there are well under a hundred
// blocks, so that stays cheap).
// Every browser takes the same path: each block gets its exact shape every
// frame, moving or not. (Firefox once kept blocks' last shapes while the
// glass moved; with the lean that left stale, slanted blocks on screen.)
// SETTLE_MS of rest gets one more exact pass.
const SETTLE_MS = 150
// Blocks are only worked on within the glass plus this share of it around.
const MARGIN = 0.15
// The section fields reach this share of the screen width past their boxes.
// (Drawn per pixel through the barrel by the surface: surface.ts.)
const FIELD_BLEED = 0.026
// A text block bends piece by piece (word by word) where one bend for all
// of it would stray from the glass's true curve by PIECES_ENTER px or more,
// and goes back to one bend only once that drops under PIECES_LEAVE. One
// rule moving or still, with a gap between the two, so a block never pops
// between the two ways while the board pans.
const PIECES_ENTER = 0.5
const PIECES_LEAVE = 0.35
// On the scrolling page (phones) text bends piece by piece too, so every
// line arcs with the bulge there as well. (Only blocks that stray from one
// bend are split, near the rim.)
const PAGE_PIECES = true
// ...and by finger they are carried: rewriting every word every frame was
// the main cost of moving on a phone, so the block takes its own bend each
// frame (one cheap write, its words riding on it, arcs and all), and its
// words are written again only once one of them lies CARRY_SLIP px off the
// true curve: all of them then, since a block is painted again whole however
// few of its words moved. About CARRY_CHECKS words are looked at per frame,
// block by block in turn; at rest (SETTLE_MS) every one is exact. (Until 2026-12-23 blocks went stiff
// while a finger dragged the board, and their words arced again at rest.)
const CARRY_SLIP = 0.5
const CARRY_CHECKS = 48
// Line art (bow.ts) is traced again while it moves only once it is this far
// (px) from the glass's true curve; at rest it is exact. (Each time the
// browser paints it anew: in Firefox, half a pixel cost the home screen 2 ms
// a frame under a moving pointer, a fifth of one 6 ms. The drawing itself
// slides by several px a frame then.)
const BOW_SLIP = 1
const BOW_SLIP_RESTING = 0.02
// sessionStorage 'lens-calm-pin', for checking: 'on' bends blocks whole while
// moving (the old calm), 'off' writes every word every frame.
function calmPin() {
  try {
    const pin = sessionStorage.getItem('lens-calm-pin')
    return pin === 'on' || pin === 'off' ? pin === 'on' : null
  } catch { return null }
}
// What the glass's GL layer costs, in steps: each draws fewer pixels than
// the one before. Where frames run clearly slow while the board moves, it
// steps down; where they then run fast for long enough, it steps back up
// (quality.ts: frameWindows, longer after every drop). A software renderer
// (no GPU) starts at the last and stays: a screenful of shading per frame
// is more than it can draw. (The curved surface stays at every step: it is
// the design. Dropping the surface once left flat, opaque sections over the
// pictures, with their bent content spilling past them.)
const STEPS = [{ scale: Infinity }, { scale: 1 }, { scale: 0.75 }, { scale: 0.5 }, { scale: 0.35 }]
// Frames per judged window while the board moves.
const STEP_WINDOW = 40
// A window's median frame (ms) over STEP_SLOW_MS is slow; STEP_SLOW_WINDOWS
// slow ones in a row step down. Under STEP_FAST_MS it is fast; enough fast
// ones in a row step back up.
const STEP_SLOW_MS = 30
const STEP_SLOW_WINDOWS = 2
const STEP_FAST_MS = 18
// (Renamed when the steps changed, so a session kept at an old step starts over.)
const STEP_KEY = 'lens-surface-step-2'
const STEP_DROPS_KEY = 'lens-surface-drops'
function firstStep() {
  try {
    const kept = Number(sessionStorage.getItem(STEP_KEY))
    if (kept > 0) return Math.min(STEPS.length - 1, kept)
  } catch { /* private mode */ }
  return isSoftware() ? STEPS.length - 1 : 0
}
// A rule (a hairline marked data-rule) is traced the same way, a point every
// RULE_STEP px on screen.
const RULE_STEP = 32
const SVG = 'http://www.w3.org/2000/svg'

// The rim softens: up to SOFTEN px of blur in the corners, at rest. While the
// glass moves blocks get SOFTEN_MOVING of it (0: none), since a blurred
// layer is blurred again every frame it moves (that was most of the cost of
// panning); the full blur comes back in the exact pass once it rests.
// 0 since 2026-11-30: content is never blurred (text near the edge read as
// out of focus at rest). The rim's own edge (Lens.tsx) still softens.
const SOFTEN = 0
const SOFTEN_MOVING = 0

// A box's bent outline (the affine map `m` from mapping(), around its
// middle), FRINGE_SIDE_SAMPLES points along each side.
function outlineOf(m: Affine, w: number, h: number): number[][] {
  const points: number[][] = []
  const n = FRINGE_SIDE_SAMPLES
  for (let i = 0; i < n; i++) {
    const t = i / n - 0.5
    for (const [dx, dy] of [[t * w, -h / 2], [w / 2, t * h], [-t * w, h / 2], [-w / 2, -t * h]]) points.push([m.cx + m.xx * dx + m.yx * dy, m.cy + m.xy * dx + m.yy * dy])
  }
  return points
}

// A block's fringe: the mean of the fringe over a 3 × 3 grid across its bent
// box, so a block only touching the band takes a little, one sitting in it
// all of it. { dx, dy } (screen px).
function blockFringe(band: Band, m: Affine, w: number, h: number): { dx: number; dy: number } {
  let dx = 0
  let dy = 0
  for (const u of [-0.5, 0, 0.5]) {
    for (const v of [-0.5, 0, 0.5]) {
      const f = edgeFringe(band, m.cx + m.xx * u * w + m.yx * v * h, m.cy + m.xy * u * w + m.yy * v * h)
      dx += f.dx
      dy += f.dy
    }
  }
  return { dx: dx / 9, dy: dy / 9 }
}

/**
 * The fringe as CSS for an offset (dx, dy: the blue's, screen px; red the
 * opposite) in a frame of `scale`, on a `tone` screen: a shadow list (for
 * text-shadow or, as `drop`, a filter), or '' when it is under
 * EDGE_FRINGE_MIN_PX (`min`: the threshold, lower once it is showing).
 * In steps (FRINGE_STEP_DEVICE_PX, FRINGE_ALPHA_STEPS).
 */
function fringeCss(band: Band | null, dx: number, dy: number, scale: number, tone: string, drop: boolean, blur = true, min: number = EDGE_FRINGE_MIN_PX): string {
  const off = Math.hypot(dx, dy)
  if (!band || off < min) return ''
  const dpr = window.devicePixelRatio || 1
  // (In whole steps of device pixels, in the frame's own px.)
  const step = FRINGE_STEP_DEVICE_PX / dpr
  const q = (v: number) => `${Math.round(v / step) * step / scale}px`
  // (Rounded to no offset at all it would only tint the letters: none.)
  if (!Math.round(dx / step) && !Math.round(dy / step)) return ''
  const alpha = Math.round(FRINGE_ALPHA_STEPS * EDGE_FRINGE_ALPHA * Math.min(1, off / band.max)) / FRINGE_ALPHA_STEPS
  if (!alpha) return ''
  const { red, blue } = (FRINGE_COLOURS as Colours)[tone] ?? FRINGE_COLOURS.paper
  if (drop) {
    const smear = blur ? q(off * EDGE_FRINGE_SMEAR) : '0px'
    const one = (x: number, y: number, rgb: string) => `drop-shadow(${q(x)} ${q(y)} ${smear} rgba(${rgb},${alpha}))`
    return `${one(-dx, -dy, red)} ${one(dx, dy, blue)}`
  }
  const pairs: string[] = []
  for (let i = 0; i < TEXT_FRINGE_PAIRS; i++) {
    const k = (i + 1) / TEXT_FRINGE_PAIRS
    const a = Math.round(FRINGE_ALPHA_STEPS * alpha * (1 - i / TEXT_FRINGE_PAIRS)) / FRINGE_ALPHA_STEPS
    const smear = blur ? q((off * EDGE_FRINGE_SMEAR) / TEXT_FRINGE_PAIRS) : '0px'
    pairs.push(`${q(-dx * k)} ${q(-dy * k)} ${smear} rgba(${red},${a})`, `${q(dx * k)} ${q(dy * k)} ${smear} rgba(${blue},${a})`)
  }
  return pairs.join(', ')
}

// Whether a block draws anything but text (an icon, a picture, a chip with a
// box of its own): those take the fringe as drop-shadows, text as text-shadow.
function drawsShapes(el: Element): boolean {
  if (el.matches('svg, img, canvas, video') || el.querySelector('svg, img, canvas, video')) return true
  const style = getComputedStyle(el)
  return style.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(style.borderTopWidth) > 0 || parseFloat(style.borderLeftWidth) > 0
}

// The tone of the screen an element sits on: its section's (or view's)
// surface colour, light ('paper') or dark ('ink').
function toneOf(el: Element): string {
  const host = el.closest('[data-cluster-key], [role="dialog"]') ?? el.closest('[data-screen]')
  if (!host) return 'paper'
  const [r, g, b] = rgbOf(getComputedStyle(host).getPropertyValue('--surface'))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < INK_LUMINANCE ? 'ink' : 'paper'
}

/**
 * The colour fringe's band for the glass now, in `mode` ('board' or 'page',
 * the Lens's): weaker on the lite tier and on the scrolling page (measured
 * there from the visible viewport, inside the safe area), null when off.
 * `rect` is the glass ({ left, top, width, height }); `scale` multiplies the
 * offset (the pictures: PICTURE_FRINGE_SCALE). { band, key }.
 */
export function bandFor(rect: Rect, mode: string, scale = 1): { band: Band | null; key: string } {
  const page = mode === 'page'
  const view = page ? window.visualViewport : null
  const at = view ? { left: view.offsetLeft, top: view.offsetTop, width: view.width, height: view.height } : rect
  const key = `${mode}:${isLite()}:${scale}:${Math.round(at.left)},${Math.round(at.top)},${Math.round(at.width)}x${Math.round(at.height)}`
  if (page && !MOBILE_EDGE_FRINGE) return { band: null, key }
  const strength = scale * (isLite() ? EDGE_FRINGE_LITE : 1) * (page ? MOBILE_EDGE_FRINGE_SCALE : 1)
  return { band: edgeBand(at, { scale: strength, depth: page ? MOBILE_EDGE_FRINGE_DEPTH : EDGE_FRINGE_DEPTH, safe: page ? safeInsets() : null }), key }
}

// The screen's safe-area insets (px), read through a probe element.
function safeInsets(): { top: number; right: number; bottom: number; left: number } {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;inset:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
  document.body.appendChild(probe)
  const style = getComputedStyle(probe)
  const insets = { top: parseFloat(style.paddingTop) || 0, right: parseFloat(style.paddingRight) || 0, bottom: parseFloat(style.paddingBottom) || 0, left: parseFloat(style.paddingLeft) || 0 }
  probe.remove()
  return insets
}

// The offset of `el` inside `frame`, through offsetParents, ignoring any
// transform. Null when the chain doesn't reach the frame. During a measure,
// `memo` keeps each offsetParent's own offset, so hundreds of words sharing
// a few ancestors walk the chain once.
let memo: Map<Element, Map<Element, Point | null>> | null = null
function offsetIn(el: Element, frame: Element): Point | null {
  if (!memo) {
    let x = 0
    let y = 0
    let node = el as HTMLElement | null
    while (node && node !== frame) {
      x += node.offsetLeft
      y += node.offsetTop
      node = node.offsetParent as HTMLElement | null
    }
    return node === frame ? { x, y } : null
  }
  if (el === frame) return { x: 0, y: 0 }
  const html = el as HTMLElement
  const parent = html.offsetParent
  if (!parent) return null
  let known = memo.get(frame)
  if (!known) memo.set(frame, (known = new Map()))
  let base = known.get(parent)
  if (base === undefined) {
    base = offsetIn(parent, frame)
    known.set(parent, base)
  }
  return base && { x: base.x + html.offsetLeft, y: base.y + html.offsetTop }
}

const round = (value: number, places: number): number => Number(value.toFixed(places))

// A unit's flat box in its frame. HTML by layout; an SVG (no offsets) from
// its box against its nearest HTML ancestor's, its own bend set aside.
function placeOf(unit: HTMLElement | SVGElement, frame: Element): Place | null {
  if (unit instanceof HTMLElement) {
    if (!unit.offsetParent) return null
    const at = offsetIn(unit, frame)
    return at && { ...at, w: unit.offsetWidth, h: unit.offsetHeight }
  }
  if (!unit.getClientRects().length) return null
  let parent: Element | null = unit.parentElement
  while (parent && !(parent instanceof HTMLElement)) parent = parent.parentElement
  const host = parent as HTMLElement | null
  const at = host && offsetIn(host, frame)
  if (!host || !at) return null
  const kept = unit.style.transform
  unit.style.transform = ''
  const box = unit.getBoundingClientRect()
  const base = host.getBoundingClientRect()
  unit.style.transform = kept
  const scale = (base.width / (host.offsetWidth || 1)) || 1
  return { x: at.x + (box.left - base.left) / scale, y: at.y + (box.top - base.top) / scale, w: box.width / scale, h: box.height / scale }
}

/**
 * The barrel's local mapping for a box on screen (`left`, `top`, `w`, `h`,
 * viewport px), as a CSS matrix about the box's centre: where its middle
 * row and middle column land (the images of its x and y axes, which lean
 * off the axes and so shear it) and where its centre goes. `amount` eases
 * the bend; `scale` is its frame's zoom (the shift is in the box's own px).
 */
function mapping(g: Glass, left: number, top: number, w: number, h: number, amount: number, scale: number) {
  const midX = left + w / 2
  const midY = top + h / 2
  const [cx, cy] = bend(g, midX, midY, amount)
  const [lx, ly] = bend(g, left, midY, amount)
  const [rx, ry] = bend(g, left + w, midY, amount)
  const [tx, ty] = bend(g, midX, top, amount)
  const [bx, by] = bend(g, midX, top + h, amount)
  const xx = w ? (rx - lx) / w : 1
  const xy = w ? (ry - ly) / w : 0
  const yx = h ? (bx - tx) / h : 0
  const yy = h ? (by - ty) / h : 1
  return { cx, cy, xx, xy, yx, yy, midX, midY, amount, scale }
}

/** A mapping as a CSS matrix's numbers. */
const sixOf = (m: Mapping): Six => [m.xx, m.xy, m.yx, m.yy, (m.cx - m.midX) / m.scale, (m.cy - m.midY) / m.scale]
const cssOf = ([a, b, c, d, e, f]: Six): string => `matrix(${round(a, 4)},${round(b, 4)},${round(c, 4)},${round(d, 4)},${round(e, 1)},${round(f, 1)})`
const FLAT: Six = [1, 0, 0, 1, 0, 0]
// The furthest any corner of a `w` × `h` box moves between two bends of it.
const slipOf = (p: Six, q: Six, w: number, h: number): number => Math.max(
  Math.abs(p[0] - q[0]) * w / 2 + Math.abs(p[2] - q[2]) * h / 2 + Math.abs(p[4] - q[4]),
  Math.abs(p[1] - q[1]) * w / 2 + Math.abs(p[3] - q[3]) * h / 2 + Math.abs(p[5] - q[5]),
)

/**
 * How far (screen px) the glass's true curve strays from one bend for the
 * whole box `m` (a mapping()): checked at its corners. Under half a pixel,
 * bending its pieces one by one would look exactly the same.
 */
function stray(g: Glass, left: number, top: number, w: number, h: number, m: Mapping): number {
  let worst = 0
  for (const [px, py] of [[left, top], [left + w, top], [left, top + h], [left + w, top + h]]) {
    const [tx, ty] = bend(g, px, py, m.amount)
    const dx = px - m.midX
    const dy = py - m.midY
    worst = Math.max(worst, Math.hypot(tx - (m.cx + m.xx * dx + m.yx * dy), ty - (m.cy + m.xy * dx + m.yy * dy)))
  }
  return worst
}

/**
 * Where `el` lies on the screen before the glass bends it (viewport px):
 * its place in its frame by layout, from the frame's origin and scale, as
 * the warp works it out. Null when it isn't in a frame.
 */
export function flatRect(el: Element | null | undefined): Rect | null {
  const frame = el?.parentElement?.closest<HTMLElement>('[data-lens-frame]')
  const at = el && frame && offsetIn(el, frame)
  if (!el || !frame || !at) return null
  const html = el as HTMLElement
  const box = frame.getBoundingClientRect()
  const scale = zoomOf(frame)
  const x = box.left + (frame.clientLeft - frame.scrollLeft) * scale
  const y = box.top + (frame.clientTop - frame.scrollTop) * scale
  return { left: x + at.x * scale, top: y + at.y * scale, width: html.offsetWidth * scale, height: html.offsetHeight * scale }
}

// The box a view's line scrolls in (its nearest ancestor that scrolls), if any.
// How much a frame is zoomed: its own lensScale, or the nearest framing
// ancestor's that has one (the board's world, or the page zoomed in on
// something opening), however deep it sits.
function zoomOf(frame: Element): number {
  for (let node: Frame | null | undefined = frame as Frame; node; node = node.parentElement?.closest<Frame>('[data-lens-frame]')) {
    if (node.lensScale !== undefined) return node.lensScale
  }
  return 1
}
// (Not the glass's view, which the whole page scrolls in on a phone:
// lens.css. A line there shows wherever the glass does.)
function scrollBoxOf(el: Element): HTMLElement | null {
  for (let node: HTMLElement | null = el.parentElement; node && node !== document.body; node = node.parentElement) {
    if (node.classList.contains('lens__view')) return null
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node
  }
  return null
}
// Where a scroll box shows its lines, on screen: inside the band where its
// text stays typed in (scrollType's EDGE: a line within 3% of the screen's
// height of the box's edge types itself out), so a hairline leaves with
// the words beside it.
const SCROLL_EDGE = 0.03
function contentBand(box: HTMLElement): { top: number; bottom: number } {
  const r = box.getBoundingClientRect()
  const scale = r.height / (box.offsetHeight || 1)
  const edge = window.innerHeight * SCROLL_EDGE * scale
  return { top: r.top + edge, bottom: r.bottom - edge }
}

// A frame with data-lens-split="off" bends its blocks but never filters them
// (no rim blur: moving filtered blocks would cost too much in some browsers).
// How strongly a frame's blocks bend: its data-lens-amount (the full-screen
// views use a little less, so their text stays easy to read), else fully.
function frameAmount(frame: HTMLElement): number {
  const value = Number(frame.dataset.lensAmount)
  return Number.isFinite(value) && frame.dataset.lensAmount !== undefined ? Math.max(0, Math.min(1, value)) : 1
}

/**
 * Bends every [data-lens] block inside `root` as the glass would show it.
 * Each block keeps its layout; the warp is written to its `transform` as the
 * barrel's local mapping (squeeze towards the middle, and the shear it makes
 * off the axes), and the
 * rim's softening to its `filter`. Blocks near the glass
 * are marked [data-lensing], which gives them their own GPU layer, so all of
 * this is composited and nothing is repainted while scrolling.
 *
 * Blocks are measured by layout (offsetLeft/Top), so position them with
 * left/top/margins, never with `translate` (that is left to animations).
 *
 * A block is placed relative to its nearest [data-lens-frame] ancestor, which
 * must be positioned (sticky pins, scrolling panels, the page itself), so
 * only those few are measured each frame. A frame may be scaled (the board's
 * world, zoomed by its camera): it says so in `frame.lensScale`.
 *
 * On the board each section's colour field is drawn by the warp too, into
 * `fields` (an SVG over the screen, under the page): its outline traced
 * point by point through the same barrel, so the edges between the fields
 * curve with the glass instead of staying straight. So are the board's long
 * hairlines (elements marked data-rule="top" / "bottom": their CSS border is
 * hidden and drawn here instead, bowing exactly as the glass does), and its
 * pictures (data-bent: pictures.ts, on the `pictures` canvas). Both only
 * while curves are on (setCurves): on the board, at full quality.
 */
interface WarpOptions {
  root: HTMLElement
  /** The glass's box. */
  glass: Element
  /** The board's fields' SVG (curved hairlines go there), if any. */
  fields: SVGSVGElement | null
  /** The glass's GL canvas. */
  pictures: HTMLCanvasElement | null
}

export function createWarp({ root, glass, fields, pictures: pictureCanvas }: WarpOptions): Warp {
  let geometry: Glass | null = null
  let items: Item[] = []
  let dirty = true
  let enabled = true
  let frames: Frame[] = []
  let lastOrigins = ''
  let movedAt = 0
  let settled = true
  let softWritten: string | null = null // the rim's blur and the fringe's band, as the blocks were last given them
  let areas: Area[] = [] // the section fields: { el, frame, x, y, w, h, rgb, mark }
  let page: Frame | null = null // the page's own frame
  let nested = new Map<Frame, { host: Frame; x: number; y: number }>() // frames placed from the frame they sit in
  let band: Band | null = null // the colour fringe's band (glass.js: edgeBand), or null
  let bandKey = '' // what it was made for
  let staticAt = '' // where the blocks were when the still fringe was last written (reduced motion)
  let staticMoved = 0
  let rules: Rule[] = [] // the curved hairlines: { el, frame, x, y, w, edges: [{ y, width, path }] }
  let boxes: SurfaceBox[] = [] // the views' curved boxes: { el, frame, amount, path }
  let extras: Extra[] = [] // fringe-only elements (data-lens-fringe): { el, frame, x, y, w, h, tone, filter, fringing }
  let lineSets: LineSet[] = [] // drawn line art fringed line by line (svg[data-lens-lines]): { svg, frame, x, y, s, vb, lines, red, blue, d }
  let curves = false
  let dialog: HTMLElement | null = null // a full-screen view, while one is open
  let tone = '' // the open screen's tone, as last given to the surface
  let step = firstStep() // how cheaply the GL layer draws (STEPS)
  const pinnedCalm = calmPin()
  let carryFrom = 0 // the first carried word to look at this frame (CARRY_CHECKS)
  // Steps down when moving is slow, back up when it is fast (not software).
  const steps = frameWindows({
    size: STEP_WINDOW,
    slowMs: STEP_SLOW_MS,
    slowWindows: STEP_SLOW_WINDOWS,
    fastMs: STEP_FAST_MS,
    drops: () => readSessionNumber(STEP_DROPS_KEY),
    onSlow: () => {
      if (step >= STEPS.length - 1) return
      step++
      writeSessionNumber(STEP_DROPS_KEY, readSessionNumber(STEP_DROPS_KEY) + 1)
      writeSessionNumber(STEP_KEY, step)
    },
    onFast: isSoftware() ? undefined : () => {
      if (step <= 0) return
      step--
      writeSessionNumber(STEP_KEY, step)
    },
  })
  const ruleGroup = fields?.appendChild(document.createElementNS(SVG, 'g'))
  ruleGroup?.setAttribute('class', 'lens__rules')
  ruleGroup?.setAttribute('fill', 'none')
  // One GL context on the glass's canvas: the surface (the open screen, the
  // section fields and their textures), then the pictures over it.
  let shared: GLContext | null = null
  let surface: Surface | null = null
  let pictures: Pictures | null = null
  const build = () => {
    shared = createGL(pictureCanvas)
    surface = shared ? createSurface(shared) : null
    pictures = shared && createPictures({ root, shared, bend, offsetIn })
    tone = ''
    // (Reduced motion keeps it too, flat: renderStill.)
    root.toggleAttribute('data-surface', Boolean(surface))
  }
  build()
  // The GPU can take a context back (a driver reset, too many contexts):
  // keep the canvas, and build the layers again once it is given back.
  const lost = (event: Event) => {
    event.preventDefault()
    shared = surface = pictures = null
    root.toggleAttribute('data-pictures', false)
    root.toggleAttribute('data-surface', false)
    dirty = true
  }
  const restored = () => {
    build()
    pictures?.setOn(curves)
    dirty = true
  }
  pictureCanvas?.addEventListener('webglcontextlost', lost)
  pictureCanvas?.addEventListener('webglcontextrestored', restored)

  function measure() {
    memo = new Map()
    try {
      measureAll()
    } finally {
      memo = null
    }
  }

  function measureAll() {
    dirty = false
    geometry = lensGeometry(glass.getBoundingClientRect()) as Glass
    // What each block was last given, so a re-measure doesn't forget a bend
    // it has written (or a block that has gone away keeps it).
    const before = new Map(items.map(item => [item.el, item]))
    items = []
    for (const el of root.querySelectorAll<HTMLElement>('[data-lens]')) {
      // Blocks nested in another block ride along with it.
      if (el.parentElement?.closest('[data-lens]')) continue
      const frame = el.parentElement?.closest<Frame>('[data-lens-frame]')
      if (!frame || !el.offsetParent) continue
      const at = offsetIn(el, frame)
      if (!at) continue
      // "shape": bend only, no filter. For blocks whose insides animate, which
      // would otherwise make the browser re-run the filter every frame.
      const last = before.get(el)
      before.delete(el)
      // (Whether it bends in pieces is read back from the block itself: a
      // fresh record that forgot it left a block marked in pieces, with its
      // pieces still bent, after it went back to one bend.)
      // "words": a text block bent piece by piece (units.ts), so its lines
      // arc with the glass; the block itself only carries the rim's filter.
      // (Its pieces are split and measured only once it needs them: near the
      // rim and big on screen. Ones already in use are measured again here.)
      const words = el.dataset.lens === 'words' && enabled
      // (Blocks split ahead (splitAhead) are measured here, with the rest of
      // the layout reads, never mid-frame.)
      const units = words && (last?.units || el.hasAttribute('data-split')) ? measureUnits(el, frame, last?.units ?? []) : null
      // (What it draws and its screen's tone are only for the colour fringe:
      // with that off, their computed styles are most of a measure.)
      items.push({ el, frame, swipes: words && Boolean(el.querySelector('.marquee__text')), ...at, w: el.offsetWidth, h: el.offsetHeight, amount: frameAmount(frame), key: '', words, units, shape: el.dataset.lens === 'shape' || frame.dataset.lensSplit === 'off', sharp: Boolean(el.closest('[data-lens-sharp]')), shapes: EDGE_FRINGE && drawsShapes(el), tone: EDGE_FRINGE ? toneOf(el) : 'paper', filter: last?.filter ?? '', rim: last?.rim ?? false, fringe: last?.fringe ?? '', fringing: false, written: Boolean(last?.written), pieces: el.hasAttribute('data-pieces'), traced: el.matches('[role="dialog"] :is([data-surface], [data-rule])'), bows: words ? [] : bowsAgain(el, last?.bows) })
      // Watch it: when it (or what moves it) changes size, measure again.
      watch(el)
      const cluster = el.closest('[data-cluster-key]')
      if (cluster) watch(cluster)
    }
    for (const gone of before.values()) if (gone.written) reset(gone)
    measureFields()
    measureRules()
    measureExtras()
    pictures?.measure()
    dialog = root.querySelector<HTMLElement>('[role="dialog"]')
    frames = [...new Set([...items.map(item => item.frame), ...areas.map(area => area.frame), ...rules.map(rule => rule.frame), ...extras.map(extra => extra.frame), ...lineSets.map(set => set.frame), ...((pictures?.frames ?? []) as Frame[])])]
    // (The page itself: the surface's textures are anchored to it.)
    page = root.querySelector<Frame>('.page[data-lens-frame]')
    if (page && !frames.includes(page)) frames.push(page)
    // Frames that sit still inside another frame (not scrolling): placed
    // from it, never measured on their own.
    nested = new Map()
    for (const frame of frames) {
      const host = frame.parentElement?.closest<Frame>('[data-lens-frame]')
      if (!host || /auto|scroll/.test(getComputedStyle(frame).overflow)) continue
      const at = offsetIn(frame, host)
      if (at) nested.set(frame, { host, x: at.x + frame.clientLeft, y: at.y + frame.clientTop })
    }
    lastOrigins = ''
    softWritten = null
    if (enabled && !ahead && root.querySelector('[data-lens="words"]:not([data-split])')) ahead = idle(splitAhead, { timeout: 1500 })
  }

  // Every text block split into its bend pieces ahead of need: split the
  // first time it neared the rim, mid-scroll, the page split some seventy
  // blocks (about 900 pieces) and measured each, in the middle of frames,
  // all the way down on a first scroll. The board's are split behind the
  // loading screen (prepare, below); what arrives after it (a page of
  // certificates, text React replaces) a few per idle moment. (Idle moments
  // alone were too few: the glass draws every frame, so a block came every
  // second and a half and the board took minutes.) Then the pieces are
  // measured with the next layout read (measure()).
  type Idle = (callback: (deadline: IdleDeadline) => void, options?: IdleRequestOptions) => number
  const idle: Idle = window.requestIdleCallback ? (callback, options) => window.requestIdleCallback(callback, options) : callback => window.setTimeout(() => callback({ timeRemaining: () => 8, didTimeout: false }), 60)
  const cancelIdle = (id: number) => (window.cancelIdleCallback ? window.cancelIdleCallback(id) : window.clearTimeout(id))
  let ahead = 0
  function splitAhead(deadline: IdleDeadline) {
    ahead = 0
    if (!enabled) return
    let split = false
    for (const el of root.querySelectorAll('[data-lens="words"]:not([data-split])')) {
      if (split && deadline.timeRemaining() < 3) {
        ahead = idle(splitAhead, { timeout: 1500 })
        break
      }
      // (One not drawn yet stays for later, and costs no turn.)
      if (splitUnits(el)) split = true
    }
    if (split) dirty = true
  }
  // Behind the loading screen (preload.ts prepareGlass): every text block
  // on the board split now, a slice at a time so the screen's own frames
  // (and a phone's main thread) are never held long, and the screen lifts
  // once all are.
  const PREPARE_SLICE_MS = 8
  const prepare = (event: Event) => {
    if (!enabled) return
    ;(event as CustomEvent<PrepareDetail>).detail.waits.push(new Promise(resolve => {
      const slice = () => {
        const until = performance.now() + PREPARE_SLICE_MS
        for (const el of root.querySelectorAll('[data-lens="words"]:not([data-split])')) {
          if (performance.now() > until) {
            dirty = true
            window.setTimeout(slice, 0)
            return
          }
          splitUnits(el)
        }
        dirty = true
        resolve()
      }
      slice()
    }))
  }
  window.addEventListener('lens:prepare', prepare)

  // What takes the colour fringe without being bent: elements marked
  // data-lens-fringe (the views' static) as a drop-shadow pair, and line
  // art marked data-lens-lines (none at present) line by line,
  // as red and blue copies over just the stretch of each line in the band.
  // Everything here is measured now; drawing reads no layout.
  function measureExtras() {
    const before = new Map(extras.map(extra => [extra.el, extra]))
    extras = []
    // (With the fringe off (EDGE_FRINGE) there is nothing to measure or draw.)
    for (const el of EDGE_FRINGE ? root.querySelectorAll<HTMLElement>('[data-lens-fringe]') : []) {
      const frame = el.parentElement?.closest<Frame>('[data-lens-frame]')
      const place = frame && placeOf(el, frame)
      if (!place) continue
      const last = before.get(el)
      before.delete(el)
      extras.push({ el, frame, ...place, tone: toneOf(el), shapes: true, shape: false, sharp: Boolean(el.closest('[data-lens-sharp]')), filter: last?.filter ?? '', fringing: false })
    }
    for (const gone of before.values()) if (gone.filter) gone.el.style.filter = ''
    for (const set of lineSets) set.group.remove()
    lineSets = []
    for (const svg of EDGE_FRINGE ? root.querySelectorAll<SVGSVGElement>('svg[data-lens-lines]') : []) {
      const frame = svg.parentElement?.closest<Frame>('[data-lens-frame]')
      const place = frame && placeOf(svg, frame)
      const vb = svg.viewBox?.baseVal
      if (!frame || !place || !vb?.width || !place.w) continue
      // (The viewBox fitted into the box: preserveAspectRatio's default, centred.)
      const s = Math.min(place.w / vb.width, place.h / vb.height)
      const lines = [...svg.querySelectorAll('line')].map(line => {
        const style = getComputedStyle(line)
        const opacity = (parseFloat(style.strokeOpacity) || 1) * (parseFloat(style.opacity) || 1)
        return { x1: line.x1.baseVal.value, y1: line.y1.baseVal.value, x2: line.x2.baseVal.value, y2: line.y2.baseVal.value, opacity, width: parseFloat(style.strokeWidth) || 1 }
      })
      if (!lines.length) continue
      const colours = (FRINGE_COLOURS as Colours)[toneOf(svg)]
      const group = svg.appendChild(document.createElementNS(SVG, 'g'))
      group.setAttribute('class', 'lens__line-fringe')
      group.setAttribute('fill', 'none')
      // (As strong as the lines are: each copy at the lines' own opacity.)
      const opacity = Math.max(...lines.map(line => line.opacity)) * EDGE_FRINGE_ALPHA
      const [red, blue] = [colours.red, colours.blue].map(rgb => {
        const path = group.appendChild(document.createElementNS(SVG, 'path'))
        path.setAttribute('stroke', `rgba(${rgb},${opacity.toFixed(3)})`)
        path.setAttribute('stroke-width', String(lines[0].width))
        return path
      })
      lineSets.push({ svg, group, frame, x: place.x + (place.w - vb.width * s) / 2, y: place.y + (place.h - vb.height * s) / 2, s, vb, lines, red, blue, d: '' })
    }
  }

  // The fringe-only elements, where they are now (flat).
  function drawExtras(origins: Origins, cover: Element | null) {
    for (const extra of extras) {
      const origin = origins.get(extra.frame)
      if (!origin) continue
      const w = extra.w * origin.scale
      const h = extra.h * origin.scale
      const flat = { cx: origin.x + extra.x * origin.scale + w / 2, cy: origin.y + extra.y * origin.scale + h / 2, xx: 1, xy: 0, yx: 0, yy: 1 }
      const hidden = cover && !cover.contains(extra.el)
      const { drops } = fringeFor(extra, flat, w, h, origin.scale, hidden)
      if (drops !== extra.filter) {
        extra.filter = drops
        extra.el.style.filter = drops
      }
    }
  }

  // The line art's copies: each line sampled every RULE_STEP screen px; the
  // stretches in the band get a red copy moved inward and a blue one outward
  // (in the svg's own units, so they ride with it).
  function drawLines(origins: Origins, cover: Element | null) {
    for (const set of lineSets) {
      const origin = origins.get(set.frame)
      let red = ''
      let blue = ''
      if (origin && band && !(cover && !cover.contains(set.svg))) {
        const k = set.s * origin.scale // screen px per svg unit
        const ox = origin.x + set.x * origin.scale
        const oy = origin.y + set.y * origin.scale
        for (const line of set.lines) {
          const ax = ox + (line.x1 - set.vb.x) * k
          const ay = oy + (line.y1 - set.vb.y) * k
          const bx = ox + (line.x2 - set.vb.x) * k
          const by = oy + (line.y2 - set.vb.y) * k
          const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / RULE_STEP))
          let open = false
          for (let i = 0; i <= steps; i++) {
            const t = i / steps
            const f = edgeFringe(band, ax + (bx - ax) * t, ay + (by - ay) * t)
            if (Math.hypot(f.dx, f.dy) < EDGE_FRINGE_MIN_PX || f.past) {
              open = false
              continue
            }
            const ux = line.x1 + (line.x2 - line.x1) * t
            const uy = line.y1 + (line.y2 - line.y1) * t
            const join = open ? 'L' : 'M'
            open = true
            red += `${join}${(ux - f.dx / k).toFixed(2)} ${(uy - f.dy / k).toFixed(2)}`
            blue += `${join}${(ux + f.dx / k).toFixed(2)} ${(uy + f.dy / k).toFixed(2)}`
          }
        }
      }
      if (red === set.d) continue
      set.d = red
      set.red.setAttribute('d', red)
      set.blue.setAttribute('d', blue)
    }
  }

  // The section fields: each section's box (reaching a little past it on the
  // board), its surface colour and its texture's mark, for the surface to
  // draw (surface.ts). Without the surface, the sections keep their CSS
  // backgrounds.
  function measureFields() {
    areas = []
    if (surface) {
      const bleed = root.dataset.mode === 'board' ? window.innerWidth * FIELD_BLEED : 0
      for (const el of root.querySelectorAll<HTMLElement>('[data-cluster-key]')) {
        const frame = el.parentElement?.closest<Frame>('[data-lens-frame]')
        const at = frame && offsetIn(el, frame)
        if (!frame || !at) continue
        const rgb = rgbOf(getComputedStyle(el).getPropertyValue('--surface'))
        areas.push({ el, frame, x: at.x - bleed, y: at.y - bleed, w: el.offsetWidth + bleed * 2, h: el.offsetHeight + bleed * 2, rgb, mark: MARKS[el.dataset.screen ?? ''] ?? 0 })
        watch(el)
      }
    }
    root.toggleAttribute('data-fields', areas.length > 0)
    // (What the surface draws, readable from outside: each field's tone.)
    if (pictureCanvas) pictureCanvas.dataset.fields = areas.map(area => area.el.dataset.screen).join(' ')
  }

  // Where a frame's own curved lines and boxes go: its <svg class="lens__surface">
  // (a full-screen view's, over its backdrop and under its text), else the
  // board's fields.
  const surfaceOf = (frame: Element, group: SVGGElement): Element => (frame.closest('[role="dialog"]') ?? frame).querySelector('svg.lens__surface') ?? group

  // The curved hairlines: each marked edge of each [data-rule] element, in
  // its own colour and width (the CSS border, hidden while curves are on).
  // And the curved boxes: each [data-surface] element's box, filled with its
  // --box colour and outlined with --line.
  function measureRules() {
    for (const rule of rules) for (const edge of rule.edges) for (const path of [edge.path, edge.red, edge.blue]) path.remove()
    for (const box of boxes) box.path.remove()
    rules = []
    boxes = []
    if (!curves || !ruleGroup) return
    for (const el of root.querySelectorAll<HTMLElement>('[data-rule]')) {
      const frame = el.parentElement?.closest<Frame>('[data-lens-frame]')
      const at = frame && el.offsetParent && offsetIn(el, frame)
      if (!frame || !at) continue
      const style = getComputedStyle(el)
      const color = style.getPropertyValue('--line').trim() || 'currentColor'
      const target = surfaceOf(frame, ruleGroup)
      const edges = (el.dataset.rule ?? '').split(/\s+/).flatMap((side): Edge[] => {
        const width = parseFloat(side === 'bottom' ? style.borderBottomWidth : style.borderTopWidth) || 0
        if (!width || (side !== 'top' && side !== 'bottom')) return []
        // (Its colour fringe first, under it: only where it crosses the band.)
        const colours = (FRINGE_COLOURS as Colours)[EDGE_FRINGE ? toneOf(el) : 'paper']
        const [red, blue] = [colours.red, colours.blue].map(rgb => {
          const copy = target.appendChild(document.createElementNS(SVG, 'path'))
          copy.setAttribute('fill', 'none')
          copy.setAttribute('stroke', `rgba(${rgb},${EDGE_FRINGE_ALPHA})`)
          copy.setAttribute('class', 'lens__fringe')
          return copy
        })
        const path = target.appendChild(document.createElementNS(SVG, 'path'))
        path.setAttribute('fill', 'none')
        path.setAttribute('stroke', color)
        path.dataset.side = side
        return [{ y: side === 'top' ? width / 2 : el.offsetHeight - width / 2, side, width, path, red, blue, fringe: '' }]
      })
      // (In a view the lines drift with its parallax and fade in with it:
      // read from the element itself each frame.)
      const live = Boolean(el.closest('[role="dialog"]'))
      // (Inside a box that scrolls (a view's notes) a line shows only within
      // it: the surface it is drawn on is never clipped by the box.)
      const clip = live ? scrollBoxOf(el) : null
      rules.push({ el, frame, x: at.x, y: at.y, w: el.offsetWidth, amount: frameAmount(frame), live, clip, gate: el.closest('[data-r]') ?? el.querySelector('[data-r]'), edges })
      watch(el)
    }
    for (const el of root.querySelectorAll<HTMLElement>('[data-surface]')) {
      const frame = el.parentElement?.closest<Frame>('[data-lens-frame]')
      if (!frame) continue
      const style = getComputedStyle(el)
      const path = surfaceOf(frame, ruleGroup).appendChild(document.createElementNS(SVG, 'path'))
      path.style.fill = style.getPropertyValue('--box').trim() || 'none'
      path.style.stroke = style.getPropertyValue('--line').trim() || 'none'
      path.style.strokeWidth = '1px'
      path.setAttribute('class', `surface surface--${el.dataset.surface || 'box'}`)
      boxes.push({ el, frame, amount: frameAmount(frame), path })
      watch(el)
    }
  }

  // A run of points along a straight flat line, through the barrel.
  const traced = (g: Glass, x0: number, y0: number, x1: number, y1: number, amount: number, closeTo: boolean | null = null): string[] => {
    const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / RULE_STEP))
    const points: string[] = []
    for (let i = 0; i <= steps; i++) {
      if (closeTo && i === steps) break
      const [x, y] = bend(g, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, amount)
      points.push(`${x.toFixed(1)} ${y.toFixed(1)}`)
    }
    return points
  }

  const setFringe = (edge: Edge, [red, blue]: string[]) => {
    if (red === edge.fringe) return
    edge.fringe = red
    edge.red.setAttribute('d', red)
    edge.blue.setAttribute('d', blue)
  }

  // A hairline's colour fringe: its traced points, each moved by the fringe
  // there (red inward, blue outward), kept only where it reaches the band
  // (each stretch inside it its own run), or '' where none of it does.
  function fringed(x0: number, y: number, x1: number, amount: number, g: Glass): [string, string] {
    const steps = Math.max(2, Math.ceil(Math.abs(x1 - x0) / RULE_STEP))
    let red = ''
    let blue = ''
    let open = false
    for (let i = 0; i <= steps; i++) {
      const [x, yy] = bend(g, x0 + ((x1 - x0) * i) / steps, y, amount)
      const { dx, dy } = edgeFringe(band, x, yy)
      if (Math.hypot(dx, dy) < EDGE_FRINGE_MIN_PX) {
        open = false
        continue
      }
      const join = open ? 'L' : 'M'
      open = true
      red += `${join}${(x - dx).toFixed(1)} ${(yy - dy).toFixed(1)}`
      blue += `${join}${(x + dx).toFixed(1)} ${(yy + dy).toFixed(1)}`
    }
    return [red, blue]
  }

  function drawRules(g: Glass, origins: Origins, liveOnly = false) {
    // (Each scroll box's shown band, read once per pass.)
    const bands = new Map<HTMLElement, { top: number; bottom: number }>()
    const bandOf = (box: HTMLElement) => {
      let known = bands.get(box)
      if (!known) bands.set(box, (known = contentBand(box)))
      return known
    }
    for (const rule of rules) {
      if (liveOnly && !rule.live) continue
      const origin = origins.get(rule.frame)
      let shown = Boolean(origin) && (!rule.gate || rule.gate.hasAttribute('data-shown'))
      let left = 0
      let top = 0
      let w = 0
      let scale = origin?.scale ?? 1
      let opacity = ''
      if (shown && rule.live) {
        const style = getComputedStyle(rule.el)
        const box = rule.el.getBoundingClientRect()
        shown = style.visibility !== 'hidden' && box.width > 0
        scale = box.width / (rule.el.offsetWidth || 1)
        left = box.left
        top = box.top
        w = box.width
        const fading = rule.el.closest('[data-in]')
        opacity = fading ? getComputedStyle(fading).opacity : ''
      } else if (shown && origin) {
        left = origin.x + rule.x * scale
        top = origin.y + rule.y * scale
        w = rule.w * scale
      }
      const clip = shown && rule.clip ? bandOf(rule.clip) : null
      for (const edge of rule.edges) {
        const y = shown ? top + edge.y * scale : 0
        if (!shown || (clip && (y < clip.top || y > clip.bottom)) || y < g.top - g.height * MARGIN || y > g.top + g.height * (1 + MARGIN) || left > g.left + g.width * 2 || left + w < g.left - g.width) {
          if (edge.d !== '') edge.path.setAttribute('d', '')
          edge.d = ''
          setFringe(edge, ['', ''])
          continue
        }
        // (Its fringe, live: where it crosses the band.)
        setFringe(edge, band ? fringed(left, y, left + w, rule.amount, g) : ['', ''])
        const d = `M${traced(g, left, y, left + w, y, rule.amount).join('L')}`
        const width = round(edge.width * scale, 2)
        if (width !== edge.fw) {
          edge.fw = width
          edge.red.setAttribute('stroke-width', String(width))
          edge.blue.setAttribute('stroke-width', String(width))
        }
        if (d !== edge.d || width !== edge.w || opacity !== edge.o) {
          edge.d = d
          edge.w = width
          edge.o = opacity
          edge.path.setAttribute('d', d)
          edge.path.setAttribute('stroke-width', String(width))
          edge.path.style.opacity = opacity
        }
      }
    }
  }

  // The views' boxes: traced from where each is now (its own drift and
  // step-away included), every frame while a view is open.
  function drawBoxes(g: Glass) {
    for (const box of boxes) {
      const r = box.el.getBoundingClientRect()
      if (!r.width) {
        if (box.d !== '') box.path.setAttribute('d', '')
        box.d = ''
        continue
      }
      const { left, top, right, bottom } = r
      const points = [
        ...traced(g, left, top, right, top, box.amount, true),
        ...traced(g, right, top, right, bottom, box.amount, true),
        ...traced(g, right, bottom, left, bottom, box.amount, true),
        ...traced(g, left, bottom, left, top, box.amount, true),
      ]
      // (Written only when it changed: a box at rest is never repainted, nor
      // its shadow filtered again.)
      const d = `M${points.join('L')}Z`
      if (d !== box.d) {
        box.d = d
        box.path.setAttribute('d', d)
      }
    }
  }

  // The fields where they are now (flat screen px), for the surface.
  function fieldsNow(origins: Origins): Field[] {
    const out: Field[] = []
    for (const area of areas) {
      const origin = origins.get(area.frame)
      if (!origin) continue
      out.push({ left: origin.x + area.x * origin.scale, top: origin.y + area.y * origin.scale, width: area.w * origin.scale, height: area.h * origin.scale, rgb: area.rgb, mark: area.mark })
    }
    return out
  }

  // The open screen's tone, and under a view its backdrop (data-backdrop:
  // the share of the tone's colour left, the rest black).
  function screenTone(covered: Element | null): [string, number] {
    if (covered && dialog) {
      const backdrop = dialog.querySelector<HTMLElement>('[data-backdrop]')
      return [dialog.dataset.screen || 'night', backdrop ? Number(backdrop.dataset.backdrop) || 1 : 1]
    }
    return [root.dataset.screen || 'grey', 1]
  }

  // The open screen's colour, given to the surface when it changes.
  function upkeepTone(cover: Element | null) {
    if (!surface) return
    const [nextTone, share] = screenTone(cover)
    const key = `${nextTone}:${share}`
    if (key !== tone) {
      tone = key
      surface.setScreen(nextTone, share)
    }
  }

  // The glass's GL layer: the surface, then the pictures. `amount`: how
  // strongly the surface bends (0 under reduced motion: flat). The canvas is
  // as sharp as the pictures need (quality.ts pictureScale); the surface,
  // a screenful of shading, is drawn at its own cheaper scale (surfaceScale,
  // and the GPU's step) and stretched under them: its fields are flat
  // colour and soft marks, the pictures are where sharpness shows.
  function paint(g: Glass, origins: Origins, covered: boolean, amount = 1) {
    if (!shared) return
    const cost = STEPS[step]
    const scale = Math.min(surfaceScale(), cost.scale)
    // (At every step: the steps cut the surface's resolution, never the
    // pictures'. Giving way at the last step, a phone that had dragged a
    // while showed every picture in blocks, at a third of a CSS px. A
    // software renderer, with no GPU to spare, still gives way there.)
    const last = step >= STEPS.length - 1
    const sharp = pictures?.on && !(last && isSoftware()) ? Math.max(scale, pictureScale()) : scale
    shared.frame(g.width, g.height, sharp)
    mark(shared.canvas, 'step', step)
    mark(shared.canvas, 'scale', scale)
    mark(shared.canvas, 'sharp', sharp)
    const board = page && origins.get(page)
    const fields = covered ? [] : fieldsNow(origins)
    // (The fields as last drawn, flat, for checks from outside.)
    ;(shared.canvas as HTMLCanvasElement & { lensFields?: Field[] }).lensFields = fields
    mark(shared.canvas, 'screen', tone)
    const drawSurface = () => surface?.draw(g, {
      fields,
      origin: covered || !board ? { x: 0, y: 0, scale: 1 } : board,
      dpr: scale,
      amount,
      band,
      taps: isLite() ? LITE_SURFACE_FRINGE_TAPS : SURFACE_FRINGE_TAPS,
    })
    if (!surface || sharp === scale || !shared.lower(g.width, g.height, scale, drawSurface)) drawSurface()
    pictures?.draw(g, origins, { covered, band })
  }

  // How far a swiping line (Marquee) has moved, in its own px: read once a
  // frame (its swipe is a CSS animation of translate).
  const shifts = new Map<Element, number>()
  function shiftOf(swipe: Element | null): number {
    if (!swipe) return 0
    let shift = shifts.get(swipe)
    if (shift === undefined) {
      shift = parseFloat(getComputedStyle(swipe).translate) || 0
      shifts.set(swipe, shift)
    }
    return shift
  }

  // A swiping line's box takes the bend one bend for the whole line would
  // give it (its move, stretch and lean), so its clip covers the line as
  // the glass shows it; its pieces then bend relative to that. (Moving the
  // box without stretching it left the ends of a magnified line outside
  // it: the first letter was clipped.) In the block's own px, about its
  // centre (cx, cy).
  const liftOf = (whole: Mapping, item: Place, scale: number): Lift => ({ a: whole.xx, b: whole.xy, c: whole.yx, d: whole.yy, tx: (whole.cx - whole.midX) / scale, ty: (whole.cy - whole.midY) / scale, cx: item.x + item.w / 2, cy: item.y + item.h / 2 })
  // A piece's bend (`own`), as its own transform inside the lifted box: the
  // box's bend undone from it. (`unit`: where the piece sits flat, plus
  // `shift`, how far its swiping line has moved.)
  function lifted(own: Mapping, lift: Lift | null | undefined, scale: number, unit: Place, shift = 0): Six {
    if (!lift) return sixOf(own)
    const { a, b, c, d } = lift
    const det = a * d - b * c || 1
    // Linear part: the box's undone, then the piece's own.
    const l11 = (d * own.xx - c * own.xy) / det
    const l21 = (-b * own.xx + a * own.xy) / det
    const l12 = (d * own.yx - c * own.yy) / det
    const l22 = (-b * own.yx + a * own.yy) / det
    // Its shift: where its centre must land, seen from inside the box.
    const dx = unit.x + shift + unit.w / 2 - lift.cx
    const dy = unit.y + unit.h / 2 - lift.cy
    const vx = dx + (own.cx - own.midX) / scale - lift.tx
    const vy = dy + (own.cy - own.midY) / scale - lift.ty
    const x = (d * vx - c * vy) / det - dx
    const y = (-b * vx + a * vy) / det - dy
    return [l11, l21, l12, l22, x, y]
  }

  // Whether a word of a carried block that is on the glass now lies
  // CARRY_SLIP px or more from where the glass shows it.
  function slipped(item: Item, g: Glass, origin: Origin, lift: Lift): boolean {
    const { scale } = origin
    for (const unit of item.units ?? []) {
      const left = origin.x + unit.x * scale
      const top = origin.y + unit.y * scale
      const w = unit.w * scale
      const h = unit.h * scale
      if (top > g.top + g.height || top + h < g.top || left > g.left + g.width || left + w < g.left) continue
      if (slipOf(lifted(mapping(g, left, top, w, h, item.amount, scale), lift, scale, unit), unit.at, unit.w, unit.h) * scale >= CARRY_SLIP) return true
    }
    return false
  }

  function writeUnit(unit: Unit, at: Six) {
    const css = cssOf(at)
    unit.at = at
    unit.written = true
    if (css === unit.key) return
    unit.key = css
    unit.el.style.transform = css
  }

  // While the glass holds still, swiping lines in pieces still move under
  // it: their pieces follow the curve as they go.
  function followSwipes(g: Glass, origins: Origins) {
    for (const item of items) {
      if (!item.swipes || !item.pieces || !item.units) continue
      const origin = origins.get(item.frame)
      if (!origin) continue
      const scale = origin.scale
      for (const unit of item.units) {
        if (!unit.swipe || !unit.written) continue
        const shift = shiftOf(unit.swipe)
        const own = mapping(g, origin.x + (unit.x + shift) * scale, origin.y + unit.y * scale, unit.w * scale, unit.h * scale, item.amount, scale)
        writeUnit(unit, lifted(own, item.lift, scale, unit, shift))
      }
    }
  }

  // A block's line art, measured again (what was written last is kept, so a
  // fresh measure doesn't draw it all anew).
  function bowsAgain(el: HTMLElement, last: Bow[] = []): Bow[] {
    return bowsIn(el).map(bow => {
      const was = last.find(({ svg, shapes }) => svg === bow.svg && shapes.length === bow.shapes.length)
      return was ? { ...bow, at: was.at } : bow
    })
  }

  // A text block's pieces, split now if they never were, each with its flat
  // place in the frame (keeping what the old ones had written).
  function measureUnits(el: HTMLElement, frame: Frame, old: Unit[] = []): Unit[] {
    // (units.ts notes the split, so the mutation observer lets it pass.)
    if (!el.hasAttribute('data-split')) splitUnits(el)
    const known = new Map(old.map(unit => [unit.el, unit]))
    const units = unitsOf(el).flatMap((unit): Unit[] => {
      const place = placeOf(unit, frame)
      if (!place) return []
      const was = known.get(unit)
      known.delete(unit)
      // (A piece of a swiping line (Marquee) is measured where it rests;
      // the swipe's shift is added as it moves.)
      const swipe = unit.closest('.marquee__text')
      return [{ el: unit, ...place, swipe: swipe && el.contains(swipe) ? swipe : null, key: was?.key ?? '', at: was?.at ?? FLAT, fringe: was?.fringe ?? '', written: Boolean(was?.written) }]
    })
    for (const gone of known.values()) if (gone.written) resetUnit(gone)
    return units
  }

  function resetUnit(unit: Unit) {
    unit.written = false
    unit.key = ''
    unit.at = FLAT
    unit.el.style.transform = ''
    if (unit.fringe) unit.el.style.removeProperty('--lens-fringe')
    unit.fringe = ''
  }

  function reset(item: Item) {
    if (item.units) for (const unit of item.units) if (unit.written) resetUnit(unit)
    item.written = false
    item.key = ''
    item.lift = null
    item.bows.forEach(flattenBow)
    item.filter = ''
    item.rim = false
    item.el.style.transform = ''
    item.el.style.filter = ''
    if (item.fringe) item.el.style.removeProperty('--lens-fringe')
    item.fringe = ''
    item.fringing = false
    item.el.removeAttribute('data-lensing')
    item.el.removeAttribute('data-rim')
    item.el.removeAttribute('data-pieces')
    item.pieces = false
  }

  // The colour fringe's band for now: weaker on the lite tier and on the
  // scrolling page (measured there from the visible viewport, inside the
  // safe area), none when off. Made again when any of that changes.
  function upkeepBand(): boolean {
    const page = root.dataset.mode === 'page'
    // (With the fringe off here there is no band to keep: no viewport reads,
    // which would force the last frame's writes through layout, and the
    // phone's URL bar coming and going rewrites nothing.)
    if (!EDGE_FRINGE || (page && !MOBILE_EDGE_FRINGE)) {
      const key = `${root.dataset.mode}:off`
      if (key === bandKey) return false
      bandKey = key
      band = null
      for (const item of items) item.key = ''
      return true
    }
    if (!geometry) return false
    const view = page ? window.visualViewport : null
    const rect = view ? { left: view.offsetLeft, top: view.offsetTop, width: view.width, height: view.height } : geometry
    const key = `${root.dataset.mode}:${isLite()}:${Math.round(rect.left)},${Math.round(rect.top)},${Math.round(rect.width)}x${Math.round(rect.height)}`
    if (key === bandKey) return false
    bandKey = key
    band = bandFor(geometry, root.dataset.mode ?? '').band
    // (Everything is written again for the new band.)
    for (const item of items) item.key = ''
    return true
  }

  // Where each frame's content starts now (and a signature of all of it:
  // when it hasn't changed since the last frame, nothing on the glass has moved).
  function originsNow(): { origins: Origins; signature: string } {
    const origins: Origins = new Map()
    let signature = ''
    for (const frame of frames) {
      // The board's world says where it is (camera.ts), so it is never
      // measured; any other frame is.
      let origin = frame.lensOrigin
      // A frame inside the world (the home plate): from the world's origin
      // and its own place in it, by layout (kept from the last measure).
      const inner = !origin && nested.get(frame)
      const host = inner && inner.host.lensOrigin
      if (host) origin = { x: host.x + inner.x * host.scale, y: host.y + inner.y * host.scale, scale: host.scale }
      if (!origin) {
        const box = frame.getBoundingClientRect()
        // A frame inside a zoomed one (a scrolling panel on the board) is
        // scaled with it.
        const scale = zoomOf(frame)
        origin = { x: box.left + (frame.clientLeft - frame.scrollLeft) * scale, y: box.top + (frame.clientTop - frame.scrollTop) * scale, scale }
      }
      origins.set(frame, origin)
      signature += `${origin.x.toFixed(1)},${origin.y.toFixed(1)},${origin.scale.toFixed(4)};`
    }
    return { origins, signature }
  }

  // A block's (or piece's) fringe written: text as --lens-fringe (index.css
  // composes it into text-shadow), only when it changed.
  function writeFringe(target: Fringed, css: string) {
    if (css === target.fringe) return
    target.fringe = css
    if (css) target.el.style.setProperty('--lens-fringe', css)
    else target.el.style.removeProperty('--lens-fringe')
  }

  // The fringe a block takes now: { text, drops } (CSS, '' for none), or
  // per piece when it is bent in pieces. Out of the band (with hysteresis:
  // FRINGE_LEAVE) it takes none.
  function fringeFor(item: Fringeable, m: Affine, w: number, h: number, scale: number, hidden: boolean | null): { text: string; drops: string } {
    if (!band || hidden || item.sharp) {
      item.fringing = false
      return { text: '', drops: '' }
    }
    const outline = outlineOf(m, w, h)
    // (Wholly off the glass: past the edge the band reads full, but nothing
    // there can be seen.)
    const g = geometry
    if (!g || outline.every(([x]) => x < g.left) || outline.every(([x]) => x > g.left + g.width) || outline.every(([, y]) => y < g.top) || outline.every(([, y]) => y > g.top + g.height)) {
      item.fringing = false
      return { text: '', drops: '' }
    }
    // (Wholly beyond the visible edge, under the rim: nothing shows either.)
    if (outline.every(([x, y]) => edgeFringe(band, x, y).past)) {
      item.fringing = false
      return { text: '', drops: '' }
    }
    const reach = outlineFringe(band, outline)
    const min = EDGE_FRINGE_MIN_PX * (item.fringing ? FRINGE_LEAVE : 1)
    if (Math.hypot(reach.dx, reach.dy) < min) {
      item.fringing = false
      return { text: '', drops: '' }
    }
    item.fringing = true
    const { dx, dy } = blockFringe(band, m, w, h)
    // Icons and boxes take drop-shadows (not where filters are off: "shape"
    // blocks and views); on the lite tier without their blur.
    if (item.shapes) return { text: '', drops: item.shape ? '' : fringeCss(band, dx, dy, scale, item.tone, true, !isLite(), min) }
    return { text: fringeCss(band, dx, dy, scale, item.tone, false, true, min), drops: '' }
  }

  // Under reduced motion the glass doesn't bend anything, but the fringe
  // stays, still: worked out where the blocks lie flat, once they have
  // settled after any scroll or resize.
  function renderStill() {
    if (!geometry) return
    const g = geometry
    const bandChanged = upkeepBand()
    const { origins, signature } = originsNow()
    const now = performance.now()
    // The screen (fields, grids and their fringe) is drawn flat, and follows
    // every scroll at once, so the fields never lag the content.
    const cover = dialog?.isConnected && !dialog.hasAttribute('data-flying') ? dialog : null
    upkeepTone(cover)
    if (shared && (signature !== lastOrigins || bandChanged || surface?.dirty)) {
      lastOrigins = signature
      paint(g, origins, Boolean(cover), 0)
      drawExtras(origins, cover)
    }
    if (signature !== staticAt && !bandChanged) {
      if (!staticMoved) staticMoved = now
      if (now - staticMoved < SETTLE_MS) return
    } else if (!bandChanged) return
    staticAt = signature
    staticMoved = 0
    for (const item of items) {
      const origin = origins.get(item.frame)
      if (!origin) continue
      const scale = origin.scale
      const w = item.w * scale
      const h = item.h * scale
      const left = origin.x + item.x * scale
      const top = origin.y + item.y * scale
      const flat = { cx: left + w / 2, cy: top + h / 2, xx: 1, xy: 0, yx: 0, yy: 1 }
      const { text, drops } = fringeFor(item, flat, w, h, scale, false)
      writeFringe(item, text)
      if (drops !== item.filter) {
        item.filter = drops
        item.el.style.filter = drops
      }
    }
  }

  // On the scrolling page, where the frames are is read first in each frame
  // (readEarly, a prioritized ticker callback), before GSAP's tweens write
  // anything: read after them, each frame's reads made the browser restyle
  // everything the tweens had touched, and then again for the bends written
  // here, every frame of every scroll (the biggest scripted cost of scrolling
  // on a phone). Not while the page is zoomed (pageZoom.ts tweens its
  // transform in the same frame), nor after a fresh measure; never on the
  // board, whose world says where it is (camera.ts).
  let early: ({ frames: Frame[] } & ReturnType<typeof originsNow>) | null = null
  function readEarly() {
    early = null
    if (dirty || !enabled || !geometry || root.dataset.mode !== 'page' || page?.lensScale !== undefined) return
    early = { frames, ...originsNow() }
  }

  function render() {
    const kept = early
    early = null
    const measured = dirty
    if (dirty) measure()
    else if (regeometry && geometry) {
      geometry = lensGeometry(glass.getBoundingClientRect()) as Glass
      lastOrigins = ''
    }
    regeometry = false
    // (Words changed where they stand: only theirs are read again.)
    for (const block of takeReworded()) {
      const item = measured ? undefined : items.find(({ el }) => el === block)
      if (!item) continue
      if (item.units) item.units = measureUnits(item.el, item.frame, item.units)
      item.key = ''
      lastOrigins = ''
    }
    if (!enabled) {
      renderStill()
      return
    }
    if (!geometry) return
    const g = geometry
    const bandChanged = upkeepBand()
    const found = !measured && kept?.frames === frames && page?.lensScale === undefined ? kept : originsNow()
    const origins = found.origins
    let signature = found.signature
    // A full-screen view (a dialog) covers everything else: blocks outside it
    // can't be seen, so they drop their filters until it closes (some
    // browsers would keep re-running them under the moving view).
    // (A certificate still flying in covers nothing yet.)
    const cover = dialog?.isConnected && !dialog.hasAttribute('data-flying') ? dialog : null
    signature += cover ? 'covered' : ''
    if (Boolean(cover) !== root.hasAttribute('data-covered')) root.toggleAttribute('data-covered', Boolean(cover))
    upkeepTone(cover)
    const now = performance.now()
    let changed = signature !== lastOrigins
    // (A reveal shows a rule: draw it on the next frame, moving or not. A
    // view's lines and boxes follow it every frame. The hairlines' fringe is
    // traced with them.)
    const viewing = Boolean(dialog?.isConnected)
    if ((changed || rulesDirty || bandChanged) && rules.length) drawRules(g, origins)
    else if (viewing && rules.length) drawRules(g, origins, true)
    if (viewing && boxes.length) drawBoxes(g)
    if (changed || bandChanged || rulesDirty) {
      drawExtras(origins, cover)
      drawLines(origins, cover)
    }
    rulesDirty = false
    if (changed) {
      movedAt = now
      settled = false
    } else if (!settled && now - movedAt >= SETTLE_MS) {
      // One exact pass once the glass has rested.
      settled = true
      changed = true
    }
    // How much of the rim's blur shows: on the board only; all of it at
    // rest, SOFTEN_MOVING of it while the glass moves.
    const softens = root.dataset.mode === 'board' ? (settled ? 1 : SOFTEN_MOVING) : 0
    const stepBefore = step
    // The GL layer's cost follows how moving runs (STEPS).
    if (shared) steps.sample(now, changed && !settled)
    const onPage = root.dataset.mode === 'page'
    // (At rest every block is exact. By finger, and on the scrolling page,
    // words are carried while things move: CARRY_SLIP.)
    const byFinger = onPage || touchOnly()
    const calmNow = byFinger && pinnedCalm === true && !settled
    const carried = byFinger && pinnedCalm === null
    const carrying = carried && !settled
    let carriedSoFar = 0
    if (shared && (changed || bandChanged || step !== stepBefore || surface?.dirty || (pictures?.on && pictures.dirty))) paint(g, origins, Boolean(cover))
    const rest = `${softens}:${bandKey}`
    shifts.clear()
    if (!changed && rest === softWritten) {
      followSwipes(g, origins)
      return
    }
    softWritten = rest
    lastOrigins = signature
    for (const item of items) {
      const origin = origins.get(item.frame)
      if (!origin) continue
      const scale = origin.scale
      // (A frame may bend its blocks more gently: data-lens-amount, 0–1.)
      const amount = item.amount
      const left = origin.x + item.x * scale
      const top = origin.y + item.y * scale
      const w = item.w * scale
      const h = item.h * scale
      // Outside the glass (and its margin) nothing shows; leave it flat.
      if (top > g.top + g.height * (1 + MARGIN) || top + h < g.top - g.height * MARGIN || left > g.left + g.width * (1 + MARGIN) || left + w < g.left - g.width * MARGIN) {
        if (item.written) reset(item)
        continue
      }
      const whole = mapping(g, left, top, w, h, amount, scale)
      const { cx, cy } = whole
      const matrix = cssOf(sixOf(whole))
      const hidden = cover && !cover.contains(item.el)
      // A text block bends piece by piece where one bend for all of it would
      // stray from the glass by half a pixel or more (towards the rim, and
      // large on screen), so its lines arc with the glass.
      // (One not split yet waits for its idle moment or for rest, by finger:
      // splitting reads the layout, mid-drag.)
      const pieces = (!onPage || PAGE_PIECES) && !calmNow && Boolean(item.words) && (!carrying || Boolean(item.units)) && stray(g, left, top, w, h, whole) >= (item.pieces ? PIECES_LEAVE : PIECES_ENTER)
      if (pieces && !item.units) item.units = measureUnits(item.el, item.frame)

      // The rim softens: the blur starts a third of the way out.
      const fx = cx - g.cx
      const fy = cy - g.cy
      const d2 = Math.min(1, (fx * fx + fy * fy) / g.diag2)
      const edge = Math.min(1, Math.max(0, (d2 - 0.3) / 0.7))
      const blur = hidden || item.shape || !softens ? 0 : Math.round(SOFTEN * softens * edge * edge * (3 - 2 * edge) * 4) / 4

      // The colour fringe, live: where the block reaches the band. In pieces,
      // each piece takes its own (text only: pieces are words and letters).
      const { text, drops } = fringeFor(item, whole, w, h, scale, hidden)
      const perPiece = pieces && item.fringing && !item.shapes

      const key = `${matrix} ${blur} ${pieces ? (carrying ? 'carried' : 'pieces') : ''} ${perPiece ? 'fringed' : text} ${drops} ${item.bows.length && settled ? 'still' : ''}`
      if (key === item.key && !perPiece) {
        if (carrying && pieces) carriedSoFar += item.units?.length ?? 0
        continue
      }
      if (!item.written) item.el.setAttribute('data-lensing', '')
      item.written = true
      item.key = key
      const style = item.el.style
      const arriving = pieces && !item.pieces
      if (pieces !== Boolean(item.pieces)) {
        item.pieces = pieces
        item.el.toggleAttribute('data-pieces', pieces)
      }
      writeFringe(item, perPiece ? '' : text)
      if (pieces) {
        // (A swiping line clips its words to its box: the box takes the
        // whole line's bend, and its pieces bend from there. So does a
        // carried block's.)
        const lift = item.swipes || (carried && !item.traced) ? liftOf(whole, item, scale) : null
        style.transform = lift ? matrix : ''
        item.lift = lift
        // (Carried: nothing to write until its turn finds a word that has
        // slipped. A swiping line's words move on their own, and a block's
        // first bend in pieces is written at once.)
        let riding = false
        if (carrying && lift && !item.swipes) {
          const turn = carriedSoFar - carryFrom
          carriedSoFar += item.units?.length ?? 0
          riding = !arriving && (turn < 0 || turn >= CARRY_CHECKS || !slipped(item, g, origin, lift))
        }
        // Each piece its own bend; pieces off the glass stay flat.
        for (const unit of riding ? [] : item.units ?? []) {
          const shift = shiftOf(unit.swipe)
          const uLeft = origin.x + (unit.x + shift) * scale
          const uTop = origin.y + unit.y * scale
          const uw = unit.w * scale
          const uh = unit.h * scale
          if (uTop > g.top + g.height * (1 + MARGIN) || uTop + uh < g.top - g.height * MARGIN || uLeft > g.left + g.width * (1 + MARGIN) || uLeft + uw < g.left - g.width * MARGIN) {
            if (unit.written) resetUnit(unit)
            continue
          }
          const own = mapping(g, uLeft, uTop, uw, uh, amount, scale)
          writeUnit(unit, lifted(own, item.lift, scale, unit, shift))
          if (perPiece) {
            const f = edgeFringe(band, own.cx, own.cy)
            writeFringe(unit, fringeCss(band, f.dx, f.dy, scale, item.tone, false))
          } else writeFringe(unit, '')
        }
      } else {
        style.transform = matrix
        item.lift = null
        for (const bow of item.bows) drawBow(bow, g, whole, left, top, scale, settled ? BOW_SLIP_RESTING : BOW_SLIP, settled)
        if (item.units) for (const unit of item.units) if (unit.written) resetUnit(unit)
      }
      // (Filters work in the block's own px, before the frame's scale.)
      const own = [blur ? `blur(${round(blur / scale, 2)}px)` : '', drops].filter(Boolean).join(' ')
      if (own !== item.filter) {
        item.filter = own
        style.filter = own
      }
      const rim = Boolean(blur)
      if (rim !== item.rim) {
        item.rim = rim
        item.el.toggleAttribute('data-rim', rim)
      }
    }
    // (Whose turn it is next frame.)
    carryFrom = carryFrom + CARRY_CHECKS < carriedSoFar ? carryFrom + CARRY_CHECKS : 0
  }
  const invalidate = () => { dirty = true }
  // A screen that only changes height (a phone's address bar sliding in or
  // out) moves no block within its frame: the glass's size is read again,
  // without measuring everything. A new width lays the page out anew.
  let sizedFor = window.innerWidth
  let regeometry = false
  const onResize = () => {
    if (window.innerWidth !== sizedFor) {
      sizedFor = window.innerWidth
      invalidate()
    } else regeometry = true
  }
  window.addEventListener('resize', onResize)
  window.visualViewport?.addEventListener('resize', onResize)
  const resizes = new ResizeObserver(invalidate)
  resizes.observe(root)
  resizes.observe(document.documentElement)
  const watched = new WeakSet<Element>()
  function watch(el: Element) {
    if (watched.has(el)) return
    watched.add(el)
    resizes.observe(el)
  }
  // New blocks or views arriving mean measuring again; the lens's own layers
  // (the fields, rules and boxes it draws), the edge signposts (on the glass,
  // never bent by it: they come and go mid-drag, and each time everything
  // was measured again) and text changing inside a block don't (a block that
  // changes size is caught by the resize observer).
  const OWN = '.lens__fields, .lens__surface, .lens__line-fringe, .signposts'
  const own = (node: Node) => node.nodeType !== 1 || (node as Element).closest?.(OWN)
  const mutations = new MutationObserver(records => {
    // (Text split into pieces, by this lens or by an entrance or typing
    // effect: the block itself hasn't moved, and its pieces are measured
    // when the lens needs them. Measuring everything again mid-flight for
    // that once cost a frame each time an entrance typed in.)
    const split = takeFreshSplits()
    for (const record of records) {
      if ((record.target as Element).closest?.(OWN)) continue
      // (What changed inside something already gone moved nothing: its going
      // is a record of its own. Splitting text builds its letters in a scrap
      // element it then drops, and that once counted as a new block.)
      if (!record.target.isConnected) continue
      if (split.some(block => block.contains(record.target))) continue
      if ([...record.addedNodes, ...record.removedNodes].every(own)) continue
      invalidate()
      return
    }
  })
  mutations.observe(root, { childList: true, subtree: true })
  let rulesDirty = false
  const reveals = new MutationObserver(() => { rulesDirty = true })
  reveals.observe(root, { subtree: true, attributes: true, attributeFilter: ['data-shown'] })
  document.fonts?.ready.then(invalidate)
  // Anything that moves blocks around without resizing them (a panel
  // unfolding) asks for a fresh measure with this event.
  document.addEventListener('lens:measure', invalidate)
  gsap.ticker.add(readEarly, false, true)
  gsap.ticker.add(render)

  return {
    invalidate,
    setEnabled(next: boolean) {
      enabled = next
      lastOrigins = ''
      settled = true
      softWritten = null
      root.toggleAttribute('data-surface', Boolean(surface))
      for (const item of items) reset(item)
      // (Written again, still or live, on the next frame.)
      staticAt = ''
      bandKey = ''
    },
    /** The curved rules and pictures, on or off (on: the board, full quality). */
    setCurves(next: boolean) {
      next = Boolean(next) && Boolean(fields)
      if (next === curves) return
      curves = next
      root.toggleAttribute('data-rules', curves)
      pictures?.setOn(curves)
      dirty = true
      lastOrigins = ''
    },
    get moving() { return performance.now() - movedAt < 250 },
    destroy() {
      if (ahead) cancelIdle(ahead)
      gsap.ticker.remove(readEarly)
      gsap.ticker.remove(render)
      steps.stop()
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
      resizes.disconnect()
      document.removeEventListener('lens:measure', invalidate)
      window.removeEventListener('lens:prepare', prepare)
      mutations.disconnect()
      reveals.disconnect()
      for (const item of items) reset(item)
      for (const rule of rules) for (const edge of rule.edges) for (const path of [edge.path, edge.red, edge.blue]) path.remove()
      for (const box of boxes) box.path.remove()
      for (const extra of extras) if (extra.filter) extra.el.style.filter = ''
      for (const set of lineSets) set.group.remove()
      root.removeAttribute('data-rules')
      root.removeAttribute('data-surface')
      root.removeAttribute('data-covered')
      ruleGroup?.remove()
      pictures?.destroy()
      shared?.destroy()
      pictureCanvas?.removeEventListener('webglcontextlost', lost)
      pictureCanvas?.removeEventListener('webglcontextrestored', restored)
    },
  }
}
