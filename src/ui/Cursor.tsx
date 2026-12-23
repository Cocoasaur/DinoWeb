import { useEffect, useRef, useState } from 'react'
import { CURSORS, type CursorKind } from './cursors'

const SCALE = 2 // screen px per cursor pixel
const DIP_LEAST = 90 // ms: a click dips the cursor by one of its pixels, at least this long (cursor.css)
// Each cursor as two paths of unit squares: the outline and the fill.
interface Shape { outline: string; fill: string; width: number; height: number; x: number; y: number }
const SHAPES = Object.fromEntries(Object.entries(CURSORS).map(([name, [rows, x, y]]) => {
  const paths: Record<string, string> = { B: '', W: '' }
  rows.forEach((row, top) => [...row].forEach((cell, left) => {
    if (cell in paths) paths[cell] += `M${left} ${top}h1v1h-1z`
  }))
  return [name, { outline: paths.B, fill: paths.W, width: Math.max(...rows.map(row => row.length)), height: rows.length, x, y }]
})) as Record<CursorKind, Shape>
const POINTER = 'a, button, [role="button"], summary, label, [data-cursor]'

// The cursor for what is under the pointer: the same rules as cursor.css.
function kindAt(target: EventTarget | null): CursorKind {
  const html = document.documentElement
  if (html.hasAttribute('data-flying')) return 'busy'
  if (html.hasAttribute('data-dragging')) return 'fist'
  const el = target instanceof Element ? target : null
  if ((html.hasAttribute('data-overview') || html.hasAttribute('data-far')) && el?.closest('[data-cluster-key]')) return 'zoom'
  const pointer = el?.closest<HTMLElement>(POINTER)
  if (pointer) return pointer.dataset.cursor === 'drag' ? 'open' : 'hand'
  if (html.hasAttribute('data-board')) return 'open'
  return 'arrow'
}

/**
 * The cursor, drawn on the CRT rather than by the system: the 90s pixel set
 * at twice the size, inside the glass, so the scanlines reach it like
 * everything else, and the rim covers it at the edge. White with a black
 * outline over every section (cursor.css). Only with a mouse or trackpad;
 * elsewhere the system cursors (cursor.css) stay.
 */
export function Cursor() {
  const el = useRef<SVGSVGElement>(null)
  const last = useRef({ x: -100, y: -100 })
  const [enabled] = useState(() => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches)
  const [state, setState] = useState<{ kind: CursorKind; shown: boolean }>({ kind: 'arrow', shown: false })

  useEffect(() => {
    if (!enabled) return undefined
    const html = document.documentElement
    html.setAttribute('data-dom-cursor', '')
    let target: EventTarget | null = null
    let current: { kind: CursorKind; shown: boolean } = { kind: 'arrow', shown: false }
    const update = (patch: Partial<typeof current>) => {
      const next = { ...current, ...patch }
      if (next.kind === current.kind && next.shown === current.shown) return
      current = next
      setState(next)
    }
    // Placed once per frame, however many pointer events arrive in it.
    let frame = 0
    const draw = () => {
      frame = 0
      const shape = SHAPES[current.kind]
      const { x, y } = last.current
      if (el.current) el.current.style.transform = `translate3d(${x - shape.x * SCALE}px, ${y - shape.y * SCALE}px, 0)`
    }
    const place = () => { if (!frame) frame = requestAnimationFrame(draw) }
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        update({ shown: false })
        return
      }
      last.current = { x: event.clientX, y: event.clientY }
      place()
      if (!current.shown) update({ shown: true })
    }
    const over = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      target = event.target
      update({ kind: kindAt(target), shown: true })
    }
    const out = (event: PointerEvent) => {
      if (!event.relatedTarget) update({ shown: false })
    }
    // Pressed, it dips. (On the element itself: no render for a press.)
    let pressedAt = 0
    let lift = 0
    const press = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      window.clearTimeout(lift)
      pressedAt = performance.now()
      el.current?.setAttribute('data-down', '')
    }
    const letGo = () => {
      window.clearTimeout(lift)
      lift = window.setTimeout(() => el.current?.removeAttribute('data-down'), Math.max(0, DIP_LEAST - (performance.now() - pressedAt)))
    }
    const states = new MutationObserver(() => update({ kind: kindAt(target) }))
    states.observe(html, { attributes: true, attributeFilter: ['data-flying', 'data-dragging', 'data-overview', 'data-far', 'data-board'] })
    window.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('pointerover', over, { passive: true })
    document.addEventListener('pointerout', out, { passive: true })
    window.addEventListener('pointerdown', press, { passive: true })
    window.addEventListener('pointerup', letGo, { passive: true })
    window.addEventListener('pointercancel', letGo, { passive: true })
    return () => {
      window.clearTimeout(lift)
      window.removeEventListener('pointerdown', press)
      window.removeEventListener('pointerup', letGo)
      window.removeEventListener('pointercancel', letGo)
      cancelAnimationFrame(frame)
      html.removeAttribute('data-dom-cursor')
      states.disconnect()
      window.removeEventListener('pointermove', move)
      document.removeEventListener('pointerover', over)
      document.removeEventListener('pointerout', out)
    }
  }, [enabled])

  // A new shape has a new hotspot: re-place it where the pointer is.
  useEffect(() => {
    if (!el.current) return
    const shape = SHAPES[state.kind]
    el.current.style.transform = `translate3d(${last.current.x - shape.x * SCALE}px, ${last.current.y - shape.y * SCALE}px, 0)`
  }, [state.kind])

  if (!enabled) return null
  const shape = SHAPES[state.kind]
  return (
    <svg
      ref={el}
      className="cursor"
      data-kind={state.kind}
      data-shown={state.shown ? '' : undefined}
      width={shape.width * SCALE}
      height={shape.height * SCALE}
      viewBox={`0 0 ${shape.width} ${shape.height}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <path className="cursor__fill" d={shape.fill} />
      <path className="cursor__outline" d={shape.outline} />
    </svg>
  )
}
