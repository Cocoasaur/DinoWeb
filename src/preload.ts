// What the site loads, and when. The loading screen holds only for what the
// first screen needs: the code, the stylesheet and the fonts (home shows no
// pictures). Every picture and the full-screen views' code follow at once
// behind it, in the background, in the order a visitor reaches them; a
// picture the camera arrives at first loads then, and fades in on the glass.
// (Holding the screen for all of it, ~5 MB, kept a phone on a slow line
// waiting seconds for a home screen that needs none of it.) The list of
// pictures comes with the later sections' content (content/pictures.js).

// How many pictures load at once in the background.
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
    // (Announced, so the lens makes its texture ahead: pictures.js.)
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

/**
 * What the loading screen waits for: the stylesheet and the fonts,
 * reporting `progress(0…1)` as they land.
 */
export async function preloadCritical({ progress = () => {} }: { progress?: (fraction: number) => void } = {}): Promise<void> {
  const fonts = document.fonts?.ready ?? Promise.resolve()
  let done = 0
  const step = () => progress(++done / 2)
  await Promise.all([styles().then(step), fonts.then(step)])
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
    while (queue.length) {
      await idle()
      await load(queue.shift()!, 'low')
    }
  }
  await Promise.all(Array.from({ length: PRELOAD_PARALLEL }, worker))
}
