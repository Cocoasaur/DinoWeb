import { bend } from './glass'

// Line art drawn as SVG (the origami dino and its leader lines:
// svg[data-lens-bow]) bowed by the glass, not only leaned. The block it sits
// in takes one bend for all of it, as every block does; here its shapes'
// points are moved, inside that bend, to where the glass really shows them,
// with more points along each straight edge so the edge bows. Only the shapes
// change: whatever turns, floats or steps out by a transform still does, and
// the shapes that take the pointer bow with the ones that are seen.

type Point = readonly [number, number]
/** The glass as lensGeometry gives it. */
type Glass = Parameters<typeof bend>[0]
/** A block's own bend: its flat middle, where that lands, and its x and y axes there (warp.ts mapping()). */
export interface Bent { midX: number; midY: number; cx: number; cy: number; xx: number; xy: number; yx: number; yy: number; amount: number }
interface Shape {
  el: SVGElement
  /** Its points as drawn, in the drawing's own units. */
  points: Point[]
  write: (points: Point[]) => void
  /** Traced only once the glass rests (data-bow="rest"): nobody sees it move. */
  waits: boolean
}
export interface Bow {
  svg: SVGSVGElement
  shapes: Shape[]
  /** Every shape's points where they were last written, in the drawing's units. */
  at: Point[][]
  /** The drawing's unit (its block's px), and where its 0, 0 is in its block. */
  unit: number
  x: number
  y: number
}

// Straight edges get a point about every this many units of the drawing.
const EDGE_STEP = 60
const SHAPES = 'polygon, path, circle, rect'

// A shape's geometry as it was drawn, kept from the first look at it: later
// looks find it bowed.
const drawn = new WeakMap<Element, Record<string, string>>()
function original(el: Element, names: string[]): string[] {
  let kept = drawn.get(el)
  if (!kept) drawn.set(el, (kept = Object.fromEntries(names.map(name => [name, el.getAttribute(name) ?? '']))))
  return names.map(name => kept[name])
}

const numbers = (text: string): number[] => (text.match(/-?[\d.]+/g) ?? []).map(Number)
const pairs = (list: number[]): Point[] => list.flatMap((value, index) => (index % 2 ? [] : [[value, list[index + 1]] as Point]))
const short = (value: number): number => Math.round(value * 100) / 100

// (Both sides of a shared edge are cut at the same places, whichever way
// round each shape runs, so no seam opens between two facets.)
function along(corners: Point[], closed: boolean): Point[] {
  const out: Point[] = []
  corners.forEach(([x, y], index) => {
    out.push([x, y])
    if (!closed && index === corners.length - 1) return
    const [nx, ny] = corners[(index + 1) % corners.length]
    const cuts = Math.ceil(Math.hypot(nx - x, ny - y) / EDGE_STEP)
    for (let cut = 1; cut < cuts; cut++) out.push([x + ((nx - x) * cut) / cuts, y + ((ny - y) * cut) / cuts])
  })
  return out
}

function shapeOf(el: SVGElement): Omit<Shape, 'waits'> | null {
  const line = (points: Point[]) => points.map(([x, y]) => `${short(x)},${short(y)}`)
  if (el.matches('polygon')) {
    const [points] = original(el, ['points'])
    return { el, points: along(pairs(numbers(points)), true), write: to => el.setAttribute('points', line(to).join(' ')) }
  }
  if (el.matches('path')) {
    // (Straight runs only.)
    const [d] = original(el, ['d'])
    if (/[^\sMLml\d.,-]/.test(d)) return null
    return { el, points: along(pairs(numbers(d)), false), write: to => el.setAttribute('d', `M${line(to).join('L')}`) }
  }
  // (Small round and square marks only move.)
  const names = el.matches('circle') ? ['cx', 'cy'] : ['x', 'y']
  const [x, y] = original(el, names).map(Number)
  return { el, points: [[x, y]], write: ([[toX, toY]]) => { el.setAttribute(names[0], String(short(toX))); el.setAttribute(names[1], String(short(toY))) } }
}

/** The drawings in a block, measured (layout reads). `at` finds where an element lies in the block. */
export function bowsIn(block: HTMLElement): Bow[] {
  return [...block.querySelectorAll<SVGSVGElement>('svg[data-lens-bow]')].flatMap((svg): Bow[] => {
    const view = svg.viewBox.baseVal
    // (An SVG has no offsets of its own: it fills its block, .plate__box.)
    const w = block.clientWidth
    const h = block.clientHeight
    if (!view?.width || !w || !h) return []
    const unit = Math.min(w / view.width, h / view.height)
    // (Every write has the browser paint the drawing again, which Firefox
    // takes its time over: while things move, only what shows is written.)
    const shapes = [...svg.querySelectorAll<SVGElement>(SHAPES)].flatMap((el): Shape[] => {
      const shape = el.closest('defs, [data-bow="none"]') ? null : shapeOf(el)
      return shape ? [{ ...shape, waits: Boolean(el.closest('[data-bow="rest"]')) }] : []
    })
    return [{ svg, shapes, at: [], unit, x: (w - view.width * unit) / 2 - view.x * unit, y: (h - view.height * unit) / 2 - view.y * unit }]
  })
}

/**
 * Bows a drawing: every point to where the glass shows it, as seen from
 * inside its block's own bend `m`. `left`, `top`: the block's flat corner on
 * screen, at `scale`. Nothing is written while no point is `slip` screen px
 * or more from where it was last put; and shapes that wait, only `resting`.
 */
export function drawBow(bow: Bow, g: Glass, m: Bent, left: number, top: number, scale: number, slip: number, resting: boolean): void {
  const det = m.xx * m.yy - m.xy * m.yx || 1
  const unit = bow.unit * scale
  const first = !bow.at.length
  let furthest = first ? Infinity : 0
  const next = bow.shapes.map((shape, at) => (shape.waits && !resting && !first ? bow.at[at] : shape.points.map(([ux, uy], index): Point => {
    const x = left + bow.x * scale + ux * unit
    const y = top + bow.y * scale + uy * unit
    const [bx, by] = bend(g, x, y, m.amount)
    const dx = bx - m.cx
    const dy = by - m.cy
    const to: Point = [
      ux + (m.midX + (m.yy * dx - m.yx * dy) / det - x) / unit,
      uy + (m.midY + (m.xx * dy - m.xy * dx) / det - y) / unit,
    ]
    const was = bow.at[at]?.[index]
    if (was) furthest = Math.max(furthest, Math.abs(was[0] - to[0]) * unit, Math.abs(was[1] - to[1]) * unit)
    return to
  })))
  if (furthest < slip) return
  bow.shapes.forEach((shape, at) => { if (next[at] !== bow.at[at]) shape.write(next[at]) })
  bow.at = next
}

/** Puts a drawing's shapes back as they were drawn. */
export function flattenBow(bow: Bow): void {
  if (!bow.at.length) return
  bow.at = []
  for (const { el } of bow.shapes) for (const [name, value] of Object.entries(drawn.get(el) ?? {})) el.setAttribute(name, value)
}
