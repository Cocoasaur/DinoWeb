// JL's GitHub contribution calendar, a year at a time: fetched in the
// browser (the site is static, so it stays current with no rebuild), the
// way the cube portfolio did. Three sources in turn, each tried a few
// times, so one proxy's bad moment never empties the calendar:
//   1. a small JSON API (no proxy, no scraping),
//   2. GitHub's own calendar page through allorigins,
//   3. the same page through cors.eu.org.
// Each year is kept in localStorage: it paints at once on the next visit,
// the current year is checked again when its copy is older than
// REFRESH_MS, and past years (they no longer change) are never fetched
// again.

export const GITHUB_USER = 'Cocoasaur'

/** A year's contributions: the total, and each day's level (0–4) and count. */
export interface Year {
  total: number
  days: Map<string, { level: number; count: number }>
  fetchedAt: number
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const ATTEMPTS = 3
const RETRY_MS = 500
export const REFRESH_MS = 5 * 60 * 1000
const CACHE_KEY = `dinoweb.ghcontrib.v2.${GITHUB_USER}`
/** How many years the tabs offer, the current one first. */
export const YEARS = 4

export function yearsOffered(now = new Date()): number[] {
  return Array.from({ length: YEARS }, (_, at) => now.getFullYear() - at)
}

const level = (value: unknown) => (Number.isFinite(value) ? Math.min(Math.max(Math.round(value as number), 0), 4) : 0)

function ordinal(n: number): string {
  if (n >= 11 && n <= 13) return 'th'
  const r = n % 10
  return r === 1 ? 'st' : r === 2 ? 'nd' : r === 3 ? 'rd' : 'th'
}

/** "3 contributions on Mar 4th, 2026" / "No contributions on Mar 4th, 2026". */
export function dayText(count: number, date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const when = `${MONTHS[m - 1]} ${d}${ordinal(d)}, ${y}`
  return count === 0 ? `No contributions on ${when}` : `${count} contribution${count === 1 ? '' : 's'} on ${when}`
}

/**
 * GitHub's calendar page (github.com/users/<name>/contributions): each day
 * is a cell with its date, level and an id its tooltip names; the tooltip
 * holds the count ("3 contributions on March 4th." / "No contributions…").
 */
export function parseCalendar(html: string, year: number): Omit<Year, 'fetchedAt'> {
  const days: Year['days'] = new Map()
  const ids = new Map<string, string>()
  const cell = /<td\b[^>]*>/g
  for (let m = cell.exec(html); m; m = cell.exec(html)) {
    const tag = m[0]
    const date = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/)?.[1]
    if (!date || !date.startsWith(`${year}-`)) continue
    days.set(date, { level: level(Number(tag.match(/data-level="(\d)"/)?.[1])), count: 0 })
    const id = tag.match(/\bid="([^"]+)"/)?.[1]
    if (id) ids.set(id, date)
  }
  const tip = /<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g
  for (let m = tip.exec(html); m; m = tip.exec(html)) {
    const date = ids.get(m[1])
    const count = m[2].match(/^\s*(\d+)\s+contribution/)?.[1]
    if (date && count) days.get(date)!.count = Number(count)
  }
  const total = [...days.values()].reduce((sum, day) => sum + day.count, 0)
  const stated = html.replace(/\s+/g, ' ').match(/([\d,]+)\s+contributions?\s+in\s+(\d{4})/)
  return { total: stated && Number(stated[2]) === year ? Number(stated[1].replace(/,/g, '')) : total, days }
}

async function retried<T>(attempt: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  let last: unknown
  for (let at = 0; at < ATTEMPTS; at++) {
    if (signal?.aborted) throw signal.reason
    try {
      return await attempt()
    } catch (error) {
      last = error
      if (at < ATTEMPTS - 1) await new Promise(resolve => setTimeout(resolve, RETRY_MS))
    }
  }
  throw last
}

/** A year from the first source that answers; throws when none does. */
export async function fetchYear(year: number, signal?: AbortSignal): Promise<Year> {
  const page = `https://github.com/users/${GITHUB_USER}/contributions?from=${year}-01-01&to=${year}-12-31`
  const get = async (url: string) => {
    const response = await fetch(url, { cache: 'no-store', signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response
  }
  const fromPage = (html: unknown) => {
    if (typeof html !== 'string' || !html.includes('data-date=')) throw new Error('no calendar in the page')
    return parseCalendar(html, year)
  }
  const sources: (() => Promise<Omit<Year, 'fetchedAt'>>)[] = [
    async () => {
      const json = await (await get(`https://github-contributions-api.jogruber.de/v4/${GITHUB_USER}?y=${year}`)).json()
      if (!Array.isArray(json?.contributions)) throw new Error('unexpected API shape')
      const days: Year['days'] = new Map()
      let total = 0
      for (const day of json.contributions) {
        if (typeof day?.date !== 'string' || !day.date.startsWith(`${year}-`)) continue
        const count = Number.isFinite(day.count) ? day.count : 0
        days.set(day.date, { level: level(day.level), count })
        total += count
      }
      return { total, days }
    },
    async () => fromPage((await (await get(`https://api.allorigins.win/get?url=${encodeURIComponent(page)}`)).json())?.contents),
    async () => fromPage(await (await get(`https://cors.eu.org/${encodeURIComponent(page)}`)).text()),
  ]
  let last: unknown
  for (const source of sources) {
    try {
      return { ...(await retried(source, signal)), fetchedAt: Date.now() }
    } catch (error) {
      if (signal?.aborted) throw error
      last = error
    }
  }
  throw last
}

// ── The per-year cache (best effort: storage may be off or full) ──

type Stored = Record<string, { total: number; days: [string, number, number][]; fetchedAt: number }>

function readAll(): Stored {
  try {
    const all = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}')
    return all && typeof all === 'object' ? all : {}
  } catch {
    return {}
  }
}

export function cachedYear(year: number): Year | null {
  const entry = readAll()[year]
  if (!entry || !Array.isArray(entry.days)) return null
  return {
    total: Number.isFinite(entry.total) ? entry.total : 0,
    days: new Map(entry.days.map(([date, lvl, count]) => [date, { level: level(lvl), count: Number(count) || 0 }])),
    fetchedAt: Number.isFinite(entry.fetchedAt) ? entry.fetchedAt : 0,
  }
}

export function storeYear(year: number, data: Year): void {
  try {
    const kept = new Set(yearsOffered().map(String))
    // (Only the years the tabs offer: the cache never grows past them.)
    const all = Object.fromEntries(Object.entries(readAll()).filter(([key]) => kept.has(key)))
    all[year] = { total: data.total, days: [...data.days].map(([date, day]) => [date, day.level, day.count]), fetchedAt: data.fetchedAt }
    localStorage.setItem(CACHE_KEY, JSON.stringify(all))
  } catch {
    // (No storage: the calendar is fetched each visit instead.)
  }
}

/** Whether a cached year should be fetched again (only the current one is). */
export function isStale(year: number, data: Year, now = Date.now()): boolean {
  return year === new Date(now).getFullYear() && now - data.fetchedAt >= REFRESH_MS
}
