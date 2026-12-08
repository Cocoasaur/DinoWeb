import { useEffect, useRef, useState } from 'react'
import { lensGeometry, warpPoint } from '../lens/warp'
import { GITHUB_USER, cachedYear, dayText, fetchYear, isStale, storeYear, yearsOffered, type Year } from '../content/contributions'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS: [number, string][] = [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']]
// Narrower cells than this and the year splits into two half-years, one
// above the other (a phone), so nothing scrolls sideways under the board.
const MIN_CELL = 10
const MAX_CELL = 26

type Status = 'loading' | 'failed' | 'ready'
/** The canvas, with the version of its drawing the glass last took (pictures.ts). */
type CalendarCanvas = HTMLCanvasElement & { lensVersion?: number }

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (day: Date) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`

/** Week columns (Sunday first) covering `from`–`to`; days outside are null. */
function weeks(from: Date, to: Date): { month: string; days: (string | null)[] }[] {
  const cursor = new Date(from)
  cursor.setDate(cursor.getDate() - cursor.getDay())
  const columns: { month: string; days: (string | null)[] }[] = []
  while (cursor <= to) {
    const column = { month: '', days: [] as (string | null)[] }
    for (let row = 0; row < 7; row++) {
      const inside = cursor >= from && cursor <= to
      if (inside && (cursor.getDate() === 1 || (cursor.getTime() === from.getTime() && !columns.length))) column.month = MONTHS[cursor.getMonth()]
      column.days.push(inside ? iso(cursor) : null)
      cursor.setDate(cursor.getDate() + 1)
    }
    columns.push(column)
  }
  return columns
}

/** Where each band's cells lie on the canvas, for drawing and pointing. */
interface Band { top: number; left: number; columns: ReturnType<typeof weeks> }
interface Plan { bands: Band[]; cell: number; height: number; legend: number; font: number }

function plan(year: number, width: number, font: number, gutter: number): Plan {
  const whole = weeks(new Date(year, 0, 1), new Date(year, 11, 31))
  const split = (width - gutter) / whole.length < MIN_CELL
  const sets = split ? [weeks(new Date(year, 0, 1), new Date(year, 5, 30)), weeks(new Date(year, 6, 1), new Date(year, 11, 31))] : [whole]
  const most = Math.max(...sets.map(set => set.length))
  const cell = Math.min(MAX_CELL, (width - gutter) / most)
  const head = font * 1.7
  const between = font * 1.1
  let top = 0
  const bands = sets.map(columns => {
    const band = { top: top + head, left: gutter, columns }
    top += head + cell * 7 + between
    return band
  })
  const legend = top + font * 0.4
  return { bands, cell, height: legend + font * 1.6, legend, font }
}

/**
 * GitHub activity: JL's contribution calendar for a year, picked by tabs.
 * The calendar is one canvas the glass draws as a picture (like the home's
 * DINOWEB: Hero.tsx), so it curves with the CRT however many days it has.
 * Pointing at (or tapping) a day reads it out below. The data is fetched
 * and kept by content/contributions.ts.
 */
export default function Contributions() {
  const years = yearsOffered()
  const [year, setYear] = useState(years[0])
  const [data, setData] = useState<Record<number, Year>>({})
  const [status, setStatus] = useState<Record<number, Status>>({})
  const [retry, setRetry] = useState(0)
  const [pointed, setPointed] = useState<string | null>(null)
  const canvas = useRef<CalendarCanvas>(null)
  const layout = useRef<Plan | null>(null)
  // (What the lens last measured the canvas at: its size, year and data.)
  const measured = useRef('')
  // (The data as last rendered, for the fetch below to read without
  // starting again whenever it changes.)
  const known = useRef(data)
  useEffect(() => { known.current = data }, [data])

  // The year shown: from the cache at once; fetched (in an idle moment, so
  // the board never waits) when it isn't there, or is today's and old.
  useEffect(() => {
    const kept = known.current[year] ?? null
    const stored = kept ? null : cachedYear(year)
    if (stored) setData(all => ({ ...all, [year]: stored }))
    const held = kept ?? stored
    if (held && !isStale(year, held)) {
      setStatus(all => ({ ...all, [year]: 'ready' }))
      return undefined
    }
    if (!held) setStatus(all => ({ ...all, [year]: 'loading' }))
    const abort = new AbortController()
    const run = () => {
      fetchYear(year, abort.signal).then(fresh => {
        storeYear(year, fresh)
        setData(all => ({ ...all, [year]: fresh }))
        setStatus(all => ({ ...all, [year]: 'ready' }))
      }, () => {
        if (abort.signal.aborted) return
        // (A failed refresh keeps the copy it has.)
        setStatus(all => ({ ...all, [year]: known.current[year] ? 'ready' : 'failed' }))
      })
    }
    const idle = window.requestIdleCallback ?? ((callback: () => void) => window.setTimeout(callback, 50))
    const cancelIdle = window.cancelIdleCallback ?? window.clearTimeout
    const id = idle(run, { timeout: 2000 })
    return () => {
      cancelIdle(id)
      abort.abort()
    }
  }, [year, retry])

  const shown = data[year]
  const state = status[year] ?? 'loading'

  // The calendar, drawn again when the year, its data, the day pointed at
  // or the width changes.
  useEffect(() => {
    const el = canvas.current
    if (!el) return undefined
    let width = 0
    const draw = () => {
      width = el.clientWidth
      if (!width) return
      const style = getComputedStyle(el)
      const context = el.getContext('2d')
      if (!context) return
      const font = parseFloat(style.fontSize)
      context.font = `${style.fontWeight} ${font}px ${style.fontFamily}`
      const gutter = context.measureText('Wed').width + font * 0.9
      const p = plan(year, width, font, gutter)
      layout.current = p
      el.style.height = `${p.height}px`
      const scale = Math.min(window.devicePixelRatio || 1, 2)
      el.width = Math.round(width * scale)
      el.height = Math.round(p.height * scale)
      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.clearRect(0, 0, width, p.height)
      context.font = `${style.fontWeight} ${font}px ${style.fontFamily}`
      context.textBaseline = 'alphabetic'
      const ink = colour(el, style.getPropertyValue('--ink'))
      // (The labels in full ink, and each level a solid colour of its own,
      // sections.css --gh-0…4: an empty day lighter than the field, busier
      // days darker, so none of it melts into the field behind.)
      const square = p.cell * 0.8
      const levels = [0, 1, 2, 3, 4].map(lvl => rgba(colour(el, style.getPropertyValue(`--gh-${lvl}`) || (lvl ? style.getPropertyValue('--accent') : style.getPropertyValue('--line'))), 1))
      const fill = (lvl: number) => levels[lvl]
      for (const band of p.bands) {
        context.fillStyle = rgba(ink, 1)
        band.columns.forEach((column, c) => {
          if (column.month) context.fillText(column.month, band.left + c * p.cell, band.top - font * 0.6)
        })
        for (const [row, name] of WEEKDAYS) context.fillText(name, 0, band.top + row * p.cell + square * 0.5 + font * 0.35)
        band.columns.forEach((column, c) => column.days.forEach((date, row) => {
          if (!date) return
          const x = band.left + c * p.cell
          const y = band.top + row * p.cell
          context.fillStyle = fill(shown?.days.get(date)?.level ?? 0)
          context.fillRect(x, y, square, square)
          if (date === pointed) {
            // (Two rings, ink outside and cream inside, so the outline shows
            // on the darkest day and the lightest alike.)
            const line = Math.max(1, p.cell * 0.08)
            context.lineWidth = line
            context.strokeStyle = rgba(ink, 1)
            context.strokeRect(x - line, y - line, square + line * 2, square + line * 2)
            context.strokeStyle = levels[0]
            context.strokeRect(x, y, square, square)
          }
        }))
      }
      // The legend, under the last band's right end.
      const right = p.bands[0].left + Math.max(...p.bands.map(band => band.columns.length)) * p.cell - (p.cell - square)
      const swatch = Math.min(square, font)
      const y = p.legend
      context.fillStyle = rgba(ink, 1)
      context.textAlign = 'right'
      context.fillText('more', right, y + swatch * 0.5 + font * 0.35)
      let x = right - context.measureText('more').width - font * 0.5 - swatch
      for (let lvl = 4; lvl >= 0; lvl--) {
        context.fillStyle = fill(lvl)
        context.fillRect(x, y, swatch, swatch)
        x -= swatch * 1.3
      }
      context.fillStyle = rgba(ink, 1)
      context.fillText('less', x + swatch * 1.3 - font * 0.5, y + swatch * 0.5 + font * 0.35)
      context.textAlign = 'left'
      // (The glass takes it again only when this version moves on. A new
      // size, year or data is measured again (the header above may have
      // wrapped); otherwise, as a pointed-at day is outlined, only drawn.)
      el.lensVersion = (el.lensVersion || 0) + 1
      const drawing = `${el.width}x${el.height}:${year}:${shown?.fetchedAt ?? '-'}`
      document.dispatchEvent(new Event(drawing === measured.current ? 'lens:repaint' : 'lens:measure'))
      measured.current = drawing
    }
    draw()
    let alive = true
    document.fonts?.ready.then(() => { if (alive) draw() })
    const sizes = new ResizeObserver(() => { if (el.clientWidth !== width) draw() })
    sizes.observe(el)
    return () => {
      alive = false
      sizes.disconnect()
    }
  }, [year, shown, pointed])

  // The day under a point of the screen. The glass shows the canvas bent
  // (its DOM copy stays flat and unseen), so the point is first taken back
  // through the barrel to the page point it shows (glass.js warpPoint, what
  // the picture shader does), then found on the flat canvas.
  const dayAt = (clientX: number, clientY: number): string | null => {
    const p = layout.current
    const el = canvas.current
    if (!p || !el) return null
    let x = clientX
    let y = clientY
    const lens = el.closest<HTMLElement>('.lens')
    const glass = lens?.querySelector<HTMLElement>('.lens__glass')
    if (lens?.hasAttribute('data-pictures') && glass) [x, y] = warpPoint(lensGeometry(glass.getBoundingClientRect()), x, y)
    const box = el.getBoundingClientRect()
    if (!box.width || !box.height) return null
    x = ((x - box.left) / box.width) * el.clientWidth
    y = ((y - box.top) / box.height) * p.height
    for (const band of p.bands) {
      const c = Math.floor((x - band.left) / p.cell)
      const row = Math.floor((y - band.top) / p.cell)
      if (row >= 0 && row < 7 && c >= 0 && c < band.columns.length) return band.columns[c].days[row]
    }
    return null
  }

  // The board leans after the pointer and glides on after it stops, moving
  // the calendar under a still pointer (no pointer events then): while the
  // pointer is over the section, each frame checks whether the calendar
  // has moved, and finds the day under the pointer again if it has.
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const follow = useRef(0)
  const point = (x: number, y: number) => {
    pointer.current = { x, y }
    setPointed(dayAt(x, y))
    if (follow.current) return
    let last = ''
    const tick = () => {
      const at = pointer.current
      const el = canvas.current
      if (!at || !el) {
        follow.current = 0
        return
      }
      const box = el.getBoundingClientRect()
      const key = `${box.left.toFixed(1)},${box.top.toFixed(1)},${box.width.toFixed(1)}`
      if (key !== last) {
        last = key
        setPointed(dayAt(at.x, at.y))
      }
      follow.current = requestAnimationFrame(tick)
    }
    follow.current = requestAnimationFrame(tick)
  }
  const unpoint = () => {
    pointer.current = null
    setPointed(null)
  }
  useEffect(() => () => cancelAnimationFrame(follow.current), [])

  const busiest = shown && [...shown.days].reduce<[string, number] | null>((best, [date, day]) => (day.count > (best?.[1] ?? 0) ? [date, day.count] : best), null)
  const readout = state === 'failed' && !shown
    ? null
    : !shown
      ? 'tuning…'
      : pointed
        ? dayText(shown.days.get(pointed)?.count ?? 0, pointed).toLowerCase()
        : busiest ? `peak — ${dayText(busiest[1], busiest[0]).toLowerCase()}` : `no contributions in ${year}`
  const total = shown ? `${shown.total.toLocaleString('en')} contribution${shown.total === 1 ? '' : 's'} in ${year}` : `— contributions in ${year}`
  const summary = shown
    ? `GitHub contributions calendar: ${total}${busiest ? `; the busiest day, ${dayText(busiest[1], busiest[0])}` : ''}.`
    : `GitHub contributions calendar for ${year}, not loaded.`

  return (
    <section id="contributions" className="gh" data-screen="git" data-cluster-key="contributions" data-cluster-name="Contributions" aria-labelledby="contributions-title"
      onPointerMove={event => { if (event.pointerType === 'mouse') point(event.clientX, event.clientY) }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') unpoint() }}
      onClick={event => { const day = dayAt(event.clientX, event.clientY); if (day) setPointed(day) }}
    >
      <p className="label" data-lens="words" data-r="scramble">[03] activity — github @{GITHUB_USER.toLowerCase()}</p>
      <h2 id="contributions-title" className="gh__title display" data-lens="words" data-r="chars">Contributions</h2>

      <div className="gh__head">
        <p className="gh__total" data-lens="" data-lens-whole="" aria-live="polite">{total}</p>
        <div className="gh__years" role="group" aria-label="Year">
          {years.map(y => (
            <button key={y} type="button" className="gh__year link label" data-lens="words" aria-pressed={y === year} onClick={() => { setYear(y); setPointed(null) }}>
              {y}
            </button>
          ))}
        </div>
      </div>

      <figure className="gh__calendar" role="img" aria-label={summary} data-state={state}>
        <span className="gh__fade" data-r="fade">
          <canvas
            ref={canvas}
            className="gh__canvas label"
            aria-hidden="true"
            data-bent=""
          />
        </span>
      </figure>

      <div className="gh__foot" data-rule="top">
        {/* (One line whose text changes, kept whole by the lens: React
            never swaps the children of a block the lens has split into
            words. The retry button comes and goes beside it.) */}
        <p className="gh__readout label" data-lens="" data-lens-whole="" aria-live="polite">
          {readout ?? 'no signal ·'}
          {readout === null && <> <button type="button" className="gh__retry link label" onClick={() => setRetry(n => n + 1)}>retry</button></>}
        </p>
        <a className="gh__profile link label" href={`https://github.com/${GITHUB_USER}`} target="_blank" rel="noreferrer" data-lens="words">
          <span>github.com/{GITHUB_USER.toLowerCase()}</span>
        </a>
      </div>
    </section>
  )
}

/** A CSS colour as [r, g, b, a] (a colour-mix comes back as color(srgb …)). */
function colour(el: HTMLElement, value: string): [number, number, number, number] {
  const before = el.style.color
  el.style.color = value.trim()
  const resolved = getComputedStyle(el).color
  el.style.color = before
  const srgb = resolved.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/)
  if (srgb) return [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255, srgb[4] ? Number(srgb[4]) : 1]
  const rgb = resolved.match(/rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)(?:,? \/? ?([\d.]+))?\)/)
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] ? Number(rgb[4]) : 1] : [128, 128, 128, 1]
}

const rgba = ([r, g, b, a]: [number, number, number, number], alpha: number) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a * alpha})`
