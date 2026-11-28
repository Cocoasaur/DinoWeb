import { PROJECTS } from './content/projects'
import { TRAINING, DOCUMENTS } from './content/experience'
import { SKILL_GROUPS, WORKFLOW_TOOLS } from './content/skills'
import portrait from './assets/images/profile/me.webp'

// What the site loads, and when. The loading screen holds for what the first
// screen and smooth motion need (critical); the moment it lifts, everything
// else loads in the background in the order a visitor is likely to reach it,
// so it is ready before they fly there.

const unique = list => [...new Set(list.filter(Boolean))]

// Board (a wide screen with a mouse): the camera can fly to any project at
// once, so each project's first screenshot is critical. The scrolling page
// starts on the home plate, which has no pictures.
function critical(board) {
  return board ? unique(PROJECTS.map(project => project.images[0])) : []
}

function rest(board) {
  return unique([
    ...(board ? [] : PROJECTS.map(project => project.images[0])),
    portrait,
    ...[...SKILL_GROUPS.flatMap(group => group.skills), ...WORKFLOW_TOOLS].map(skill => skill.icon),
    ...TRAINING.map(item => item.image),
    ...PROJECTS.flatMap(project => project.images.slice(1)),
    ...DOCUMENTS.flatMap(doc => doc.images),
  ]).filter(url => !critical(board).includes(url))
}

// One image fetched and decoded (so drawing it later costs nothing).
function load(url, priority) {
  return new Promise(resolve => {
    const img = new Image()
    img.decoding = 'async'
    if ('fetchPriority' in img) img.fetchPriority = priority
    img.onload = () => img.decode().catch(() => {}).then(resolve)
    img.onerror = resolve
    img.src = url
  })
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
 * Loads what the first screen needs, reporting `progress(0…1)` as it goes;
 * resolves when all of it is fetched and decoded.
 */
export async function preloadCritical({ board, progress = () => {} }) {
  const list = thrifty() ? [] : critical(board)
  const fonts = document.fonts?.ready ?? Promise.resolve()
  const total = list.length + 2
  let done = 0
  const step = () => progress(++done / total)
  await Promise.all([styles().then(step), fonts.then(step), ...list.map(url => load(url, 'high').then(step))])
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
 * Loads everything else in the background: the full-screen views' code,
 * then (after the first entrances) every image, two at a time, each when
 * the main thread is idle.
 */
export async function preloadRest({ board, views = [] }) {
  // The views' code first (small, and a click may want it any moment).
  await Promise.all(views.map(view => view().catch(() => {})))
  // The images once the first entrances have played, so they keep the frame.
  await wait(1500)
  const queue = rest(board)
  const worker = async () => {
    while (queue.length) {
      await idle()
      await load(queue.shift(), 'low')
    }
  }
  await Promise.all([worker(), worker()])
}
