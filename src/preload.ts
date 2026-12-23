// What the site loads, and when. The loading screen holds for the code, the
// stylesheet and the fonts, and for every picture on the board (works'
// cards, portrait, toolkit icons, certificates: ~2 MB), fetched, decoded and
// made into the glass's textures (prepareGlass), so nothing on the board is
// ever seen arriving: a card showed black until its picture was drawn. Only
// what the full-screen views show (a project's other screens, the résumé's
// pages: ~4 MB more) and the views' code follow behind it. (Holding for
// those too kept a phone on a slow line waiting many seconds; boot.ts's
// ceiling still opens the site if anything stalls.) On a data saver or a
// 2G line the screen holds for the code alone, as before. The lists of
// pictures come with the later sections' content (content/pictures.ts).

// How many pictures load at once: behind the loading screen, and after it.
const PRELOAD_PARALLEL_BOOT = 6
const PRELOAD_PARALLEL = 4

// What has been fetched (or tried) already, so nothing is fetched twice.
const started = new Map<string, Promise<void>>()

// One image fetched and decoded (so drawing it later costs nothing).
function load(url: string, priority: 'high' | 'low' | 'auto'): Promise<void> {
  const already = started.get(url)
  if (already) return already
  const loading = new Promise<void>(resolve => {
    const img = new Image()
    img.decoding = 'async'
    if ('fetchPriority' in img) img.fetchPriority = priority
    // (Announced, so the lens makes its texture ahead: pictures.ts.)
    img.onload = () => img.decode().catch(() => {}).then(() => {
      window.dispatchEvent(new CustomEvent('picture:loaded', { detail: { url } }))
      resolve()
    })
    img.onerror = () => resolve()
    img.src = url
  })
  started.set(url, loading)
  return loading
}

// (A truly idle moment, or at the latest two seconds on.)
const idle = () => new Promise<void>(resolve => (window.requestIdleCallback ? window.requestIdleCallback(() => resolve(), { timeout: 2000 }) : setTimeout(resolve, 120)))
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

// A visitor who asked to save data, or on a 2G line: no pictures held for.
function frugal(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  return !!connection && (connection.saveData === true || /(^|-)2g$/.test(connection.effectiveType ?? ''))
}

/**
 * What the loading screen waits for: the stylesheet, the fonts and every
 * picture on the board, fetched and decoded, reporting `progress(0…1)` as
 * they land. (Their textures: prepareGlass, once every section is in.)
 */
export async function preloadCritical({ progress = () => {} }: { progress?: (fraction: number) => void } = {}): Promise<void> {
  const fonts = document.fonts?.ready ?? Promise.resolve()
  const pictures = frugal() ? [] : (await import('./content/pictures')).onBoard()
  const total = 2 + pictures.length
  let done = 0
  const step = () => progress(++done / total)
  const queue = [...pictures]
  const worker = async () => {
    while (queue.length) await load(queue.shift()!, 'auto').then(step)
  }
  await Promise.all([styles().then(step), fonts.then(step), ...Array.from({ length: PRELOAD_PARALLEL_BOOT }, worker)])
}

/** What `lens:prepare` carries: each listener adds what the screen waits for. */
export interface PrepareDetail {
  waits: Promise<void>[]
}

/**
 * The glass gets the board ready behind the loading screen: it makes the
 * textures of every picture on it that has loaded (pictures.ts) and splits
 * every text block into its bent pieces (warp.ts), each answering
 * `lens:prepare`. Resolves once all of it is done: ask once every section is
 * in. At once where nothing answers (no glass).
 */
export async function prepareGlass(): Promise<void> {
  const detail: PrepareDetail = { waits: [] }
  window.dispatchEvent(new CustomEvent('lens:prepare', { detail }))
  await Promise.all(detail.waits)
}

// The site's stylesheet, which loads alongside the first paint (vite.config.js:
// asyncStyles), applied.
function styles(): Promise<void[]> {
  const pending = [...document.querySelectorAll<HTMLLinkElement>('link[rel="preload"][as="style"]')]
  return Promise.all(pending.map(link => new Promise<void>(resolve => {
    link.addEventListener('load', () => requestAnimationFrame(() => resolve()), { once: true })
    link.addEventListener('error', () => resolve(), { once: true })
    // (Already swapped in.)
    if ([...document.styleSheets].some(sheet => sheet.href === link.href)) resolve()
  })))
}

/**
 * After the loading screen: the views' code, then every picture, a few at a
 * time, each when the main thread is idle, at low priority (a picture the
 * camera arrives at asks for itself at once). Anything already loaded or on
 * its way is not fetched again.
 */
export async function preloadRest({ views = [] }: { views?: (() => Promise<unknown>)[] } = {}): Promise<void> {
  // (Once the first entrances have started, so they keep the frame.)
  await wait(400)
  await Promise.all(views.map(view => view().catch(() => {})))
  const { everything } = await import('./content/pictures')
  const queue = everything().filter(url => !started.has(url))
  const worker = async () => {
    // (Taken before the wait: while one worker waits, another may take the
    // last, and it went on to ask the server for "undefined".)
    for (let url = queue.shift(); url; url = queue.shift()) {
      await idle()
      await load(url, 'low')
    }
  }
  await Promise.all(Array.from({ length: PRELOAD_PARALLEL }, worker))
}
