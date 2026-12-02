import { PROJECTS } from './content/projects'
import { TRAINING, DOCUMENTS } from './content/experience'
import { SKILL_GROUPS, WORKFLOW_TOOLS } from './content/skills'
import portrait from './assets/images/profile/me.webp'

// What the site loads, and when. The loading screen holds until everything
// the portfolio shows is in: every picture and icon fetched and decoded, and
// the full-screen views' code, so nothing pops in after it lifts. Two
// exceptions: a thrifty connection (data saver, 2G) waits only for what the
// first screen needs, and past boot.js BOOT_CEILING_MS the screen opens
// anyway; either way the rest goes on loading in the background.

const unique = list => [...new Set(list.filter(Boolean))]

// What the first screen needs: on the board (a wide screen with a mouse) the
// camera can fly to any project at once, so each project's first
// screenshot. The scrolling page starts on the home plate: no pictures.
function essentials(board) {
  return board ? unique(PROJECTS.map(project => project.images[0])) : []
}

// Every picture and icon on the site, roughly in the order a visitor reaches them.
function everything(board) {
  return unique([
    ...essentials(board),
    ...PROJECTS.map(project => project.images[0]),
    portrait,
    ...[...SKILL_GROUPS.flatMap(group => group.skills), ...WORKFLOW_TOOLS].map(skill => skill.icon),
    ...TRAINING.map(item => item.image),
    ...PROJECTS.flatMap(project => project.images.slice(1)),
    ...DOCUMENTS.flatMap(doc => doc.images),
  ])
}

// How many pictures load at once behind the loading screen (nothing else
// competes for the line then).
const PRELOAD_PARALLEL = 6

// What has been fetched (or tried) already, so nothing is fetched twice.
const started = new Map()

// One image fetched and decoded (so drawing it later costs nothing).
function load(url, priority) {
  if (started.has(url)) return started.get(url)
  const loading = new Promise(resolve => {
    const img = new Image()
    img.decoding = 'async'
    if ('fetchPriority' in img) img.fetchPriority = priority
    img.onload = () => img.decode().catch(() => {}).then(resolve)
    img.onerror = resolve
    img.src = url
  })
  started.set(url, loading)
  return loading
}

// A list loaded `parallel` at a time, `each` called as each one lands.
async function pool(list, parallel, priority, each = () => {}) {
  const queue = [...list]
  const worker = async () => {
    while (queue.length) {
      await load(queue.shift(), priority)
      each()
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallel, queue.length) }, worker))
}

// (A truly idle moment, or at the latest two seconds on.)
const idle = () => new Promise(resolve => (window.requestIdleCallback ? window.requestIdleCallback(() => resolve(), { timeout: 2000 }) : setTimeout(resolve, 120)))
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

// A slow or data-saving connection waits for nothing but the code and fonts.
const thrifty = () => {
  const line = navigator.connection
  return Boolean(line && (line.saveData || /(^|-)2g$/.test(line.effectiveType || '')))
}

/**
 * Loads everything behind the loading screen (on a thrifty connection only
 * what the first screen needs), reporting `progress(0…1)` as it goes:
 * the stylesheet, the fonts, the views' code (`views`, import functions)
 * and every picture, fetched and decoded. Resolves when all of it is in.
 */
export async function preloadCritical({ board, progress = () => {}, views = [] }) {
  const lean = thrifty()
  const list = lean ? essentials(board) : everything(board)
  const code = lean ? [] : views
  const fonts = document.fonts?.ready ?? Promise.resolve()
  const total = list.length + code.length + 2
  let done = 0
  const step = () => progress(++done / total)
  await Promise.all([
    styles().then(step),
    fonts.then(step),
    ...code.map(view => view().catch(() => {}).then(step)),
    pool(list, PRELOAD_PARALLEL, 'high', step),
  ])
}

// The site's stylesheet, which loads alongside the first paint (vite.config.js:
// asyncStyles), applied.
function styles() {
  const pending = [...document.querySelectorAll('link[rel="preload"][as="style"]')]
  return Promise.all(pending.map(link => new Promise(resolve => {
    link.addEventListener('load', () => requestAnimationFrame(resolve), { once: true })
    link.addEventListener('error', resolve, { once: true })
    // (Already swapped in.)
    if ([...document.styleSheets].some(sheet => sheet.href === link.href)) resolve()
  })))
}

/**
 * After the loading screen: whatever is not in yet (a thrifty connection,
 * or the screen opened at its ceiling), in the background: the views' code,
 * then the pictures, two at a time, each when the main thread is idle.
 * Anything already loaded or on its way is not fetched again.
 */
export async function preloadRest({ board, views = [] }) {
  await Promise.all(views.map(view => view().catch(() => {})))
  const queue = everything(board).filter(url => !started.has(url))
  if (!queue.length) return
  // (Once the first entrances have played, so they keep the frame.)
  await wait(1500)
  const worker = async () => {
    while (queue.length) {
      await idle()
      await load(queue.shift(), 'low')
    }
  }
  await Promise.all([worker(), worker()])
}
