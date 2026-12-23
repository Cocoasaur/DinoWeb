import { expect, test as base } from '@playwright/test'
import { stubFixtures } from './github-stub.js'
import { EDGE_FRINGE } from '../../src/lens/glass.js'

// Every visit waits for the loading screen to lift (the site mounts its
// sections one by one behind it) before a test looks around, except the
// tests about the loading screen itself.
const test = base.extend({
  ...stubFixtures,
  page: async ({ page }, provide, info) => {
    if (!/loading screen/.test(info.title)) {
      const goto = page.goto.bind(page)
      page.goto = async (url, options) => {
        const response = await goto(url, options)
        if (!/^about:/.test(url)) await page.waitForFunction(() => window.__booted || !window.__boot, null, { timeout: 15000 }).catch(() => { })
        return response
      }
    }
    await provide(page)
  },
})

// On phones and tablets the page scrolls inside the glass (lens.css), not
// the document: scroll it, and read where it is, wherever it scrolls.
// (In a page's own code: `(document.querySelector(SCROLLER) ?? document.scrollingElement)`.)
const SCROLLER = '.lens[data-mode="page"] > .lens__view'
const scrollPage = (page, top) => page.evaluate(([sel, y]) => (document.querySelector(sel) ?? document.scrollingElement).scrollTo({ top: y, behavior: 'instant' }), [SCROLLER, top])
const pageTop = page => page.evaluate(sel => (document.querySelector(sel) ?? document.scrollingElement).scrollTop, SCROLLER)

// Phones and tablets get the board too, moved by finger (camera.js), as a
// finger would: CDP touches. `bring` flies to an element's section by its
// key (1–8), then drags slowly (no fling) until the element sits in the
// middle of the glass; `tapOn` then taps it.
const touchOf = async page => {
  const cdp = await page.context().newCDPSession(page)
  return (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
}
async function touchDrag(page, dx, dy, { steps = 10, from, hold = 120 } = {}) {
  const touch = await touchOf(page)
  const { W, H } = await page.evaluate(() => ({ W: innerWidth, H: innerHeight }))
  const [x0, y0] = from ?? [W / 2 - dx / 2, H / 2 - dy / 2]
  await touch('touchStart', [[x0, y0]])
  for (let k = 1; k <= steps; k++) {
    await touch('touchMove', [[x0 + (dx * k) / steps, y0 + (dy * k) / steps]])
    await page.waitForTimeout(16)
  }
  // (Held still before it lifts: let go moving, the board would coast on.)
  await page.waitForTimeout(hold)
  await touch('touchEnd', [])
}
async function bring(page, locator, { fly = true } = {}) {
  const { W, H } = await page.evaluate(() => ({ W: innerWidth, H: innerHeight }))
  if (fly) {
    const n = await locator.evaluate(el => [...document.querySelectorAll('[data-cluster-key]')].indexOf(el.closest('[data-cluster-key]')))
    if (n >= 0) {
      await page.keyboard.press(String(n + 1))
      await expect(page.locator('html')).not.toHaveAttribute('data-flying', '', { timeout: 4000 })
      await page.waitForTimeout(1300)
    }
  }
  let last = null
  for (let i = 0; i < 12; i++) {
    const r = await locator.boundingBox()
    // (Not sideways while it is whole on screen across: a section is one
    // screen wide.)
    const across = r.x >= W * 0.04 && r.x + r.width <= W * 0.96
    const dx = across ? 0 : W / 2 - (r.x + r.width / 2)
    const dy = H / 2 - (r.y + r.height / 2)
    if (Math.abs(dx) < W * 0.3 && Math.abs(dy) < H * 0.3) break
    // (Up against the end of its section, as near the middle as it goes.)
    if (last && Math.abs(last.x - r.x) + Math.abs(last.y - r.y) < 2) break
    last = r
    await touchDrag(page, Math.max(-W * 0.9, Math.min(W * 0.9, dx)), Math.max(-H * 0.6, Math.min(H * 0.6, dy)))
    await page.waitForTimeout(500)
  }
  await page.waitForTimeout(300)
}
async function tapOn(page, locator) {
  await bring(page, locator)
  const r = await locator.boundingBox()
  await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2)
}
const PHONES = [{ width: 390, height: 844, name: 'phone' }, { width: 820, height: 1180, name: 'tablet' }]
const touchContext = (browser, size, more = {}) => browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: true, isMobile: true, ...more })

test.use({ serviceWorkers: 'block' })

// Headless browsers draw in software, which the site treats as a modest
// device (quality.js: the lite tier). These checks are for the full tier;
// the lite one has its own test, which says so.
test.beforeEach(async ({ page }, info) => {
  // (Moving the board by finger, a drag at a time, takes a while.)
  if (/^(phones?|tablet)\b/.test(info.title)) info.setTimeout(info.timeout * 3)
  if (info.title.startsWith('lite:')) return
  await page.addInitScript(() => { try { sessionStorage.setItem('lens-quality', 'full') } catch { /* private mode */ } })
})

const sizes = [{ width: 1440, height: 900 }, { width: 390, height: 844 }]
const SECTIONS = ['top', 'works', 'experience', 'contributions', 'about', 'certificates', 'craft', 'contact']

test('the page loads with its sections, navigation and no errors', async ({ page }) => {
  const errors = []
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', error => errors.push(String(error)))

  for (const viewport of sizes) {
    await page.setViewportSize(viewport)
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    await expect(page.locator('html')).toHaveAttribute('data-dinoweb-shell', '2')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('John Jessienel Arquesola')
    for (const id of SECTIONS) await expect(page.locator(`#${id}`)).toHaveCount(1)
    // Seven sections hang on the dino; on the board an eighth callout opens the whole board.
    await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link')).toHaveCount(8)
    // Nothing is printed in front of the glass (the edge signposts are on
    // it, under the rim, and only on demand), and no element gets added
    // (neon) outlines: the only shadows are the colour fringe's red and blue
    // pair, pushed opposite ways (glass.js edgeFringe), never a glow around it.
    await expect(page.locator('.hud')).toHaveCount(0)
    const outlines = await page.locator('[data-lens], .lens-unit').evaluateAll(blocks => blocks.flatMap(block => {
      const shadows = [...block.style.filter.matchAll(/drop-shadow\(rgba\((\d+), (\d+), (\d+), [\d.]+\) (-?[\d.e-]+)px (-?[\d.e-]+)px/g)]
      if (!shadows.length) return []
      const [red, blue] = shadows
      const pair = shadows.length === 2 && red[1] === '255' && Number(blue[3]) === 255 && Number(red[4]) === -Number(blue[4]) && Number(red[5]) === -Number(blue[5]) && (Number(red[4]) !== 0 || Number(red[5]) !== 0)
      return pair ? [] : [block.style.filter]
    }))
    expect(outlines).toEqual([])
    // Every letter of the wordmark ends up drawn, as type or as pixels.
    // The name has come in, letter by letter, and the screen is phosphor dark.
    await expect(page.locator('.hero__name')).toContainText('ARQUESOLA', { ignoreCase: true })
    await expect(page.locator('.lens')).toHaveAttribute('data-screen', 'grey')
    // The rim's window bulges like a CRT: inside at the middle of the top edge,
    // outside the same distance in from a corner.
    // (It is painted at the first quiet moment after load.)
    await expect(page.locator('.lens__rim')).toHaveAttribute('data-window', /M/, { timeout: 5000 })
    const window_ = await page.locator('.lens__rim').evaluate(rim => {
      const w = window.innerWidth
      const shape = new Path2D(rim.dataset.window)
      const context = document.createElement('canvas').getContext('2d')
      const inset = Math.max(16, w * 0.02)
      return { mid: context.isPointInPath(shape, w / 2, inset), corner: context.isPointInPath(shape, inset, inset) }
    })
    expect(window_).toEqual({ mid: true, corner: false })
    // And it is painted: the screen's corner is solid black on the rim canvas.
    await expect.poll(() => page.locator('.lens__rim').evaluate(rim => Array.from(rim.getContext('2d').getImageData(1, 1, 1, 1).data))).toEqual([0, 0, 0, 255])
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `sideways scroll at ${viewport.width}px`).toBeLessThanOrEqual(0)
  }
  expect(errors).toEqual([])
})

test('the glass (rim, vignette, scanlines) is one static canvas, with no film grain', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const rim = page.locator('.lens__rim')
  await expect(rim).toHaveCount(1)
  await expect(page.locator('.grain, .lens__vignette')).toHaveCount(0)
  await expect(rim).toHaveCSS('animation-name', 'none')
  // Mid-screen there is only faint texture (scanlines), and it never changes.
  const sample = () => rim.evaluate(canvas => {
    const context = canvas.getContext('2d')
    const { data } = context.getImageData(Math.round(canvas.width / 2), Math.round(canvas.height / 2), 40, 40)
    let max = 0
    let sum = 0
    for (let i = 3; i < data.length; i += 4) {
      max = Math.max(max, data[i])
      sum += data[i]
    }
    return { max, sum }
  })
  // (It is painted at the first quiet moment after load.)
  await expect.poll(async () => (await sample()).max, { timeout: 5000 }).toBeGreaterThan(0)
  const before = await sample()
  expect(before.max).toBeLessThan(80)
  await page.waitForTimeout(700)
  expect(await sample()).toEqual(before)
  // No film grain anywhere on the glass.
  await expect(page.locator('.lens__grain')).toHaveCount(0)
})

// The board's camera, as its world transform: translate(x, y) scale(z).
// Records, frame by frame, the camera's zoom and the screen static's level
// while something opens.
const watchOpen = page => page.evaluate(() => {
  window.__open = []
  window.__openDone = false
  const t0 = performance.now()
  const sample = () => {
    const z = Number(document.querySelector('.page').style.transform.match(/scale\(([\d.]+)\)/)?.[1] ?? 1)
    const level = Number(document.querySelector('.screen-static')?.style.opacity || 0)
    const flight = document.querySelector('[role="dialog"][data-flying]')
    window.__open.push({ t: performance.now() - t0, z, level, dialog: Boolean(document.querySelector('[role="dialog"]')), flying: Boolean(flight), lifted: document.querySelectorAll('[data-lifted]').length, rail: (rail => rail ? Number(getComputedStyle(rail).opacity) : 0)(document.querySelector('.tv__rail')) })
    // (Until the view has been up a moment, or 5 s.)
    const shown = window.__open.findIndex(frame => frame.dialog)
    if (performance.now() - t0 < 5000 && (shown < 0 || window.__open.length - shown < 20)) requestAnimationFrame(sample)
    else window.__openDone = true
  }
  requestAnimationFrame(sample)
})
// The picture zoomed in (past the board's usual 1:1) while the card's
// picture flew into the view (lifted off its card), and no static showed.
const expectZoomAndFlight = async page => {
  await page.waitForFunction(() => window.__openDone, null, { timeout: 7000 })
  const frames = await page.evaluate(() => window.__open)
  expect(Math.max(...frames.map(frame => frame.z))).toBeGreaterThan(1.3)
  expect(Math.max(...frames.map(frame => frame.level))).toBe(0)
  expect(frames.some(frame => frame.flying && frame.lifted === 1)).toBe(true)
  // The notes' scroll rail waits for the channel to come on: never the
  // moment the card is clicked, nor while the picture flies.
  expect(frames.filter(frame => frame.flying).every(frame => frame.rail === 0)).toBe(true)
}
// Waits until the board's camera has stopped moving.
const settled = page => page.waitForFunction(() => new Promise(resolve => {
  const read = () => document.querySelector('.page')?.style.transform
  const first = read()
  setTimeout(() => resolve(read() === first), 250)
}), null, { timeout: 8000, polling: 100 })
// Whether the lens's GL surface draws the fields and textures (not on a
// software renderer, nor where frames ran slow: then the sections keep their
// flat CSS colours and patterns).
const surfaceOn = page => page.locator('.lens').evaluate(el => el.hasAttribute('data-surface'))
const pose = page => page.locator('.page').evaluate(el => {
  const [x, y] = (el.style.transform.match(/-?[\d.]+(?=px)/g) ?? []).map(Number)
  return { x, y, z: Number(el.style.transform.match(/scale\(([\d.]+)\)/)?.[1] ?? 1) }
})

test('the lens bends blocks as ntch\'s glass does: the middle magnified, the rim drawn in and leaning', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(720, 450)
  await expect(page.locator('.plate__callout a').first()).toBeVisible()
  // ntch's barrel: the middle magnified by 1/FIT (1 + 0.7 · 0.25), and the
  // block farthest out clearly less so, leaning with the curve.
  await expect.poll(() => page.evaluate(() => {
    const H = window.innerHeight
    const W = window.innerWidth
    // (Not a block whose words carry the bend: it has none of its own.)
    const all = [...document.querySelectorAll('[data-lens], .lens-unit')].filter(el => !el.querySelector('.lens-unit')).map(el => {
      const box = el.getBoundingClientRect()
      const [, b, c, d] = (el.style.transform.match(/matrix\(([^)]+)\)/)?.[1] ?? '1,0,0,1').split(',').map(Number)
      return { mid: Math.hypot(box.left + box.width / 2 - W / 2, box.top + box.height / 2 - H / 2), box, y: Math.hypot(c, d), shear: Math.abs(b) + Math.abs(c), filter: el.style.filter }
    }).filter(({ box }) => box.top > 0 && box.bottom < H && box.left > 0 && box.right < W && box.width < W * 0.5 && box.height < H * 0.2)
    if (!all.length) return null
    const middle = all.reduce((best, block) => (block.mid < best.mid ? block : best))
    const far = all.reduce((best, block) => (block.mid > best.mid ? block : best))
    // (1.175 at the very middle; the nearest small block sits a little off it.)
    return { middle: middle.y > 1.08 && middle.y <= 1.18 && middle.y > far.y + 0.05, far: far.shear > 0.005 }
  })).toEqual({ middle: true, far: true })
  // No colour split over the page (the fringe is per block, in a thin band at
  // the edge, never a filter on the whole view).
  await expect(page.locator('.lens__view')).toHaveCSS('filter', 'none')
  // (No block is ever blurred: the rim's softening on content is off, warp.js SOFTEN.)
  await page.waitForTimeout(1500)
  expect(await page.locator('[data-lens], .lens-unit').evaluateAll(blocks => blocks.filter(block => /blur\(/.test(block.style.filter)).length)).toBe(0)
  expect(await page.locator('[data-lens], .lens-unit').evaluateAll(els => els.filter(el => /url\(/.test(el.style.filter)).length)).toBe(0)
})

test('the board: drag, wheel and Ctrl+wheel move the camera; links fly it', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('.lens')).toHaveAttribute('data-mode', 'board')
  await expect(page.locator('html')).toHaveAttribute('data-board', '')
  const start = await pose(page)

  // A long, slow drag moves the board with the pointer, onto the next
  // column, where it settles on that section (it rests only where a
  // section fills the screen).
  await page.mouse.move(1300, 600)
  await page.mouse.down()
  await page.mouse.move(200, 600, { steps: 40 })
  await page.waitForTimeout(150)
  await page.mouse.up()
  await expect.poll(async () => (await pose(page)).x).toBeLessThan(start.x - 400)

  // The wheel pans (down the tall section it settled on); Ctrl+wheel zooms.
  const before = await pose(page)
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 150)
  await expect.poll(async () => (await pose(page)).y).toBeLessThan(before.y - 300)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, 300)
  await page.keyboard.up('Control')
  await expect.poll(async () => (await pose(page)).z).toBeLessThan(0.8)

  // 0 flies home, where the dino's callouts fly to their sections.
  await page.keyboard.press('0')
  await expect(page.locator('.plate__specimen')).toBeInViewport()
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'About' }).click()
  await expect(page.locator('#about-title')).toBeInViewport()
  // M opens the overview, where every section is in view.
  await page.keyboard.press('m')
  await expect(page.locator('html')).toHaveAttribute('data-overview', '')
  await expect.poll(async () => (await pose(page)).z).toBeLessThan(0.4)
})

test('the board: the view leans towards the pointer, never past its section, and back', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(720, 450)
  // (Let fonts and images settle the layout first.)
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1800)
  const centre = await pose(page)
  // Towards the bottom-right corner: the board shifts the other way, but
  // only as far as the band the rim hides: the open board beside the
  // section never shows.
  const rim = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement)
    return { right: parseFloat(style.getPropertyValue('--glass-right')) || 0, bottom: parseFloat(style.getPropertyValue('--glass-bottom')) || 0 }
  })
  await page.mouse.move(1430, 890, { steps: 5 })
  await expect.poll(async () => centre.x - (await pose(page)).x, { timeout: 6000 }).toBeGreaterThan(5)
  await page.waitForTimeout(1500)
  const leaned = await pose(page)
  expect(centre.x - leaned.x).toBeLessThanOrEqual(Math.max(rim.right, 0.05 * 1440) + 2)
  expect(centre.y - leaned.y).toBeLessThanOrEqual(Math.max(rim.bottom, 0.05 * 900) + 2)
  // Back to the middle: the lean lets go. (Headless Chromium draws in
  // software, a few frames a second on this page, and the camera caps each
  // frame's step, so give it time.)
  await page.mouse.move(720, 450, { steps: 5 })
  await expect.poll(async () => Math.abs((await pose(page)).x - centre.x), { timeout: 8000 }).toBeLessThan(2)
})

test('the board: dragging breathes the view out; let go, it settles back onto its section and stays', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(900, 600)
  await page.waitForTimeout(900)
  await page.mouse.down()
  await page.mouse.move(650, 600, { steps: 15 })
  // Held mid-drag: zoomed out a little.
  await expect.poll(async () => (await pose(page)).z, { timeout: 2000 }).toBeLessThan(0.95)
  await page.mouse.up()
  // Let go: back in, and no easing onto a section afterwards. (Headless
  // browsers draw in software, a few frames a second under a full suite, and
  // the camera caps each frame's step: give it time.)
  await expect.poll(async () => (await pose(page)).z, { timeout: 5000 }).toBe(1)
  const camera = () => page.evaluate(() => {
    const [x, y] = (document.querySelector('.page').style.transform.match(/-?[\d.]+(?=px)/g) ?? []).map(Number)
    return { x, y }
  })
  // (The pointer is off-centre, so the lean eases back in first: slower
  // under a full suite's load.)
  await page.waitForTimeout(3000)
  const rested = await camera()
  await page.waitForTimeout(1200)
  const later = await camera()
  expect(Math.abs(later.x - rested.x)).toBeLessThan(2)
  expect(Math.abs(later.y - rested.y)).toBeLessThan(2)
  // A short drag (about 250px) doesn't leave the open board beside the
  // section on screen: it springs back onto the section (within the band
  // the rim hides).
  expect(Math.abs(rested.x)).toBeLessThan(0.05 * 1440 + 2)
})

test('the lens never leaves a stale bend on blocks in the middle of the glass', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const sections = page.getByRole('navigation', { name: 'Sections' })
  await sections.getByRole('link', { name: 'About' }).click()
  await page.waitForTimeout(1500)
  await page.mouse.move(1200, 700)
  await page.mouse.down()
  await page.mouse.move(250, 250, { steps: 25 })
  await page.mouse.up()
  await page.mouse.move(720, 450)
  // Small blocks near the middle are (nearly) flat: no leftover squash, lean or blur.
  await expect.poll(() => page.evaluate(() => {
    const W = innerWidth
    const H = innerHeight
    return [...document.querySelectorAll('[data-lens]')].filter(el => {
      const box = el.getBoundingClientRect()
      if (box.width > W * 0.4 || Math.abs(box.left + box.width / 2 - W / 2) > W * 0.12 || Math.abs(box.top + box.height / 2 - H / 2) > H * 0.12) return false
      const [a, b, c, d] = (el.style.transform.match(/matrix\(([^)]+)\)/)?.[1] ?? '1,0,0,1').split(',').map(Number)
      return Math.min(a, d) < 0.97 || Math.abs(b) + Math.abs(c) > 0.03 || /blur\(([1-9]|0\.[6-9])/.test(el.style.filter)
    }).length
  }), { timeout: 4000 }).toBe(0)
})

test('the board: works are bare pictures; one opens full screen as a channel', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('#works .work')).toHaveCount(8)
  await expect(page.locator('.panel')).toHaveCount(0)
  // (Keys steer the camera once the boot screen has gone.)
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.keyboard.press('2')
  // (Pointer in the middle, so the lean towards it is zero.)
  await page.mouse.move(720, 450)
  await page.waitForTimeout(2600)
  await settled(page)
  const before = await pose(page)
  await watchOpen(page)
  await page.getByRole('button', { name: 'Open Earth Arcade' }).click()
  // The CRT's picture zooms in on the card while its screenshot flies into
  // the album's picture, with no static…
  await expectZoomAndFlight(page)
  // …to the channel, covering the whole screen; landed, the album's own
  // picture shows where the flight ended.
  const dialog = page.getByRole('dialog', { name: 'Earth Arcade' })
  await expect(dialog).toBeVisible()
  await expect(dialog).not.toHaveAttribute('data-flying', '', { timeout: 4000 })
  await expect(dialog.locator('.tv__shot')).toHaveClass(/is-bent/)
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 1440, height: 900 })
  await expect(dialog.locator('.tv__title')).toHaveText('Earth Arcade', { timeout: 5000 })
  // What it is, the tools it was built with and what I did on it, beside
  // an album of its screenshots.
  await expect(dialog.locator('.tv__kicker')).toHaveText(/^Game development/)
  await expect(dialog.locator('.tv__summary')).toBeVisible()
  await expect(dialog.getByRole('link', { name: /repository/ })).toBeVisible()
  await expect(dialog.locator('.tv__stack')).toContainText('Godot Engine')
  await expect(dialog.locator('.tv__mine li')).toHaveCount(5)
  await expect(dialog.locator('.tv__team')).toHaveText('Team of 3 · 20 of 37 commits')
  // Once the notes are split into letters (to type out at the scroll box's
  // edge), they still read as words: the link is "repository", not
  // "r e p o s i t o r y".
  await expect(dialog.locator('.tv__links .type-char').first()).toBeAttached({ timeout: 10000 })
  await expect(dialog.getByRole('link', { name: 'repository' })).toBeVisible()
  expect(await dialog.locator('.tv__summary').ariaSnapshot()).toContain('Earth Arcade is a hackathon game')
  await expect(dialog.locator('.tv__thumb')).toHaveCount(5)
  await expect(dialog.locator('.tv__timecode, .tv__channels, .tv__bar, .tv__ghost, .tv__osd')).toHaveCount(0)
  // It drifts in depth with the pointer.
  await page.mouse.move(100, 100, { steps: 4 })
  await expect.poll(() => dialog.locator('.tv__media').evaluate(el => parseFloat(el.style.translate) || 0)).toBeGreaterThan(5)
  // → steps through its screenshots; a thumbnail jumps to one.
  await expect(dialog.locator('.tv__count')).toHaveText('01 / 05')
  await page.keyboard.press('ArrowRight')
  await expect(dialog.locator('.tv__count')).toHaveText('02 / 05')
  await dialog.locator('.tv__thumb').nth(3).click()
  await expect(dialog.locator('.tv__count')).toHaveText('04 / 05')
  await expect(dialog.locator('.tv__thumb').nth(3)).toHaveAttribute('aria-current', 'true')
  // The picture opens larger, alone on the screen; → still steps, Esc closes
  // it and leaves the channel on.
  await dialog.locator('.tv__screen').click()
  await expect(dialog.locator('.tv__lightbox')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(dialog.locator('.tv__lightbox .tv__count')).toHaveText('05 / 05')
  await page.keyboard.press('Escape')
  await expect(dialog.locator('.tv__lightbox')).toHaveCount(0)
  await expect(dialog).toBeVisible()
  // The channels either side, by name.
  await expect(dialog.locator('.tv__tuner')).toHaveText(['[↑]DinoWeb', '[↓]TIP Airlines'])
  // ↓ changes channel.
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('dialog', { name: 'TIP Airlines' })).toBeVisible()
  // Esc flies the screenshot back onto its card and goes back to the board,
  // which never moved.
  await page.keyboard.press('Escape')
  await expect(page.locator('.work[data-slug] [data-lifted]')).toHaveCount(1)
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
  await expect(page.locator('[data-lifted]')).toHaveCount(0)
  await page.mouse.move(720, 450)
  await expect.poll(async () => Math.abs((await pose(page)).x - before.x) + Math.abs((await pose(page)).y - before.y), { timeout: 8000 }).toBeLessThan(1)
})

test('a channel: the notes rail scrolls by click and drag; a screenshot flies out to enlarge and back', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('2')
  await page.waitForTimeout(2600)
  await page.getByRole('button', { name: 'Open Earth Arcade' }).click()
  const dialog = page.getByRole('dialog', { name: 'Earth Arcade' })
  // The rail comes on with the channel, once the notes have stepped in.
  await expect(dialog).toHaveAttribute('data-on', '', { timeout: 8000 })
  const scrolled = () => dialog.locator('.tv__info').evaluate(box => box.scrollTop / Math.max(1, box.scrollHeight - box.clientHeight))
  if (await dialog.locator('.tv__notes').evaluate(el => el.hasAttribute('data-scrollable'))) {
    await expect(dialog.locator('.tv__rail')).toHaveCSS('pointer-events', 'auto')
    const rail = await dialog.locator('.tv__rail').boundingBox()
    // A press low on the track jumps there…
    await page.mouse.click(rail.x + rail.width / 2, rail.y + rail.height - 2)
    await expect.poll(scrolled).toBeGreaterThan(0.95)
    // …and dragging the knob up scrolls back to the top.
    const knob = await dialog.locator('.tv__knob').boundingBox()
    await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2)
    await page.mouse.down()
    await page.mouse.move(knob.x + knob.width / 2, rail.y - 40, { steps: 6 })
    await page.mouse.up()
    await expect.poll(scrolled).toBeLessThan(0.05)
  }
  // Enlarged: the screenshot flies out of the album (data-enlarging) as the
  // notes fade, lands, and flies back as they return.
  await dialog.locator('.tv__screen').click()
  await expect(dialog).toHaveAttribute('data-enlarging', '')
  await expect(dialog).not.toHaveAttribute('data-enlarging', '', { timeout: 4000 })
  await expect(dialog.locator('.tv__bigshot')).toBeVisible()
  await expect(dialog.locator('.tv__notes')).toHaveCSS('opacity', '0')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveAttribute('data-enlarging', '')
  await expect(dialog.locator('.tv__lightbox')).toHaveCount(0)
  await expect(dialog).not.toHaveAttribute('data-enlarging', '', { timeout: 4000 })
  await expect(dialog.locator('.tv__notes')).toHaveCSS('opacity', '1')
  await expect(dialog.locator('.tv__screen')).toBeVisible()
})

test('phones get the board, moved by finger, with their narrow layouts: a project opens full screen by a tap', async ({ browser }) => {
  const context = await touchContext(browser, PHONES[0])
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('.lens')).toHaveAttribute('data-mode', 'board')
  await expect(page.locator('.lens')).toHaveAttribute('data-layout', 'page')
  await tapOn(page, page.getByRole('button', { name: 'Open Quarto' }))
  const dialog = page.getByRole('dialog', { name: 'Quarto' })
  await expect(dialog.locator('.tv__summary')).toBeVisible()
  await expect(dialog.getByRole('link', { name: /live site/ })).toBeVisible()
  await dialog.getByRole('button', { name: /close/i }).tap()
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
  await context.close()
})

test('a desktop keeps the wide layouts, and reduced motion keeps the scrolling page', async ({ browser }) => {
  const desk = await browser.newContext({ viewport: sizes[0] })
  const page = await desk.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('.lens')).toHaveAttribute('data-mode', 'board')
  await expect(page.locator('.lens')).toHaveAttribute('data-layout', 'board')
  await desk.close()
  const still = await touchContext(browser, PHONES[0], { reducedMotion: 'reduce' })
  const phone = await still.newPage()
  await phone.goto('./')
  await expect(phone.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(phone.locator('.lens')).toHaveAttribute('data-mode', 'page')
  await expect(phone.locator('.lens')).toHaveAttribute('data-layout', 'page')
  await still.close()
})

test('every visit starts on the home screen, whatever the address says', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./#works')
  await expect(page.locator('html')).toHaveAttribute('data-board', '')
  await page.mouse.move(720, 450)
  await expect(page.locator('.plate__specimen')).toBeInViewport()
  await expect(page.locator('#works-title')).not.toBeInViewport()
  expect(await page.evaluate(() => window.location.hash)).toBe('')
  // Phones too: the page starts at the top.
  // (A fresh load: from the same page, a #hash would only scroll.)
  await page.goto('about:blank')
  await page.setViewportSize(sizes[1])
  await page.goto('./#contact')
  await page.waitForTimeout(800)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  expect(await pageTop(page)).toBe(0)
  await expect(page.locator('.plate__specimen')).toBeInViewport()
})

test('home\'s field notes are never sliced at the top while they come in', async ({ page }) => {
  // While a block's entrance mask is on, it reaches above the block's top
  // (the glass bends the first line up past it, near the top of the
  // screen): a mask too close above cut off "species · frontend developer"
  // until the entrance ended, first flush with the top, then (a share of a
  // short box) on a 1440 × 820 screen. Every frame of the entrance, every
  // word as the glass bends it stays below the mask's top (useReveals.ts
  // TOP_BLEED: 25% of the box and 3em above it).
  for (const viewport of [{ width: 1440, height: 820 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(viewport)
    await page.goto('./')
    await page.waitForFunction(() => document.querySelector('.plate__notes .lens-word'), null, { polling: 16 })
    const frames = await page.evaluate(() => new Promise(resolve => {
      const notes = document.querySelector('.plate__notes')
      const seen = []
      const t0 = performance.now()
      const sample = () => {
        if (notes.style.clipPath) {
          const box = notes.getBoundingClientRect()
          const em = parseFloat(getComputedStyle(notes).fontSize)
          const maskTop = box.top - box.height * 0.25 - em * 3
          const highest = Math.min(...[...notes.querySelectorAll('.lens-word')].map(w => w.getBoundingClientRect().top))
          seen.push({ maskTop, highest })
        }
        if (performance.now() - t0 < 6000) requestAnimationFrame(sample)
        else resolve(seen)
      }
      sample()
    }))
    expect(frames.length).toBeGreaterThan(0)
    for (const f of frames) expect(f.highest).toBeGreaterThan(f.maskTop)
  }
})

test('home is a field-guide plate: the dino is the menu', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const dino = page.locator('.plate__specimen svg.dino')
  await expect(dino).toBeVisible()
  await expect(dino.locator('.dino__facet')).toHaveCount(8)
  await expect(dino.locator('.dino__eye')).toHaveCount(2)
  // The dino is the biggest thing on the screen: most of its height.
  // (Once its entrance has assembled it.)
  await expect.poll(async () => (await dino.locator('.dino__body').boundingBox()).height, { timeout: 6000 }).toBeGreaterThan(900 * 0.6)
  // Once assembled, every facet is back in place and fully shown.
  await expect.poll(() => dino.locator('.dino__facet').evaluateAll(facets => facets.every(facet => {
    const style = getComputedStyle(facet)
    return Number(style.opacity) === 1 && !/translate\((?!0px, 0px)/.test(facet.style.transform)
  })), { timeout: 8000 }).toBe(true)
  // A clean plate: no crease pattern, and at rest no leader lines or pins
  // (one per callout, waiting to be pointed at).
  await expect(page.locator('.plate__crease')).toHaveCount(0)
  await expect(page.locator('.plate__leader')).toHaveCount(8)
  const shownLines = () => page.locator('.plate__callout-line').evaluateAll(lines => lines.filter(line => getComputedStyle(line).visibility === 'visible').length)
  expect(await shownLines()).toBe(0)
  // Pointing at a callout picks its facet out in the section's colour, and
  // draws in that callout's leader alone.
  await page.getByRole('link', { name: /Works/ }).first().hover()
  const body = dino.locator('.dino__facet[data-name="body"]')
  await expect(body).toHaveClass(/is-active/)
  await expect(body).toHaveCSS('fill', 'rgb(38, 81, 145)')
  await expect(page.locator('.plate__callout-line.is-active')).toHaveCSS('visibility', 'visible')
  expect(await shownLines()).toBe(1)
  // And clicking the facet itself flies there.
  await page.mouse.move(720, 450)
  await dino.locator('.dino__hit[data-name="body"]').click({ force: true })
  await expect(page.locator('#works-title')).toBeInViewport({ timeout: 4000 })
  // The eyes take the ink of whatever colour their facet shows: on
  // "everything" the face goes graphite and the crown deep green, and both
  // eyes turn light.
  // (The pointer parked on the dark rim, where nothing can slide under it
  // and take the hover from the focused callout.)
  await page.mouse.move(1436, 4)
  await page.keyboard.press('0')
  await settled(page)
  // (Focused: it sits at the edge of the magnified glass, where the board's
  // lean towards the pointer would carry it away from a hover.)
  const everything = page.getByRole('link', { name: /Everything/ })
  await everything.focus()
  await expect(dino.locator('.dino__eye').first()).toHaveCSS('fill', 'rgb(239, 236, 228)')
  await expect(dino.locator('.dino__eye').nth(1)).toHaveCSS('fill', 'rgb(239, 236, 228)')
  await everything.evaluate(el => el.blur())
  await expect(dino.locator('.dino__eye').first()).toHaveCSS('fill', 'rgb(43, 43, 43)')
  // The eighth callout opens the whole board.
  await page.getByRole('link', { name: /Everything/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-overview', '')
})

test('sections are fields of their own colour; no violet, no saturated red', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const tones = await page.locator('[data-cluster-key]').evaluateAll(sections => sections.map(section => section.dataset.screen))
  expect(tones).toEqual(['grey', 'blue', 'green', 'git', 'graphite', 'butter', 'rose', 'paper'])
  // On the board the fields are drawn (curved) by the lens's surface, one per
  // section in its own colour; each section's CSS colour steps aside.
  const canvas = page.locator('.lens__pictures')
  if (!(await surfaceOn(page))) {
    // (Without the surface each section is its own CSS colour.)
    await expect(page.locator('#works')).toHaveCSS('background-color', 'rgb(38, 81, 145)')
    return
  }
  await expect(canvas).toHaveAttribute('data-fields', 'grey blue green git graphite butter rose paper')
  await expect(page.locator('#works')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  // On the scrolling page too.
  await page.setViewportSize(sizes[1])
  await expect(page.locator('.lens')).toHaveAttribute('data-fields', '')
  await expect(page.locator('#works')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect.poll(() => canvas.evaluate(el => (el.lensFields ?? []).length)).toBeGreaterThan(0)
})

test('every section reads: ink, muted text and accents clear WCAG AA on their own colour', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const report = await page.evaluate(() => {
    const parse = value => {
      const probe = document.createElement('i')
      probe.style.color = value
      document.body.append(probe)
      const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number)
      probe.remove()
      return [r, g, b]
    }
    const lum = ([r, g, b]) => [r, g, b].map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
    return [...document.querySelectorAll('[data-cluster-key]')].map(section => {
      const style = getComputedStyle(section)
      const surface = parse(style.getPropertyValue('--surface'))
      return { tone: section.dataset.screen, ink: ratio(surface, parse(style.getPropertyValue('--ink'))), muted: ratio(surface, parse(style.getPropertyValue('--muted'))), accent: ratio(surface, parse(style.getPropertyValue('--accent'))) }
    })
  })
  for (const { tone, ink, muted, accent } of report) {
    expect(ink, `${tone} ink`).toBeGreaterThanOrEqual(4.5)
    expect(muted, `${tone} muted`).toBeGreaterThanOrEqual(4.5)
    expect(accent, `${tone} accent`).toBeGreaterThanOrEqual(4.5)
  }
})

test('each section carries its own texture on the glass, and the open screen takes it', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  // Drawn by the lens's surface (an even grid of each section's own mark,
  // curved with the glass), so the flat fallback patterns stand aside;
  // without it, the flat ones fill each section.
  const gl = await surfaceOn(page)
  const fallback = await page.evaluate(() => [...document.querySelectorAll('[data-cluster-key]:not(#top)')].map(section => {
    const before = getComputedStyle(section, '::before')
    return { content: before.content, mask: before.maskImage || before.webkitMaskImage }
  }))
  for (const { content, mask } of fallback) {
    if (gl) expect(content).toBe('none')
    else expect(mask).toMatch(/url\("data:image\/svg\+xml/)
  }
  if (!gl) return
  // The open screen takes the colour and the texture of the section in the
  // middle, and its own at night (zoomed out).
  const canvas = page.locator('.lens__pictures')
  await page.mouse.move(720, 450)
  await page.keyboard.press('2')
  await expect(canvas).toHaveAttribute('data-screen', 'blue:1', { timeout: 4000 })
  await page.keyboard.press('m')
  await expect(canvas).toHaveAttribute('data-screen', 'night:1', { timeout: 4000 })
  // Every section kept its place on the board.
  expect(await page.locator('#craft').evaluate(el => getComputedStyle(el).position)).toBe('absolute')
})

test('the cursor is drawn on the CRT: twice the size, white with a black outline in every section', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const cursor = page.locator('svg.cursor')
  // The system cursor is hidden; the drawn one follows the pointer.
  await expect.poll(() => page.locator('html').evaluate(el => getComputedStyle(el).cursor)).toBe('none')
  await page.mouse.move(300, 820)
  await expect(cursor).toHaveAttribute('data-shown', '')
  expect((await cursor.boundingBox()).width).toBeGreaterThanOrEqual(24)
  await expect(cursor).toHaveAttribute('data-kind', 'open')
  await expect(cursor.locator('.cursor__fill')).toHaveCSS('fill', 'rgb(255, 255, 255)')
  await expect(cursor.locator('.cursor__outline')).toHaveCSS('fill', 'rgb(0, 0, 0)')
  // It is inside the glass, so the scanlines and the rim reach it.
  expect(await cursor.evaluate(el => Boolean(el.closest('.lens__view')))).toBe(true)
  // A link: the hand.
  await page.getByRole('link', { name: /About/ }).first().hover()
  await expect(cursor).toHaveAttribute('data-kind', 'hand')
  // Over the Works field it keeps the same colours.
  await page.getByRole('link', { name: /Works/ }).first().click()
  await expect(page.locator('#works-title')).toBeInViewport({ timeout: 4000 })
  await page.mouse.move(700, 200)
  await page.mouse.move(720, 210)
  await expect(cursor.locator('.cursor__fill')).toHaveCSS('fill', 'rgb(255, 255, 255)')
  await expect(cursor.locator('.cursor__outline')).toHaveCSS('fill', 'rgb(0, 0, 0)')
  expect(await cursor.getAttribute('data-screen')).toBeNull()
  // Dragging: the fist.
  await page.mouse.down()
  await page.mouse.move(500, 300, { steps: 8 })
  await expect(cursor).toHaveAttribute('data-kind', 'fist')
  await page.mouse.up()
  // Phones keep no drawn cursor.
  const phone = await page.context().browser().newPage({ viewport: sizes[1], hasTouch: true, isMobile: true })
  await phone.goto(page.url())
  await expect(phone.locator('svg.cursor')).toHaveCount(0)
  await phone.close()
})

test('zoomed out, the glass goes dark between the fields and the fisheye stays', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(720, 450)
  await expect(page.locator('.lens')).toHaveAttribute('data-screen', 'grey')
  await page.keyboard.down('Control')
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 400)
  await page.keyboard.up('Control')
  await expect(page.locator('.lens')).toHaveAttribute('data-screen', 'night')
  // Blocks out towards the rim are still bent.
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('[data-lens]')].some(el => {
    const m = el.style.transform.match(/matrix\(([^)]+)\)/)
    if (!m) return false
    const [a, b, c, d] = m[1].split(',').map(Number)
    return Math.abs(a - 1) > 0.02 || Math.abs(d - 1) > 0.02 || Math.abs(b) + Math.abs(c) > 0.01
  }))).toBe(true)
  // Back in, the section's own colour returns.
  await page.keyboard.press('0')
  await expect(page.locator('.lens')).toHaveAttribute('data-screen', 'grey', { timeout: 4000 })
})

test('nothing on the board stays hidden: every entrance plays where it is seen', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(720, 450)
  for (const key of ['1', '2', '3', '4', '5', '6', '7', '8']) {
    await page.keyboard.press(key)
    await page.waitForTimeout(1200)
    // (Within a few seconds of arriving, however busy the machine.)
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('[data-r]:not([data-shown])')].filter(el => {
      const box = el.getBoundingClientRect()
      return box.width && box.bottom > innerHeight * 0.1 && box.top < innerHeight * 0.85 && box.right > 0 && box.left < innerWidth
    }).map(el => el.className || el.tagName)), { message: `cluster ${key}`, timeout: 4000 }).toEqual([])
  }
  // The certificates' pictures are all there.
  await page.keyboard.press('6')
  await page.waitForTimeout(1500)
  expect(await page.locator('.certs__card img').evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0))).toBe(true)
})

test('home carries DINOWEB, huge and faint behind the dino; the contact address is plain ink', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  // (Painted on a canvas: the page's biggest word is only a backdrop. The
  // heading's own text is there for screen readers.)
  const word = page.locator('.hero__word')
  await expect(page.locator('.hero__name .sr-only')).toContainText(/John/)
  await expect.poll(() => word.evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
    let inked = 0
    for (let i = 3; i < data.length; i += 4 * 16) if (data[i] > 0) inked++
    return inked
  }), { timeout: 5000 }).toBeGreaterThan(50)
  // Behind the dino, and faint (a backdrop: under a fifth of the ink).
  // (Past its box-less fade wrapper.)
  expect(await word.evaluate(el => Number(getComputedStyle(el.closest('.hero__word-in').parentElement).zIndex))).toBeLessThan(await page.locator('.plate__specimen').evaluate(el => Number(getComputedStyle(el).zIndex)))
  expect(await word.evaluate(el => getComputedStyle(el).color)).toMatch(/color\(srgb .* 0\.[01]\d*\)|rgba\(.*, 0\.[01]\d*\)/)
  await expect(page.locator('.hero__line')).toHaveCount(0)
  await page.keyboard.press('8')
  await expect(page.locator('.contact__mail')).toBeInViewport({ timeout: 4000 })
  await page.waitForTimeout(1500)
  const colours = await page.locator('.contact__mail').evaluate(el => [...new Set([...el.querySelectorAll('.split-char, .contact__line')].map(node => getComputedStyle(node).color))])
  expect(colours).toEqual(['rgb(31, 26, 9)'])
})

// A screenshot's pixels, read in the page (no image library needed):
// `regions` are { x, y, w, h } in CSS px; returns each region's RGBA bytes.
async function screenPixels(page, regions) {
  const shot = (await page.screenshot()).toString('base64')
  return page.evaluate(async ({ data, regions }) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const k = img.naturalWidth / innerWidth
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(img, 0, 0)
    return regions.map(r => Array.from(context.getImageData(Math.round(r.x * k), Math.round(r.y * k), Math.max(1, Math.round(r.w * k)), Math.max(1, Math.round(r.h * k))).data))
  }, { data: shot, regions })
}

test('the stylesheet keeps every class the code uses, in TypeScript files too', async ({ page }) => {
  // (Tailwind keeps a class only if it finds it in the files it scans: when
  // .tsx files were left out, sr-only and display--light went missing.)
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const look = await page.evaluate(() => {
    const hidden = document.querySelector('.hero__name .sr-only')
    const light = document.querySelector('.about__statement.display--light')
    return { hiddenWidth: hidden?.getBoundingClientRect().width, lightWeight: light && getComputedStyle(light).fontWeight }
  })
  expect(look.hiddenWidth).toBeLessThanOrEqual(1)
  expect(look.lightWeight).toBe('300')
})

test('home shows the faint DINOWEB title behind the dino once it has faded in', async ({ page }) => {
  await page.setViewportSize({ width: 2000, height: 1040 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(1000, 1000)
  // Its fade has played (on a box-less wrapper it never could) and the glass draws it.
  await expect(page.locator('.hero__word-in')).toHaveAttribute('data-shown', '', { timeout: 6000 })
  await expect.poll(() => page.locator('.hero__word-in').evaluate(el => Number(getComputedStyle(el).opacity))).toBe(1)
  await expect.poll(() => page.locator('.lens__pictures').evaluate(c => Number(c.dataset.drawn))).toBeGreaterThanOrEqual(1)
  await page.waitForTimeout(1500)
  // On screen: the word's band is darker with it than without it (taking
  // its data-shown away stops the glass drawing it; scanlines and dots stay).
  // (Its last letters, clear of the dino: the word is centred in its canvas.)
  const box = await page.locator('.hero__word-in').evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width * 0.66, y: r.top, w: r.width * 0.18, h: r.height } })
  const mean = bytes => { let sum = 0; for (let i = 0; i < bytes.length; i += 4) sum += 0.2126 * bytes[i] + 0.7152 * bytes[i + 1] + 0.0722 * bytes[i + 2]; return sum / (bytes.length / 4) }
  const [withWord] = await screenPixels(page, [box])
  await page.locator('.hero__word-in').evaluate(el => el.removeAttribute('data-shown'))
  await page.waitForTimeout(300)
  const [without] = await screenPixels(page, [box])
  expect(mean(without) - mean(withWord)).toBeGreaterThan(2)
})

test('the loading screen is never lit outside the CRT rim, switch-on included', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./', { waitUntil: 'commit' })
  const states = []
  for (let i = 0; i < 60; i++) {
    states.push(await page.evaluate(() => {
      const boot = document.getElementById('boot')
      const lit = boot && getComputedStyle(boot).visibility === 'visible' && Number(getComputedStyle(boot).opacity) > 0
      return { lit: Boolean(lit), rim: Boolean(document.getElementById('boot-rim')) }
    }).catch(() => ({ lit: false, rim: true })))
    await page.waitForTimeout(40)
  }
  expect(states.some(state => state.lit)).toBe(true)
  expect(states.filter(state => state.lit && !state.rim)).toEqual([])
})

test('a loading screen tunes in, then gets out of the way', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  expect(await page.evaluate(() => window.__booted)).toBe(true)
  // (Never lit without a rim over it: the stand-in stays through the switch-on.)
  // The stand-in rim hands over to the site's own once that is painted.
  await expect(page.locator('#boot-rim')).toHaveCount(0, { timeout: 8000 })
  await expect(page.locator('.lens__rim')).toHaveAttribute('data-window', /M/)
  await expect(page.locator('.plate__specimen')).toBeVisible()
})

// The loading screen holds for every picture on the board (preload.ts), and
// the glass makes their textures behind it (pictures.ts lens:prepare): a
// works card showed black until its picture had been fetched, decoded and
// drawn. Only the views' own pictures follow it.
test('the loading screen lifts with every picture on the board in, and a works card is its picture at once, never black', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await page.waitForFunction(() => window.__booted, null, { polling: 16, timeout: 25000 })
  const missing = await page.evaluate(() => {
    const fetched = new Set(performance.getEntriesByType('resource').filter(entry => entry.responseEnd > 0).map(entry => entry.name))
    const wanted = [
      ...[...document.querySelectorAll('[data-first]')].map(el => el.dataset.first),
      ...[...document.querySelectorAll('.chess img, .certs__card img')].map(img => img.getAttribute('src')),
    ].filter(Boolean).map(src => new URL(src, document.baseURI).href)
    return { count: wanted.length, missing: wanted.filter(url => !fetched.has(url)) }
  })
  expect(missing.count).toBeGreaterThan(20)
  expect(missing.missing).toEqual([])
  // And every text block drawn on the board is in its bent pieces already
  // (a block split later is seen flat, then bent), the availability line's
  // caret one of them. (One not drawn at this size, the toolkit's tabs,
  // waits until it is.)
  const unsplit = await page.evaluate(() => {
    const drawn = [...document.querySelectorAll('[data-lens="words"]')].filter(el => el.getClientRects().length)
    return {
      glass: Boolean(document.querySelector('.lens[data-mode="board"]')),
      total: drawn.length,
      left: drawn.filter(el => !el.hasAttribute('data-split')).map(el => el.textContent.trim().slice(0, 40)),
      caret: document.querySelector('.about__open .type-caret').classList.contains('lens-unit'),
    }
  })
  expect(unsplit.caret).toBe(true)
  expect(unsplit.glass).toBe(true)
  expect(unsplit.total).toBeGreaterThan(40)
  expect(unsplit.left).toEqual([])
  // Straight to Works: the DinoWeb card (a light screen) is drawn as soon as
  // it is in sight, mid-flight, not a black box fading into a picture.
  await page.locator('.plate__callout a[href="#works"]').click()
  await expect(page.locator('html')).toHaveAttribute('data-flying', '')
  const card = page.locator('.work').nth(1).locator('[data-bent]')
  await expect(card).toBeInViewport({ ratio: 1, timeout: 4000 })
  const box = await card.boundingBox()
  const shot = await page.screenshot({ clip: { x: box.x + box.width * 0.3, y: box.y + box.height * 0.3, width: box.width * 0.4, height: box.height * 0.4 } })
  const light = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0)
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    let sum = 0
    for (let i = 0; i < data.length; i += 4) sum += (data[i] + data[i + 1] + data[i + 2]) / 3
    return sum / (data.length / 4)
  }, [...shot])
  expect(light).toBeGreaterThan(140)
})

test('on a slow line the loading screen says so, and still opens', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.route('**/assets/*.js', async route => {
    await new Promise(resolve => setTimeout(resolve, 6500))
    await route.continue()
  })
  await page.goto('./', { waitUntil: 'commit' })
  // A VCR's blue input screen: DINOWEB in pixel capitals in the corner, one
  // centred pixel line counting up; each part bent with the glass.
  const boot = page.locator('#boot')
  await expect(boot.locator('.boot__corner')).toHaveAttribute('viewBox', '0 0 41 7')
  expect(await boot.locator('.boot__corner rect').count()).toBeGreaterThan(100)
  await expect(boot.locator('.boot__sr')).toHaveText(/^loading\.\.\. \d+%$/i)
  expect(await boot.locator('.boot__osd rect').count()).toBeGreaterThan(50)
  expect(await boot.locator('.boot__status').evaluate(el => /matrix\(/.test(el.style.transform))).toBe(true)
  await expect(boot).toHaveCSS('background-color', 'rgb(31, 63, 216)')
  // A slow line says so in the centre line, still on blue, and keeps going.
  await expect(boot).toHaveAttribute('data-state', 'slow', { timeout: 7000 })
  await expect(boot.locator('.boot__sr')).toHaveText(/^weak signal\.\.\. \d+%$/i)
  // …with no sentence under it, the line in the very middle of the screen.
  await expect(boot.locator('.boot__hint')).toBeHidden()
  const middle = await boot.locator('.boot__status').evaluate(el => {
    const kept = el.style.transform
    el.style.transform = ''
    const svg = el.querySelector('.boot__osd').getBoundingClientRect()
    el.style.transform = kept
    return [svg.left + svg.width / 2 - innerWidth / 2, svg.top + svg.height / 2 - innerHeight / 2]
  })
  expect(Math.abs(middle[0])).toBeLessThan(2)
  expect(Math.abs(middle[1])).toBeLessThan(2)
  await expect(boot).toHaveCSS('background-color', 'rgb(31, 63, 216)')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 15000 })
})

test('when the site fails to arrive, the loading screen says so, and opens by itself once the connection is back', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.route('**/assets/*.js', route => route.abort())
  await page.goto('./', { waitUntil: 'commit' })
  const boot = page.locator('#boot')
  await expect(boot).toHaveAttribute('data-state', 'failed', { timeout: 6000 })
  await expect(boot).toContainText(/no signal/i)
  // Still the blue screen, no static (no button: nothing to press); the CRT's curved rim stays on screen.
  await expect(boot.locator('.boot__sr')).toHaveText(/^no signal/i)
  await expect(page.locator('.boot__snow')).toHaveCount(0)
  await expect(boot).toHaveCSS('background-color', 'rgb(31, 63, 216)')
  await expect(page.locator('#boot-rim')).toHaveCount(1)
  expect(await page.locator('#boot-rim').evaluate(canvas => {
    const context = canvas.getContext('2d')
    // The very corner is rim (black); the middle is glass, only scanlines.
    const middle = Math.max(...[0, 1, 2, 3].map(dy => context.getImageData(canvas.width >> 1, (canvas.height >> 1) + dy, 1, 1).data[3]))
    return [context.getImageData(1, 1, 1, 1).data[3], middle > 0 && middle < 80]
  })).toEqual([255, true])
  await expect(page.getByRole('button', { name: /retry/i })).toHaveCount(0)
  // Back online, it loads by itself.
  await page.unroute('**/assets/*.js')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 10000 })
})

test('the section fields curve with the glass; the cursor stays white with a black outline', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('html')).toHaveAttribute('data-board', '')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('m')
  await expect(page.locator('.lens')).toHaveAttribute('data-screen', 'night', { timeout: 4000 })
  await page.waitForTimeout(1500)
  test.skip(!(await surfaceOn(page)), 'no GL surface on this renderer: the fields are flat CSS')
  // Eight fields, and their straight edges come out bowed: the works
  // field's top edge, read off the screen, sits at a different height in its
  // middle than near its ends.
  const canvas = page.locator('.lens__pictures')
  await expect.poll(() => canvas.evaluate(el => (el.lensFields ?? []).length)).toBe(8)
  const fields = await canvas.evaluate(el => el.lensFields)
  const shot = await page.screenshot()
  const bow = await page.evaluate(async ({ data, field }) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const context = c.getContext('2d', { willReadFrequently: true })
    context.drawImage(img, 0, 0)
    // The first row (from above) where the field's blue starts.
    const edge = x => {
      for (let y = Math.max(0, Math.round(field.top - 80)); y < Math.min(img.height, field.top + 80); y++) {
        const [r, , b] = context.getImageData(Math.round(x), y, 1, 1).data
        if (b - r > 40) return y
      }
      return null
    }
    const ys = [0.12, 0.5, 0.88].map(t => edge(field.left + field.width * t))
    return ys.includes(null) ? null : Math.max(Math.abs(ys[1] - ys[0]), Math.abs(ys[1] - ys[2]))
  }, { data: shot.toString('base64'), field: fields[1] })
  expect(bow).toBeGreaterThan(2)
  // On the dark glass the cursor is the same white with a black outline.
  await page.mouse.move(1420, 450)
  await page.mouse.move(1425, 455)
  const cursor = page.locator('svg.cursor')
  await expect(cursor.locator('.cursor__fill')).toHaveCSS('fill', 'rgb(255, 255, 255)')
  await expect(cursor.locator('.cursor__outline')).toHaveCSS('fill', 'rgb(0, 0, 0)')
})

test('while the board is dragged, each field stays locked to its content', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  test.skip(!(await surfaceOn(page)), 'no GL surface on this renderer: each field is its section itself')
  await page.keyboard.press('8')
  await page.waitForTimeout(2600)
  // The Contact field (the 8th) and its address, read together in one frame:
  // the gap between the field's left edge and the text's left edge.
  const gap = () => page.evaluate(() => {
    // (The field as the surface last drew it, flat, against the text as the
    // lens bent it in the same frame.)
    const field = document.querySelector('.lens__pictures').lensFields[7]
    const text = document.querySelector('.contact__mail').getBoundingClientRect()
    return text.left - field.left
  })
  const gaps = []
  await page.mouse.move(800, 500)
  await page.mouse.down()
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(800 - i * 18, 500 - i * 6)
    gaps.push(await gap())
  }
  await page.mouse.up()
  // The field moves with its text frame by frame: as the text nears the rim
  // the gap only eases one way with the curve; it never lags and snaps back.
  for (let i = 1; i < gaps.length; i++) expect(gaps[i] - gaps[i - 1], `frame ${i}`).toBeLessThan(3)
})

test('zoomed out, the magnifier picks a section to fly into, as in the overview', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  // No caption on the plate any more.
  await expect(page.locator('.plate__caption')).toHaveCount(0)
  await expect(page.getByText(/fig\. 01/i)).toHaveCount(0)
  await page.keyboard.down('Control')
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 400)
  await page.keyboard.up('Control')
  await expect(page.locator('html')).toHaveAttribute('data-far', '')
  await expect(page.locator('html')).not.toHaveAttribute('data-overview', '')
  // Over a section, the magnifying glass.
  const box = await page.locator('#craft').boundingBox()
  // (Its middle where it is on screen: zoomed out, it may run past the screen's foot.)
  const top = Math.max(box.y, 0)
  const craft = { x: box.x, width: box.width, y: top, height: Math.min(box.y + box.height, sizes[0].height - 20) - top }
  await page.mouse.move(craft.x + craft.width / 2, craft.y + craft.height / 2, { steps: 3 })
  await expect(page.locator('svg.cursor')).toHaveAttribute('data-kind', 'zoom')
  // A click flies into it, to where it was clicked, and the normal controls come back.
  await page.mouse.click(craft.x + craft.width / 2, craft.y + craft.height / 2)
  await expect(page.locator('html')).not.toHaveAttribute('data-far', '', { timeout: 4000 })
  await expect(page.locator('#craft')).toBeInViewport({ timeout: 4000 })
})

test('zoomed out, a click flies to where it landed in the section, not to the section\'s top', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(720, 450)
  await page.waitForLoadState('networkidle')
  const H = sizes[0].height
  for (const [share, end] of [[0.92, 'foot'], [0.08, 'head']]) {
    await page.keyboard.press('m')
    await expect(page.locator('html')).toHaveAttribute('data-overview', '')
    await page.waitForTimeout(1500)
    const certs = await page.locator('#certificates').boundingBox()
    await page.mouse.click(certs.x + certs.width / 2, certs.y + certs.height * share)
    await expect(page.locator('html')).not.toHaveAttribute('data-overview', '', { timeout: 4000 })
    await expect(page.locator('html')).not.toHaveAttribute('data-flying', '', { timeout: 4000 })
    await page.waitForTimeout(600)
    // (Certificates is taller than the screen: clicked near its foot, its
    // foot shows; near its head, its head.)
    const box = await page.locator('#certificates').boundingBox()
    if (end === 'foot') expect(Math.abs(box.y + box.height - H), 'its foot at the screen\'s foot').toBeLessThan(H * 0.15)
    else expect(Math.abs(box.y), 'its head at the screen\'s head').toBeLessThan(H * 0.15)
  }
})

test('a certificate flies off its card into full screen as the camera zooms in, with no static', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('6')
  await page.waitForTimeout(2600)
  // The new certificates are on the board (the first page of them), every picture loaded.
  await expect(page.locator('.certs__card')).toHaveCount(8)
  for (const title of ['Getting Started with Cisco Packet Tracer', 'Introduction to Cybersecurity', 'Introduction to Modern AI', 'Python Essentials 1', 'Introduction to Cloud Computing']) {
    await expect(page.locator('.certs__card', { hasText: title }).first()).toHaveCount(1)
  }
  expect(await page.locator('.certs__card img').evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0))).toBe(true)
  const before = await pose(page)
  await watchOpen(page)
  await page.locator('.certs__open').nth(2).click()
  const dialog = page.getByRole('dialog', { name: 'Introduction to Cybersecurity' })
  await expect(dialog).toBeVisible()
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 1440, height: 900 })
  // The camera zoomed in while the certificate flew (lifted off its card),
  // and no static showed at any point.
  await page.waitForTimeout(2100)
  const frames = await page.evaluate(() => window.__open)
  expect(Math.max(...frames.map(frame => frame.z))).toBeGreaterThan(1.3)
  expect(Math.max(...frames.map(frame => frame.level))).toBe(0)
  expect(frames.some(frame => frame.flying && frame.lifted === 1)).toBe(true)
  // It has landed: the view's own picture, bent, and no flight left.
  await expect(dialog).not.toHaveAttribute('data-flying', '')
  await expect(dialog.locator('.cert__image')).toHaveClass(/is-bent/)
  await expect(dialog.locator('.cert__image')).toBeVisible()
  // The certificate itself fills the screen.
  const image = await dialog.locator('.cert__image').boundingBox()
  // (Its flat box: the glass magnifies the middle by about a quarter.)
  expect(Math.max(image.width / 1440, image.height / 900)).toBeGreaterThan(0.6)
  await expect(dialog.locator('.cert__title')).toHaveText('Introduction to Cybersecurity')
  // Parallax, like a project's channel.
  await page.mouse.move(100, 100, { steps: 4 })
  await expect.poll(() => dialog.locator('.cert__image').evaluate(el => parseFloat(el.style.translate) || 0)).toBeGreaterThan(5)
  // → the next one slides in (no static).
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('dialog').locator('.cert__hud')).toContainText('04 / 13')
  await expect(page.locator('.screen-static')).toHaveCSS('opacity', '0')
  await expect(page.getByRole('dialog')).not.toHaveAttribute('data-sliding', '', { timeout: 3000 })
  // Esc flies it back onto its card as the camera zooms out; the board never moved.
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-cert="3"] img')).toHaveAttribute('data-lifted', '')
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
  await expect(page.locator('[data-lifted]')).toHaveCount(0)
  await expect(page.locator('.certs__open').nth(2)).toBeFocused()
  await page.mouse.move(720, 450)
  await expect.poll(async () => Math.abs((await pose(page)).x - before.x) + Math.abs((await pose(page)).y - before.y), { timeout: 8000 }).toBeLessThan(1)
})

// The certificates come a page at a time, as many as two rows of the grid
// hold: the pages turn by the pager (or ← → on it) with a flare of static,
// the section never changes height, and every certificate is on one page.
const certTitles = page => page.locator('.certs__card figcaption > span:nth-child(2)').allTextContents()
test('desktop: the certificates turn a page of eight at a time; the view stepping through them turns the pages too', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('6')
  await page.waitForTimeout(2600)
  const section = page.locator('#certificates')
  const pager = section.locator('.certs__pager')
  const count = pager.locator('.tv__count')
  await expect(count).toHaveText('01 / 02')
  const height = await section.evaluate(el => el.offsetHeight)
  const seen = await certTitles(page)
  expect(seen).toHaveLength(8)
  // (Wheeled down to the pager, under the cards.)
  for (let i = 0; i < 20; i++) {
    const box = await pager.boundingBox()
    if (box.y + box.height < 900 * 0.8) break
    await page.mouse.wheel(0, 200)
    await page.waitForTimeout(80)
  }
  await page.waitForTimeout(1200)
  // The turn, as it plays: the grid's clip and data-channel (for the
  // pictures the lens draws), recorded as they change.
  await page.evaluate(() => {
    const grid = document.querySelector('.certs__cards[data-bent-tuner]')
    window.__channel = []
    new MutationObserver(() => { const card = grid.querySelector('.certs__card'); window.__channel.push({ clip: getComputedStyle(card).clipPath, channel: card.dataset.channel ?? null, cards: grid.querySelectorAll('.certs__card').length }) }).observe(grid, { attributes: true, attributeFilter: ['style', 'data-channel'], childList: true, subtree: true })
  })
  await pager.getByRole('button', { name: 'Next page of certificates' }).click()
  await expect(count).toHaveText('02 / 02')
  await expect(section.locator('.certs__card')).toHaveCount(5)
  // The new cards are there as the channel opens: no pop entrance after it.
  expect(await section.locator('.certs__card').evaluateAll(cards => cards.every(card => card.hasAttribute('data-shown')))).toBe(true)
  await expect.poll(() => section.locator('.certs__cards[data-bent-tuner]').evaluate(el => el.hasAttribute('data-channel') || getComputedStyle(el.querySelector('.certs__card')).clipPath !== 'none')).toBe(false)
  const turn = await page.evaluate(() => window.__channel)
  // Each card collapsed to a thin line (through its picture's middle) and
  // brightened, its picture told the same; the page changed mid-turn; and
  // (above) all of it is cleared once the new page is open. (Sampled a frame
  // at a time, so only what lasts: on a busy machine frames come far apart
  // and the dot (40 ms) or the opening can fall between two of them. The
  // whole sequence is checked frame by frame by eye, with a screencast.)
  const insets = turn.filter(step => step.channel).map(step => step.channel.split(' ').map(Number))
  expect(insets.some(([t, , b]) => 1 - t - b < 0.03)).toBe(true)
  expect(Math.max(...insets.map(step => step[4]))).toBeGreaterThan(2)
  expect(turn.some(step => step.clip.startsWith('inset('))).toBe(true)
  expect(turn.findIndex(step => step.cards === 5)).toBeGreaterThan(0)
  // No static: nothing flares over the cards.
  await expect(section.locator('canvas')).toHaveCount(0)
  // The lens goes on drawing the pictures, the new page's included.
  await expect.poll(() => page.locator('.lens__pictures').evaluate(el => Number(el.dataset.drawn)), { timeout: 5000 }).toBeGreaterThan(0)
  seen.push(...await certTitles(page))
  // Every certificate, once (two share a title: told apart by date).
  expect(seen).toHaveLength(13)
  const dated = await page.evaluate(() => document.querySelectorAll('.certs__card[data-cert]').length)
  expect(dated).toBe(5)
  // The new page's cards make their entrance and their pictures load.
  await expect.poll(() => page.locator('.certs__card[data-cert] [data-r], .certs__card[data-cert][data-r]').evaluateAll(list => list.every(el => el.hasAttribute('data-shown'))), { timeout: 4000 }).toBe(true)
  await expect.poll(() => page.locator('.certs__card img').evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0)), { timeout: 8000 }).toBe(true)
  // The section kept its height; the camera never moved.
  expect(await section.evaluate(el => el.offsetHeight)).toBe(height)
  // Round it goes: next from the last page is the first.
  await pager.getByRole('button', { name: 'Next page of certificates' }).click()
  await expect(count).toHaveText('01 / 02')
  // ← on the pager turns back (to the last page), and leaves the camera be.
  // (Focused, it is brought into view first.)
  await pager.getByRole('button', { name: 'Previous page of certificates' }).focus()
  await page.waitForTimeout(1500)
  const before = await pose(page)
  await page.keyboard.press('ArrowLeft')
  await expect(count).toHaveText('02 / 02')
  await page.waitForTimeout(600)
  const after = await pose(page)
  expect(Math.abs(after.x - before.x) + Math.abs(after.y - before.y)).toBeLessThan(1)
  // Open the first certificate on this page, step back to the last one of the
  // first page in the view: closed, the board shows that page, and the
  // picture flies home onto its card.
  const card = page.locator('[data-cert="8"] .certs__open')
  for (let i = 0; i < 20; i++) {
    const box = await card.boundingBox()
    if (box.y > 900 * 0.15) break
    await page.mouse.wheel(0, -200)
    await page.waitForTimeout(80)
  }
  await page.waitForTimeout(1200)
  await card.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog')).not.toHaveAttribute('data-flying', '', { timeout: 4000 })
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('dialog').locator('.cert__hud')).toContainText('08 / 13')
  await expect(count).toHaveText('01 / 02')
  await expect(page.getByRole('dialog')).not.toHaveAttribute('data-sliding', '', { timeout: 3000 })
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-cert="7"] img')).toHaveAttribute('data-lifted', '')
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
  await expect(page.locator('[data-lifted]')).toHaveCount(0)
})

for (const size of PHONES) {
  test(`${size.name}: the certificates come ${size.name === 'phone' ? 'four' : 'six'} to a page, turned by a tap`, async ({ browser }) => {
    const context = await touchContext(browser, size)
    const page = await context.newPage()
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    await toFootOfCerts(page)
    const per = size.name === 'phone' ? 4 : 6
    const pages = Math.ceil(13 / per)
    const section = page.locator('#certificates')
    const count = section.locator('.certs__pager .tv__count')
    await expect(section.locator('.certs__card')).toHaveCount(per)
    await expect(count).toHaveText(`01 / 0${pages}`)
    const height = await section.evaluate(el => el.offsetHeight)
    const seen = await certTitles(page)
    for (let at = 2; at <= pages; at++) {
      await tapOn(page, section.getByRole('button', { name: 'Next page of certificates' }))
      await expect(count).toHaveText(`0${at} / 0${pages}`)
      seen.push(...await certTitles(page))
      expect(await section.evaluate(el => el.offsetHeight)).toBe(height)
    }
    expect(seen).toHaveLength(13)
    await context.close()
  })
}

// No text is selected by a drag or a double click; the email can still be.
test('desktop: a drag or a double click across the words selects nothing; the email stays selectable', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('6')
  await page.waitForTimeout(2600)
  const title = await page.locator('#certs-title').boundingBox()
  await page.mouse.dblclick(title.x + title.width / 2, title.y + title.height / 2)
  expect(await page.evaluate(() => getSelection().toString())).toBe('')
  const caption = await page.locator('.certs__card figcaption').first().boundingBox()
  await page.mouse.move(caption.x + 4, caption.y + 4)
  await page.mouse.down()
  await page.mouse.move(caption.x + caption.width, caption.y + caption.height, { steps: 8 })
  await page.mouse.up()
  expect(await page.evaluate(() => getSelection().toString())).toBe('')
  expect(await page.evaluate(() => [getComputedStyle(document.body).userSelect, getComputedStyle(document.querySelector('.contact__mail')).userSelect])).toEqual(['none', 'text'])
  // (Selected in code: a click on it would open the mail app.)
  expect(await page.evaluate(() => {
    getSelection().selectAllChildren(document.querySelector('.contact__mail'))
    return getSelection().toString()
  })).toContain('@')
})

test('experience: the new roles, and the résumé and CV open full screen', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('3')
  await page.waitForTimeout(2600)
  const section = page.locator('#experience')
  // Pan the board until `target` sits in the middle band of the glass.
  const reach = async target => {
    for (let i = 0; i < 20; i++) {
      const box = await target.boundingBox()
      // (Well inside the glass. The links sit at the very bottom of the
      // section, and the board stops near a column's bottom (camera.js:
      // CONTACT_BOTTOM_PAD), so they can't be brought up to the middle.)
      if (box && box.y > 200 && box.y + box.height < 800) break
      await page.mouse.move(720, 450)
      await page.mouse.wheel(0, box && box.y < 200 ? -150 : 150)
      await page.waitForTimeout(120)
    }
    await page.waitForTimeout(1500)
  }
  await expect(section.getByRole('heading', { level: 2 })).toHaveText(/experience/i)
  await expect(section).toContainText('UI/UX Lead')
  await expect(section).toContainText('Data Science Lead')
  await expect(section).toContainText('Institute of Computer Science')
  // No "_ATS" anywhere.
  const names = await page.locator('a[download]').evaluateAll(links => links.map(link => link.getAttribute('download') + ' ' + link.getAttribute('href')))
  for (const name of names) expect(name).not.toMatch(/_ATS/)
  // The résumé: one page, full screen.
  await reach(section.locator('[data-doc-link="resume"]'))
  await section.locator('[data-doc-link="resume"]').click()
  let dialog = page.getByRole('dialog', { name: 'Résumé' })
  await expect(dialog).toBeVisible()
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 1440, height: 900 })
  await expect(dialog.locator('.doc__page')).toHaveCount(1)
  await expect(dialog.getByRole('link', { name: /download pdf/ })).toHaveAttribute('download', 'John_Jessienel_Arquesola_Resume.pdf')
  await page.waitForTimeout(1200)
  // Zoom: the buttons and keys step 100 → 150 → 200 → 300%, the page grows
  // with it (and scrolls), and 0 or the level button puts it back.
  const page1 = dialog.locator('.doc__page')
  const width = async () => (await page1.boundingBox()).width
  const flat = await width()
  await expect(dialog.getByRole('button', { name: 'Zoom out' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Zoom in' }).click()
  await expect(dialog.locator('.doc__zoom-level')).toHaveText('150%')
  await expect.poll(width).toBeGreaterThan(flat * 1.4)
  await page.keyboard.press('+')
  await page.keyboard.press('+')
  await expect(dialog.locator('.doc__zoom-level')).toHaveText('300%')
  await expect(dialog.getByRole('button', { name: 'Zoom in' })).toBeDisabled()
  await expect.poll(width).toBeGreaterThan(flat * 2.8)
  expect(await dialog.locator('.doc__strip').evaluate(el => el.scrollHeight > el.clientHeight && el.scrollWidth > el.clientWidth)).toBe(true)
  await page.keyboard.press('-')
  await expect(dialog.locator('.doc__zoom-level')).toHaveText('200%')
  await page.keyboard.press('0')
  await expect(dialog.locator('.doc__zoom-level')).toHaveText('100%')
  await expect.poll(width).toBeLessThan(flat * 1.05)
  const sheet = await dialog.locator('.doc__page').boundingBox()
  // (Its flat box: the glass magnifies the middle by about a quarter.)
  expect(sheet.height).toBeGreaterThan(900 * 0.6)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
  // The CV: two pages, → steps through them.
  await page.waitForTimeout(400)
  await reach(section.locator('[data-doc-link="cv"]'))
  await section.locator('[data-doc-link="cv"]').click()
  dialog = page.getByRole('dialog', { name: 'Curriculum Vitae' })
  await expect(dialog.locator('.doc__page')).toHaveCount(2)
  await page.waitForTimeout(1200)
  // Scrolling by the wheel bends each page anew where it now sits.
  await page.mouse.move(720, 450)
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 220)
  await page.waitForTimeout(900)
  const second = dialog.locator('.doc__page').nth(1)
  const drawnTop = Number(await second.locator('canvas').getAttribute('data-drawn-top'))
  expect(Math.abs(drawnTop - (await second.boundingBox()).y)).toBeLessThan(3)
  await page.keyboard.press('ArrowRight')
  await expect(dialog.locator('.doc__hud')).toContainText('02 / 02', { timeout: 4000 })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
})

test('keyboard: focusing something not yet revealed shows it', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  const link = page.locator('#experience [data-doc-link="resume"]')
  await link.focus()
  await expect(link).toBeFocused()
  await expect(link.locator('xpath=ancestor-or-self::*[@data-r][1]')).toHaveAttribute('data-shown', '')
})

test('the full-screen views bend with the glass near its edge, and stay readable', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  // A certificate: drawn through the glass's barrel on a canvas, pixel by
  // pixel (no tiles, no seams), the canvas reaching past the flat box.
  await page.keyboard.press('6')
  await page.waitForTimeout(2400)
  await page.mouse.move(720, 450)
  await page.locator('.certs__open').nth(2).click()
  await page.waitForTimeout(2200)
  await expect(page.locator('.bent__tile')).toHaveCount(0)
  await expect(page.locator('.cert__image')).toHaveClass(/is-bent/)
  const sizes_ = await page.locator('.cert__image').evaluate(el => [el.getBoundingClientRect().width, el.querySelector('canvas').getBoundingClientRect().width])
  expect(sizes_[1]).toBeGreaterThan(sizes_[0])
  // The details bar is centred where the lens measures it: its middle reads
  // straight, and its ends lean with the curve, opposite ways (it arcs).
  await page.mouse.move(700, 440)
  await page.mouse.move(720, 450)
  const leans = await page.locator('.cert__hud').evaluate(hud => {
    const bent = [hud, ...hud.querySelectorAll('[data-lens], .lens-unit')].filter(el => el.style.transform.startsWith('matrix'))
    return bent.map(el => {
      const box = el.getBoundingClientRect()
      const [, b] = el.style.transform.match(/matrix\(([^)]+)\)/)[1].split(',').map(Number)
      return { x: box.left + box.width / 2 - innerWidth / 2, b }
    }).sort((p, q) => Math.abs(p.x) - Math.abs(q.x))
  })
  // (0.035: with the larger, proportional type, and the zoom's controls in
  // the bar, the piece nearest the middle sits a few px off it, so it leans
  // a hair.)
  expect(Math.abs(leans[0].b)).toBeLessThan(0.035)
  if (leans.length > 2) {
    const left = leans.reduce((p, q) => (q.x < p.x ? q : p))
    const right = leans.reduce((p, q) => (q.x > p.x ? q : p))
    expect(Math.sign(left.b) * Math.sign(right.b)).toBeLessThanOrEqual(0)
  }
  // Esc closes even after the pointer has rested (the details bar idled away).
  await page.waitForTimeout(2600)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
  // A project's channel: its blocks bend, its title stays readable.
  await page.keyboard.press('2')
  await page.waitForTimeout(2400)
  await page.mouse.move(720, 450)
  await page.locator('.work__image').first().click()
  await page.waitForTimeout(3200)
  // (A block bends whole, or word by word near the rim: read whichever.)
  const bends = locator => locator.evaluate(block => [block, ...block.querySelectorAll('.lens-unit')]
    .map(el => el.style.transform.match(/matrix\(([^)]+)\)/)?.[1].split(',').map(Number))
    .filter(Boolean))
  const bar = await bends(page.locator('.tv__off'))
  expect(bar.length).toBeGreaterThan(0)
  expect(Math.max(...bar.map(m => Math.abs(m[1]) + Math.abs(m[2]) + Math.abs(1 - m[0])))).toBeGreaterThan(0.005)
  expect((await bends(page.locator('.tv__summary'))).length).toBeGreaterThan(0)
  await expect(page.locator('.tv__screen .bent')).toHaveClass(/is-bent/)
  const head = await bends(page.locator('.tv__title'))
  // (Letter by letter its corner letters take the glass's true squeeze,
  // gentle in a view, so it stays readable.)
  expect(Math.min(...head.map(m => Math.min(m[0], m[3])))).toBeGreaterThanOrEqual(0.8)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
})

test('nothing hidden behind an open view keeps a filter', async ({ browser }) => {
  const context = await browser.newContext({ viewport: sizes[0], serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('2')
  await page.waitForTimeout(2400)
  await page.locator('.work__image').first().click()
  await page.waitForTimeout(2600)
  const filtered = () => page.evaluate(() => [...document.querySelectorAll('.page [data-lens]')].filter(el => el.style.filter).length)
  await expect.poll(filtered).toBe(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
  await context.close()
})

test('every text control speaks the same hover: the underline', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  expect(await page.locator('.exp__docs a, .contact__foot a').evaluateAll(list => list.every(el => el.classList.contains('link')))).toBe(true)
  await page.keyboard.press('2')
  await page.waitForTimeout(2400)
  await page.locator('.work__image').first().click()
  await expect(page.getByRole('dialog')).toHaveCount(1, { timeout: 4000 })
  await page.waitForTimeout(800)
  expect(await page.locator('.tv__off, .tv__links a').evaluateAll(list => list.length > 0 && list.every(el => el.classList.contains('link')))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
  await page.waitForTimeout(1200)
  await page.keyboard.press('6')
  await page.waitForTimeout(2400)
  await page.locator('.certs__open').first().click()
  await expect(page.getByRole('dialog')).toHaveCount(1, { timeout: 4000 })
  await page.waitForTimeout(800)
  // (prev, next, the zoom's − · % · +, close)
  expect(await page.locator('.cert__hud button').evaluateAll(list => list.length === 6 && list.every(el => el.classList.contains('link')))).toBe(true)
})

test('the toolkit is a chessboard per category: big icons on alternating squares', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await expect(page.locator('.chess__board')).toHaveCount(5)
  const squares = page.locator('.chess__sq')
  expect(await squares.count()).toBeGreaterThanOrEqual(28)
  // GSAP, draw.io and GDScript wear their own logos; every square is named.
  for (const name of ['GSAP', 'draw.io', 'GDScript']) await expect(page.locator(`.chess__sq[aria-label="${name}"] img`)).toHaveCount(1)
  expect(await page.locator('.chess__sq img').count()).toBeGreaterThan(20)
  // The squares alternate ranks (a checker): file i on rank i % 2, so the
  // squares between them are the section's own background.
  const ranks = await page.locator('.chess__board').first().locator('.chess__sq').evaluateAll(list => list.map(el => getComputedStyle(el).gridRowStart))
  expect(ranks).toEqual(['1', '2', '1', '2', '1'])
  // Big: each square at least 80px wide at this size.
  expect(await squares.first().evaluate(el => el.offsetWidth)).toBeGreaterThan(80)
})

test('about: the availability line types back and forth, its caret bent at its end', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('5')
  await page.waitForTimeout(2400)
  const caret = page.locator('.about__open .type-caret')
  await expect(caret).toHaveClass(/lens-unit/, { timeout: 4000 })
  // Whole at first: the caret stands right of the last letter.
  const ends = () => page.locator('.about__open').evaluate(el => {
    const chars = el.querySelectorAll('.split-char')
    const last = chars[chars.length - 1].getBoundingClientRect()
    const mark = el.querySelector('.type-caret').getBoundingClientRect()
    return { gap: mark.left - last.right, dy: Math.abs((mark.top + mark.bottom) / 2 - (last.top + last.bottom) / 2), height: last.height }
  })
  const whole = await ends()
  expect(whole.gap).toBeGreaterThanOrEqual(-2)
  expect(whole.gap).toBeLessThan(whole.height * 1.5)
  expect(whole.dy).toBeLessThan(whole.height * 0.6)
  // Then it erases: letters hide and a block caret rides on the next one.
  await expect.poll(() => page.locator('.about__open [data-caret]').count(), { timeout: 9000 }).toBe(1)
  await expect(caret).toHaveCSS('visibility', 'hidden')
  // And types itself back in, whole again.
  await expect.poll(() => page.locator('.about__open [data-caret]').count(), { timeout: 6000 }).toBe(0)
  await expect(caret).toHaveCSS('visibility', 'visible')
})

test('reduced motion: no bending, content shown as written', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('.hero__word')).toBeVisible()
  await page.locator('#contact').scrollIntoViewIfNeeded()
  await expect(page.getByRole('link', { name: /^Email / })).toBeVisible()
  const bent = await page.locator('[data-lens]').evaluateAll(blocks => blocks.filter(block => block.style.transform).length)
  expect(bent).toBe(0)
})

test('the board\'s pictures and hairlines curve with the glass, not as slanted cards', async ({ page }) => {
  await page.setViewportSize({ width: 2000, height: 1040 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(1000, 520)
  // The certificates, then a drag that puts a column of them at the rim.
  await page.keyboard.press('6')
  await page.waitForTimeout(2600)
  await page.mouse.down()
  await page.mouse.move(1500, 700, { steps: 12 })
  await page.mouse.up()
  await page.waitForTimeout(1800)
  const lens = page.locator('.lens')
  await expect(lens).toHaveAttribute('data-pictures', '')
  await expect(lens).toHaveAttribute('data-rules', '')
  // The pictures in the page only hold their place; one canvas draws them.
  expect(await page.locator('[data-bent]').evaluateAll(list => list.every(el => getComputedStyle(el).opacity === '0'))).toBe(true)
  await expect.poll(() => page.locator('.lens__pictures').evaluate(el => Number(el.dataset.drawn)), { timeout: 5000 }).toBeGreaterThan(1)
  // The toolkit's rule is drawn by the lens, its CSS line hidden.
  await expect(page.locator('.about__block').first()).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
  // The experience rows, pulled up so their hairlines run near the top.
  await page.mouse.move(1000, 520)
  await page.keyboard.press('3')
  await page.waitForTimeout(2600)
  await page.mouse.down()
  await page.mouse.move(1000, 260, { steps: 12 })
  await page.mouse.up()
  await page.mouse.move(1990, 1030)
  await page.waitForTimeout(1500)
  // Each drawn hairline bows: away from the middle row its middle leaves
  // the straight line between its ends, as the glass does.
  const bows = await page.locator('.lens__rules path').evaluateAll(paths => paths.map(path => {
    const d = path.getAttribute('d')
    if (!d) return null
    const points = d.slice(1).split('L').map(pair => pair.split(' ').map(Number))
    const [x0, y0] = points[0]
    const [x1, y1] = points[points.length - 1]
    const [mx, my] = points[points.length >> 1]
    const chord = y0 + ((y1 - y0) * (mx - x0)) / (x1 - x0)
    return { y: my, bow: Math.abs(my - chord), length: Math.abs(x1 - x0) }
  }).filter(Boolean))
  expect(bows.length).toBeGreaterThan(0)
  // (The ones across the open glass: a shorter one can sit in a corner,
  // behind the rim, where the lens no longer bends.)
  const far = bows.filter(rule => Math.abs(rule.y - 520) > 300 && rule.length > 1200)
  expect(far.length).toBeGreaterThan(0)
  // (A straight line would be 0; ntch's round barrel bows the top gently.)
  for (const rule of far) expect(rule.bow).toBeGreaterThan(0.5)
  // A picture still opens its view, and the layer steps aside under it.
  await page.mouse.move(1000, 520)
  await page.keyboard.press('2')
  await page.waitForTimeout(2600)
  // (Clicked as a keyboard or screen reader would: the card may sit under the rim.)
  await page.getByRole('button', { name: 'Open Earth Arcade' }).evaluate(el => el.click())
  await expect(page.getByRole('dialog', { name: 'Earth Arcade' })).toBeVisible({ timeout: 5000 })
  await expect.poll(() => page.locator('.lens__pictures').evaluate(el => Number(el.dataset.drawn))).toBe(0)
})

test('lite: a modest device gets the same design, drawn cheaper', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 2 }))
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await expect(page.locator('html')).toHaveAttribute('data-quality', 'lite')
  const lens = page.locator('.lens')
  // The textures and fields are drawn on lite too (the GL surface), where
  // the renderer can.
  // (At every step: the curved surface is never dropped for flat sections.)
  await expect.poll(() => lens.evaluate(el => el.hasAttribute('data-surface'))).toBe(true)
  // The curve is the design: lite keeps the curved pictures and hairlines.
  await expect(lens).toHaveAttribute('data-pictures', '')
  await expect(lens).toHaveAttribute('data-rules', '')
  await page.mouse.move(720, 450)
  await page.keyboard.press('2')
  await page.waitForTimeout(2600)
  await expect.poll(() => page.locator('.lens__pictures').evaluate(el => Number(el.dataset.drawn)), { timeout: 5000 }).toBeGreaterThan(0)
  // Everything still works: a project opens, its screenshot curved too.
  await page.keyboard.press('2')
  await page.waitForTimeout(2600)
  await page.getByRole('button', { name: 'Open Earth Arcade' }).click()
  const dialog = page.getByRole('dialog', { name: 'Earth Arcade' })
  await expect(dialog).toBeVisible({ timeout: 5000 })
  await expect(dialog.locator('.tv__shot')).toHaveClass(/is-bent/, { timeout: 5000 })
})

test('lite after a slow start (the runtime fallback) still curves every picture', async ({ page }) => {
  await page.addInitScript(() => { sessionStorage.setItem('lens-quality', 'lite'); sessionStorage.setItem('lens-split-slow', '1') })
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('6')
  await page.waitForTimeout(2600)
  await expect(page.locator('html')).toHaveAttribute('data-quality', 'lite')
  await expect.poll(() => page.locator('.lens__pictures').evaluate(el => Number(el.dataset.drawn)), { timeout: 5000 }).toBeGreaterThan(1)
  expect(await page.locator('.certs__card img').evaluateAll(list => list.every(el => getComputedStyle(el).opacity === '0'))).toBe(true)
})

test('phones: text arcs with the bulge word by word near the rim, the tier is lite, the curve stays', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  const page = await context.newPage()
  // (Word by word throughout: on a slow machine the page would turn calm and
  // bend blocks whole while moving. Calm has its own tests.)
  await page.addInitScript(() => sessionStorage.setItem('lens-calm-pin', 'off'))
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('html')).toHaveAttribute('data-quality', 'lite')
  let bent = 0
  let arcs = 0
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, 700)
    await page.waitForTimeout(250)
    bent = Math.max(bent, await page.locator('[data-lensing]').evaluateAll(els => els.filter(el => /^matrix\(/.test(el.style.transform)).length))
    // A line in pieces arcs: its words lean differently.
    arcs = Math.max(arcs, await page.locator('[data-pieces]').evaluateAll(blocks => blocks.filter(block => new Set([...block.querySelectorAll('.lens-unit')].map(unit => unit.style.transform.split(',')[1])).size > 1).length))
  }
  expect(bent).toBeGreaterThan(0)
  expect(arcs, 'lines near the rim arc word by word').toBeGreaterThan(0)

  // A view's swiping title arcs too, its words following the curve as it swipes.
  // (The ninth certificate: the first on the third page, four to a page.)
  for (let at = 0; at < 2; at++) await tapOn(page, page.getByRole('button', { name: 'Next page of certificates' }))
  await expect(page.locator('.certs__pager .tv__count')).toHaveText('03 / 04')
  await tapOn(page, page.locator('[data-cert="8"] .certs__open'))
  const name = page.locator('.cert__name')
  await expect(name).toHaveAttribute('data-pieces', '', { timeout: 6000 })
  const leans = () => name.locator('.lens-unit').evaluateAll(units => units.map(unit => unit.style.transform))
  const first = await leans()
  expect(new Set(first.map(m => m.split(',')[1])).size).toBeGreaterThan(1)
  await expect.poll(async () => (await leans()).join() !== first.join(), { timeout: 8000 }).toBe(true)
  // Its words stay inside its box (it rides with them), and keep their spaces.
  expect(await page.locator('.cert__close').evaluate(el => el.getBoundingClientRect().width > 0 && getComputedStyle(el).columnGap)).not.toBe('normal')
  await context.close()
})

test('phones: the board curves its pictures too', async ({ browser }) => {
  const context = await touchContext(browser, PHONES[0])
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('.lens')).toHaveAttribute('data-pictures', '')
  await bring(page, page.locator('#works .work').first())
  await expect.poll(() => page.locator('.lens__pictures').evaluate(el => Number(el.dataset.drawn)), { timeout: 6000 }).toBeGreaterThan(0)
  await context.close()
})

test('toolkit: every square bends on its own, so a board follows the curve', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await expect(page.locator('.chess[data-lens], .chess__board[data-lens]')).toHaveCount(0)
  await page.mouse.move(720, 450)
  await page.keyboard.press('5')
  await page.waitForTimeout(2400)
  for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 150); await page.waitForTimeout(60) }
  await page.waitForTimeout(1500)
  // Along one board, away from the middle of the glass, neighbours lean differently.
  const matrices = await page.locator('.chess__board').nth(1).locator('.chess__sq').evaluateAll(list => list.map(el => el.style.transform))
  expect(matrices.every(matrix => matrix.startsWith('matrix('))).toBe(true)
  expect(new Set(matrices).size).toBeGreaterThan(1)
})

test('home: the local time\'s caret is a bent piece of its own, right after the clock', async ({ page }) => {
  await page.setViewportSize({ width: 2000, height: 1040 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  const caret = page.locator('.plate__notes .type-caret')
  await expect(caret).toHaveClass(/lens-unit/, { timeout: 5000 })
  const place = await page.locator('.plate__notes').evaluate(notes => {
    const time = notes.querySelector('time').getBoundingClientRect()
    const mark = notes.querySelector('.type-caret').getBoundingClientRect()
    return { gap: mark.left - time.right, dy: Math.abs((mark.top + mark.bottom) / 2 - (time.top + time.bottom) / 2), h: time.height }
  })
  expect(place.gap).toBeGreaterThanOrEqual(-2)
  expect(place.gap).toBeLessThan(place.h)
  expect(place.dy).toBeLessThan(place.h * 0.6)
})

// Each fringed block or piece near the glass: where it is, its fringe (the
// text-shadow pair in --lens-fringe, or the drop-shadow pair in its filter)
// and the blue's x offset (outward).
const fringed = page => page.evaluate(() => [...document.querySelectorAll('[data-lens], .lens-unit')].flatMap(el => {
  const text = el.style.getPropertyValue('--lens-fringe')
  const drop = /drop-shadow/.test(el.style.filter) ? el.style.filter : ''
  if (!text && !drop) return []
  const r = el.getBoundingClientRect()
  // (Each shadow's x offset: its first length once its colour is set aside.)
  const shadows = text ? text.split(/,(?![^(]*\))/) : drop.match(/drop-shadow\((?:[^()]|\([^)]*\))*\)/g)
  const [redX, blueX] = shadows.map(one => Number(/(-?[\d.e-]+)px/.exec(one.replace(/rgba?\([^)]*\)/, ''))[1]))
  return [{ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, text, drop, redX, blueX, sharp: Boolean(el.closest('[data-lens-sharp]')) }]
}))

// The visible glass's middle region: well inside the edge band.
const centred = (f, W, H) => Math.abs(f.x - W / 2) + f.w / 2 < W * 0.3 && Math.abs(f.y - H / 2) + f.h / 2 < H * 0.3

for (const tier of ['full', 'lite']) {
  test(`${tier === 'lite' ? 'lite: ' : ''}the colour fringe is a thin edge band, live: edge blocks take it at rest and mid-drag, the middle never, red inward and blue outward (${tier})`, async ({ page }) => {
    test.skip(!EDGE_FRINGE, 'the colour fringe is off for now (glass.js EDGE_FRINGE)')
    test.setTimeout(60000 * (process.env.CI ? 3 : 1))
    const W = 2000
    const H = 1040
    await page.setViewportSize({ width: W, height: H })
    await page.addInitScript(t => { try { sessionStorage.setItem('lens-quality', t) } catch { /* private mode */ } }, tier)
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
    await expect(page.locator('html')).toHaveAttribute('data-quality', tier)
    await page.mouse.move(1000, 520)
    await page.keyboard.press('2')
    await page.waitForTimeout(3500)
    // Pushed so that neighbouring sections' content sits along the edges.
    await page.mouse.down()
    await page.mouse.move(1400, 700, { steps: 12 })
    // Mid-drag: still moving while it is read.
    const moving = (async () => { for (let i = 0; i < 12; i++) await page.mouse.move(1400 + i * 4, 700 + i * 2) })()
    const during = await fringed(page)
    await moving
    await page.mouse.up()
    await page.mouse.move(1000, 520)
    await page.waitForTimeout(3000)
    const rest = await fringed(page)
    for (const shown of [during, rest]) {
      expect(shown.length).toBeGreaterThan(0)
      // The middle of the glass never fringes; every fringed block reaches
      // into the band along the edge.
      expect(shown.filter(f => centred(f, W, H))).toEqual([])
      // Red inward, blue outward: left of the middle the blue is further left.
      for (const f of shown.filter(f => f.x + f.w / 2 < W * 0.2)) expect(f.blueX).toBeLessThan(f.redX)
      for (const f of shown.filter(f => f.x - f.w / 2 > W * 0.8)) expect(f.blueX).toBeGreaterThan(f.redX)
    }
    // Small: never more than the edge's offset (the lite tier less).
    const most = Math.max(...rest.map(f => Math.abs(f.redX)))
    expect(most).toBeLessThanOrEqual(tier === 'lite' ? 2.5 : 4.2)
    // A composed list never holds a bare "none" (it would void the shadow).
    expect(await page.evaluate(() => [...document.querySelectorAll('[data-lens], .lens-unit, .display')].filter(el => /none/.test(getComputedStyle(el).textShadow) && getComputedStyle(el).textShadow !== 'none').length)).toBe(0)
    // data-lens-sharp opts a block out.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('[data-lens]')) if (el.style.getPropertyValue('--lens-fringe') || /drop-shadow/.test(el.style.filter)) el.setAttribute('data-lens-sharp', '')
      document.dispatchEvent(new Event('lens:measure'))
    })
    await page.mouse.down()
    await page.mouse.move(1010, 525, { steps: 4 })
    await page.mouse.up()
    await page.waitForTimeout(2000)
    expect((await fringed(page)).filter(f => f.sharp && !f.text)).toEqual([])
  })
}

test('when the site keeps failing to arrive, the loading screen retries quietly three times, then asks for a reload', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.clock.install()
  await page.route('**/assets/*.js', route => route.abort())
  let loads = 0
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) loads++ })
  await page.goto('./', { waitUntil: 'commit' })
  const boot = page.locator('#boot')
  const hint = page.locator('.boot__hint')
  // BOOT_RETRY_MS: each wait in turn, then a reload, with no button anywhere.
  for (const wait of [8000, 16000, 32000]) {
    await expect(boot).toHaveAttribute('data-state', 'failed', { timeout: 8000 })
    await expect(hint).toContainText('it will keep trying')
    await expect(page.locator('#boot button')).toHaveCount(0)
    const before = loads
    await page.clock.fastForward(wait - 500)
    await page.waitForTimeout(200)
    expect(loads).toBe(before)
    await page.clock.fastForward(1000)
    await expect.poll(() => loads, { timeout: 8000 }).toBe(before + 1)
  }
  // After the third: no more promises, and no more reloads.
  await expect(boot).toHaveAttribute('data-state', 'failed', { timeout: 8000 })
  await expect(hint).toContainText('reload the page')
  const last = loads
  await page.clock.fastForward(120000)
  await page.waitForTimeout(500)
  expect(loads).toBe(last)
})

for (const [name, viewport] of [['board', { width: 1600, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  test(`the loading screen waits for the code, styles, fonts and the board's pictures; the views follow behind it (${name})`, async ({ page }) => {
    test.setTimeout(60000 * (process.env.CI ? 3 : 1))
    await page.setViewportSize(viewport)
    // Every picture held back: the screen stays (the board's pictures are
    // what it waits for: preload.ts), well short of its 20 s ceiling …
    const held = []
    await page.route(/\/assets\/.*\.(jpg|png|webp|avif)(\?|$)/, route => { held.push(route) })
    await page.goto('./')
    await page.waitForTimeout(4000)
    expect(await page.evaluate(() => Boolean(window.__booted))).toBe(false)
    await expect(page.locator('#boot')).toHaveCount(1)
    // … and goes once they arrive.
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    for (const route of held) await route.continue().catch(() => {})
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    // Behind it, in the background: every view's code, and every picture
    // (the views' own: a project's other screens, the résumé's pages).
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name).filter(url => /\/(ProjectView|CertView|DocView)-[^/]*\.js$/.test(url)).length), { timeout: 15000 }).toBe(3)
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource').filter(entry => /\.jpg(\?|$)/.test(entry.name)).length), { timeout: 30000 }).toBeGreaterThan(40)
    // And a picture the camera comes to is there.
    if (name === 'board') await page.mouse.move(800, 450)
    await page.keyboard.press('2')
    await page.waitForTimeout(1600)
    expect(await page.locator('#works img').evaluateAll(images => images.filter(image => image.getAttribute('src')).every(image => image.complete && image.naturalWidth > 0))).toBe(true)
  })
}

test('the loading screen fails without a box: only the corner label, the centre line and the message, in the same places as while loading', async ({ page }) => {
  for (const viewport of sizes) {
    await page.setViewportSize(viewport)
    const places = {}
    for (const state of ['loading', 'failed']) {
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      // (The app's entry never arrives: held while loading, refused to fail.)
      await page.route(/\/src\/main\.jsx|\/assets\/index-[^/]*\.js/, route => (state === 'failed' ? route.abort() : new Promise(() => {})))
      page.goto('./').catch(() => { })
      await expect(page.locator('#boot')).toHaveAttribute('data-state', state, { timeout: 8000 })
      const look = await page.evaluate(() => {
        const panel = document.querySelector('.boot__center')
        const style = getComputedStyle(panel)
        const shown = [document.querySelector('.boot__corner'), ...panel.children].filter(el => el.getBoundingClientRect().height > 0 && getComputedStyle(el).display !== 'none')
        return {
          box: [style.backgroundColor, style.boxShadow, style.borderTopWidth, style.paddingTop],
          shown: shown.map(el => (el.className.baseVal ?? el.className)),
          // (Where layout puts the centre line: it also bends with the glass by its own text.)
          line: (() => {
            const el = document.querySelector('.boot__status')
            const kept = el.style.transform
            el.style.transform = ''
            const r = el.querySelector('.boot__osd').getBoundingClientRect()
            el.style.transform = kept
            return [Math.round(r.left + r.width / 2 - innerWidth / 2), Math.round(r.top + r.height / 2 - innerHeight / 2)]
          })(),
          buttons: document.querySelectorAll('#boot button, .boot__retry').length,
        }
      })
      expect(look.box).toEqual(['rgba(0, 0, 0, 0)', 'none', '0px', '0px'])
      // The centre line alone while loading; a failure adds its sentence under it.
      expect(look.shown).toEqual(state === 'failed' ? ['boot__corner', 'boot__status', 'boot__hint'] : ['boot__corner', 'boot__status'])
      expect(look.buttons).toBe(0)
      // The line in the middle of the screen, in either state.
      for (const off of look.line) expect(Math.abs(off)).toBeLessThanOrEqual(2)
      places[state] = look.line.map(off => off + 0)
    }
    expect(places.failed).toEqual(places.loading)
    await expect(page.locator('.boot__sr')).toContainText(/no signal/i)
  }
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('typography: one plain face, the device\'s own, for everything; nothing downloaded, nothing glowing', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  const fonts = []
  page.on('request', request => { if (/\.woff2?$/.test(request.url())) fonts.push(request.url()) })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const faces = await page.evaluate(() => {
    const family = el => getComputedStyle(el).fontFamily.split(',')[0].replace(/"/g, '').trim()
    const els = [document.body, ...document.querySelectorAll('.display, .label, .plate__notes')]
    return {
      families: [...new Set(els.map(family))],
      // No caps, letter-spacing or glow put on by the styles.
      caps: els.filter(el => getComputedStyle(el).textTransform === 'uppercase').length,
      tracked: els.filter(el => parseFloat(getComputedStyle(el).letterSpacing) > 1).length,
      glowing: els.filter(el => getComputedStyle(el).textShadow !== 'none').length,
      stroked: els.filter(el => parseFloat(getComputedStyle(el).webkitTextStrokeWidth) > 0).length,
    }
  })
  expect(faces).toEqual({ families: ['system-ui'], caps: 0, tracked: 0, glowing: 0, stroked: 0 })
  expect(fonts).toEqual([])
})

test('with the colour fringe off, nothing on the glass carries red and blue: no text-shadow, drop-shadows or line copies, however it moves', async ({ page }) => {
  test.skip(EDGE_FRINGE, 'the colour fringe is on (glass.js EDGE_FRINGE)')
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  const colour = () => page.evaluate(() => [...document.querySelectorAll('[data-lens], .lens-unit, [data-lens-fringe]')].filter(el => el.style.getPropertyValue('--lens-fringe') || /drop-shadow/.test(el.style.filter)).length + document.querySelectorAll('.lens__line-fringe').length)
  for (const key of ['2', '6']) {
    await page.keyboard.press(key)
    await page.waitForTimeout(1500)
    await page.mouse.move(800, 450)
    await page.mouse.down()
    for (let i = 0; i < 15; i++) { await page.mouse.move(800 + 300 * Math.sin(i / 4), 450); await page.waitForTimeout(16) }
    expect(await colour()).toBe(0)
    await page.mouse.up()
    await page.waitForTimeout(800)
    expect(await colour()).toBe(0)
  }
})

test('flying to Contact keeps its email and links inside the glass, wherever the pointer leans', async ({ page }) => {
  for (const viewport of [{ width: 2000, height: 1040 }, { width: 938, height: 733 }]) {
    await page.setViewportSize(viewport)
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    for (const side of [0.98, 0.02]) {
      await page.mouse.move(viewport.width * side, viewport.height / 2)
      await page.keyboard.press('8')
      await page.waitForTimeout(3500)
      // Where the blocks lie before the glass bends them, against what the glass hides.
      const fit = await page.evaluate(() => {
        const inset = n => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--glass-${n}`))
        const flat = [...document.querySelectorAll('#contact [data-lens]')].map(el => {
          const kept = el.style.transform
          el.style.transform = ''
          const box = el.getBoundingClientRect()
          el.style.transform = kept
          return box
        }).filter(box => box.width > 0)
        return { left: Math.min(...flat.map(b => b.left)) - inset('left'), right: innerWidth - inset('right') - Math.max(...flat.map(b => b.right)) }
      })
      expect(fit.left).toBeGreaterThanOrEqual(-1)
      expect(fit.right).toBeGreaterThanOrEqual(-1)
    }
  }
})

test('under reduced motion the colour fringe stays, still: along the edge once scrolling settles, never in the middle', async ({ browser }) => {
  test.skip(!EDGE_FRINGE, 'the colour fringe is off for now (glass.js EDGE_FRINGE)')
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.addInitScript(() => { try { sessionStorage.setItem('lens-quality', 'full') } catch { /* private mode */ } })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.waitForFunction(() => window.__booted || !window.__boot, null, { timeout: 15000 }).catch(() => { })
  // (Nothing bends: no transforms on the blocks.)
  await scrollPage(page, 1500)
  await page.waitForTimeout(1200)
  const shown = await fringed(page)
  expect(shown.length).toBeGreaterThan(0)
  expect(shown.filter(f => centred(f, 1440, 900))).toEqual([])
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-lens]')].some(el => /matrix/.test(el.style.transform)))).toBe(false)
  await context.close()
})

test('the screen itself fringes in the band: a field edge splits red from blue at the glass edge, not in the middle', async ({ page }) => {
  test.skip(!EDGE_FRINGE, 'the colour fringe is off for now (glass.js EDGE_FRINGE)')
  const W = 2000
  const H = 1040
  await page.setViewportSize({ width: W, height: H })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(W / 2, H / 2)
  await page.keyboard.press('2')
  await page.waitForTimeout(3200)
  // The right edge of the field left of Works (a light field against the
  // blue screen Works keeps in the middle): x, and the middle of its height.
  const seam = () => page.evaluate(() => {
    const fields = document.querySelector('.lens__pictures').lensFields
    const works = document.querySelector('#works').getBoundingClientRect()
    const left = fields.filter(f => f.left + f.width < works.left && f.top < works.bottom && f.top + f.height > works.top)
    const f = left.sort((a, b) => b.left + b.width - (a.left + a.width))[0]
    return f ? { x: f.left + f.width, y: Math.max(f.top, works.top) + Math.min(f.height, works.height) / 2 } : null
  })
  const inset = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--glass-left')))
  // Moves the board so the seam lands at (x, H / 2).
  const place = async x => {
    for (let pass = 0; pass < 2; pass++) {
      const at = await seam()
      // (Close enough: a press that barely moves is a click, and would open a card.)
      if (Math.hypot(x - at.x, H / 2 - at.y) < 8) break
      await page.mouse.move(W / 2, H / 2)
      await page.mouse.down()
      await page.mouse.move(W / 2 + x - at.x, H / 2 + H / 2 - at.y, { steps: 20 })
      await page.waitForTimeout(200)
      await page.mouse.up()
      await page.mouse.move(W / 2, H / 2)
      await page.waitForTimeout(2500)
    }
  }
  // Where red and blue each cross half-way across the strongest edge of a
  // row of pixels (sub-pixel index).
  const crossing = bytes => {
    const n = bytes.length / 4
    const at = (i, c) => bytes[i * 4 + c]
    const lum = i => at(i, 0) + at(i, 1) + at(i, 2)
    let edge = 4
    for (let i = 4; i < n; i++) if (Math.abs(lum(i) - lum(i - 4)) > Math.abs(lum(edge) - lum(edge - 4))) edge = i
    edge -= 2
    const cross = c => {
      const from = Math.max(0, edge - 10)
      const to = Math.min(n - 1, edge + 10)
      const values = []
      for (let i = from; i <= to; i++) values.push(at(i, c))
      const mid = (Math.max(...values) + Math.min(...values)) / 2
      for (let i = 1; i < values.length; i++) if ((values[i - 1] - mid) * (values[i] - mid) <= 0 && values[i] !== values[i - 1]) return from + i - 1 + (mid - values[i - 1]) / (values[i] - values[i - 1])
      return NaN
    }
    return cross(0) - cross(2)
  }
  expect(await seam()).not.toBeNull()
  // At the left edge, in the band: blue sits outward, left of red, by pixels.
  // (The seam a little inside the visible edge; the samples start past the
  // rim's own black edge, the strongest in the row.)
  await place(inset + 30)
  const [band] = await screenPixels(page, [{ x: 26, y: H / 2 - 120, w: 200, h: 1 }])
  expect(crossing(band)).toBeGreaterThan(1.5)
  // The same seam well inside the glass: the colours meet.
  await place(W * 0.33)
  const [middle] = await screenPixels(page, [{ x: W * 0.33 - 120, y: H / 2 - 120, w: 240, h: 1 }])
  expect(Math.abs(crossing(middle))).toBeLessThan(0.5)
})

test('the home crease pattern takes red and blue copies only where it crosses the edge band', async ({ page }) => {
  test.skip(!EDGE_FRINGE, 'the colour fringe is off for now (glass.js EDGE_FRINGE)')
  await page.setViewportSize({ width: 2000, height: 1040 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(1000, 1000)
  await page.waitForTimeout(2500)
  const points = await page.evaluate(() => {
    const svg = document.querySelector('svg[data-lens-lines]')
    const paths = [...svg.querySelectorAll('.lens__line-fringe path')]
    const m = svg.getScreenCTM()
    return paths.flatMap(path => [...(path.getAttribute('d') || '').matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => {
      const p = new DOMPoint(Number(x), Number(y)).matrixTransform(m)
      return [p.x, p.y]
    }))
  })
  expect(points.length).toBeGreaterThan(0)
  // All of them near the glass's edge: within the band (5% of the short
  // side), the rim and the corners' rounding of the viewport's edge.
  const far = points.filter(([x, y]) => Math.min(x, 2000 - x, y, 1040 - y) > 140)
  expect(far).toEqual([])
})

test('the contact email is centred, sized from how it really renders (a share of its column), inside the glass', async ({ page }) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1870, height: 1270 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    if (viewport.width > 767) {
      await page.mouse.move(viewport.width / 2, viewport.height / 2)
      await page.keyboard.press('8')
    } else await page.evaluate(() => document.getElementById('contact').scrollIntoView())
    await page.waitForTimeout(3500)
    const look = await page.evaluate(() => {
      const mail = document.querySelector('.contact__mail')
      const inset = n => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--glass-${n}`))
      // (Where the lines lie flat, the bend set aside for the read.)
      const flat = el => {
        const all = [el, ...el.querySelectorAll('.lens-unit')]
        const kept = all.map(node => node.style.transform)
        all.forEach(node => { node.style.transform = '' })
        const box = el.getBoundingClientRect()
        all.forEach((node, i) => { node.style.transform = kept[i] })
        return box
      }
      const column = mail.getBoundingClientRect()
      const lines = [...mail.querySelectorAll('.contact__line')].map(flat)
      const fill = parseFloat(getComputedStyle(mail.closest('.contact')).getPropertyValue('--contact-mail-fill'))
      return {
        centred: lines.every(line => Math.abs((line.left + line.right) / 2 - (column.left + column.right) / 2) <= 1),
        fits: Math.max(...lines.map(line => line.width)) <= column.width * fill + 1,
        inside: lines.every(line => line.left >= inset('left') && line.right <= innerWidth - inset('right')),
      }
    })
    expect(look).toEqual({ centred: true, fits: true, inside: true })
  }
})

test('experience: after a flight every row, company column included, stays clear of the rim, and a centre block carries no blur', async ({ browser }) => {
  // (Two sizes, each flown to and read at rest.)
  test.setTimeout(90000)
  for (const [viewport, dpr] of [[{ width: 1534, height: 797 }, 1.67], [{ width: 1440, height: 900 }, 1]]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, serviceWorkers: 'block' })
    const page = await context.newPage()
    await page.addInitScript(() => { try { sessionStorage.setItem('lens-quality', 'full') } catch { /* private mode */ } })
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    await page.waitForFunction(() => window.__booted || !window.__boot, null, { timeout: 15000 }).catch(() => { })
    for (const side of [0.01, 0.99]) {
      await page.mouse.move(viewport.width / 2, viewport.height / 2)
      await page.keyboard.press('3')
      await page.waitForTimeout(1200)
      await page.mouse.move(viewport.width * side, viewport.height / 2)
      await page.waitForTimeout(3500)
      const look = await page.evaluate(() => {
        const inset = n => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--glass-${n}`))
        // (Where they lie flat, the bend set aside for the read.)
        const flat = el => {
          const all = [el, ...el.querySelectorAll('.lens-unit')]
          const kept = all.map(node => node.style.transform)
          all.forEach(node => { node.style.transform = '' })
          const box = el.getBoundingClientRect()
          all.forEach((node, i) => { node.style.transform = kept[i] })
          return box
        }
        const parts = [...document.querySelectorAll('.exp__row')].flatMap(row => [...row.children].map(flat))
        // A block in the middle of the glass, at rest: never the rim's blur.
        const centre = [...document.querySelectorAll('[data-lens]')].map(el => ({ el, box: el.getBoundingClientRect() }))
          .filter(({ box }) => box.width > 0 && Math.abs(box.left + box.width / 2 - innerWidth / 2) < innerWidth * 0.2 && Math.abs(box.top + box.height / 2 - innerHeight / 2) < innerHeight * 0.2)
        return {
          // FRAME_PAD (3.5% of the width) beyond what the glass hides.
          clear: Math.min(...parts.map(b => b.left)) >= inset('left') + innerWidth * 0.03 && innerWidth - Math.max(...parts.map(b => b.right)) >= inset('right') + innerWidth * 0.03,
          centreBlurred: centre.filter(({ el }) => /blur\(/.test(el.style.filter)).length,
          centres: centre.length,
        }
      })
      expect(look.clear).toBe(true)
      expect(look.centres).toBeGreaterThan(0)
      expect(look.centreBlurred).toBe(0)
    }
    await context.close()
  }
})

test('the scrolling page (phones) gets a weaker edge band, live while scrolling, never in the middle', async ({ browser }) => {
  test.skip(!EDGE_FRINGE, 'the colour fringe is off for now (glass.js EDGE_FRINGE)')
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.addInitScript(() => { try { sessionStorage.setItem('lens-quality', 'full') } catch { /* private mode */ } })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.waitForFunction(() => window.__booted || !window.__boot, null, { timeout: 15000 }).catch(() => { })
  await expect(page.locator('.lens')).toHaveAttribute('data-mode', 'page')
  const W = 390
  const H = 844
  for (const y of [900, 2400]) {
    await scrollPage(page, y)
    await page.waitForTimeout(800)
    const shown = await fringed(page)
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.filter(f => centred(f, W, H))).toEqual([])
    // Weaker than the board's: MOBILE_EDGE_FRINGE_SCALE (0.6) of its 4 px.
    expect(Math.max(...shown.map(f => Math.abs(f.redX)))).toBeLessThanOrEqual(2.5)
  }
  await context.close()
})

test('the colour fringe never uses SVG filters, and the glass keeps its full quality, however long it is explored', async ({ page }) => {
  // (Ten flights and drags: more than the default 30s.)
  test.setTimeout(120000 * (process.env.CI ? 3 : 1))
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  // While moving at most the fringe's drop-shadow pair (the rim's blur waits
  // for rest); at rest the blur and the pair.
  const pair = 'drop-shadow\\(rgba\\(\\d+, \\d+, \\d+, [\\d.]+\\) -?[\\d.e-]+px -?[\\d.e-]+px [\\d.e-]+px\\) drop-shadow\\(rgba\\(\\d+, \\d+, \\d+, [\\d.]+\\) -?[\\d.e-]+px -?[\\d.e-]+px [\\d.e-]+px\\)'
  const moving = new RegExp(`^(${pair})?$`)
  const still = new RegExp(`^(blur\\([\\d.]+px\\) ?)?(${pair})?$`)
  for (let round = 0; round < 2; round++) {
    for (const key of ['2', '3', '4', '5', '6', '7']) {
      await page.mouse.move(800, 450)
      await page.keyboard.press(key)
      await page.waitForTimeout(1500)
      await page.mouse.down()
      for (let i = 0; i < 25; i++) { await page.mouse.move(800 + 200 * Math.sin(i / 5), 450 + 100 * Math.cos(i / 7)); await page.waitForTimeout(16) }
      if (round === 1) expect((await page.evaluate(() => [...document.querySelectorAll('.lens [style*="filter"]')].map(el => el.style.filter).filter(Boolean))).filter(f => !moving.test(f))).toEqual([])
      await page.mouse.up()
      await page.waitForTimeout(600)
    }
  }
  await page.waitForTimeout(1500)
  expect(await page.locator('.lens filter').count()).toBe(0)
  const filters = await page.evaluate(() => [...document.querySelectorAll('.lens [style*="filter"]')].map(el => el.style.filter).filter(Boolean))
  expect(filters.filter(f => !still.test(f))).toEqual([])
  await expect(page.locator('.lens')).toHaveAttribute('data-surface', '')
})

test('works: Pungolay sa Panay is the sixth channel, and no two cards overlap on the board', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('#works .work')).toHaveCount(8)
  const boxes = await page.locator('#works .work').evaluateAll(cards => cards.map(card => ({ x: card.offsetLeft, y: card.offsetTop, w: card.offsetWidth, h: card.offsetHeight })))
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]]
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y
      expect(apart, `cards ${i + 1} and ${j + 1} overlap`).toBe(true)
    }
  }
  // Every card sits inside its section.
  const section = await page.locator('#works').evaluate(el => el.offsetHeight)
  for (const box of boxes) expect(box.y + box.h).toBeLessThanOrEqual(section)
  await page.mouse.move(720, 450)
  await page.keyboard.press('2')
  await page.waitForTimeout(2600)
  // (It sits below the first screen of works: focusing it flies the camera
  // there, as a keyboard user would bring it into view.)
  const card = page.getByRole('button', { name: 'Open Pungolay sa Panay' })
  await card.focus()
  await expect(card).toBeInViewport({ timeout: 4000 })
  await page.waitForTimeout(700)
  await card.click()
  const dialog = page.getByRole('dialog', { name: 'Pungolay sa Panay' })
  await expect(dialog).toBeVisible({ timeout: 5000 })
  // Six screenshots, each one loading as → steps to it.
  await expect(dialog.locator('.tv__count')).toHaveText('01 / 06')
  for (let at = 2; at <= 6; at++) {
    await page.keyboard.press('ArrowRight')
    await expect(dialog.locator('.tv__count')).toHaveText(`0${at} / 06`)
    await expect.poll(() => dialog.locator('.tv__shot img').evaluate(img => img.complete && img.naturalWidth > 0), { timeout: 4000 }).toBe(true)
  }
  await expect(dialog.locator('.tv__summary')).toContainText('webcam')
})

test('experience: named for what it holds, everywhere', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('#experience h2')).toHaveText('Experience')
  await expect(page.locator('.plate__callout a[href="#experience"]')).toContainText('Experience')
  expect(await page.evaluate(() => /leaderships?\b/i.test(document.body.innerText))).toBe(false)
})

test('keyboard: a skip link comes first, and each toolkit board is one stop', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to works' })
  await expect(skip).toBeFocused()
  await expect(skip).toHaveCSS('opacity', '1')
  await page.keyboard.press('Enter')
  await expect(page.locator('#works-title')).toBeFocused({ timeout: 3000 })
  // The next stop is the first project.
  await page.keyboard.press('Tab')
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', /^Open /)
  // The boards: one Tab stop each; ← → walk its squares.
  await expect(page.locator('.chess__sq[tabindex="0"]')).toHaveCount(await page.locator('.chess__board').count())
  const first = page.locator('.chess__board').first().locator('.chess__sq')
  await first.nth(0).focus()
  await page.keyboard.press('ArrowRight')
  await expect(first.nth(1)).toBeFocused()
  await expect(first.nth(1)).toHaveAttribute('tabindex', '0')
  await expect(first.nth(0)).toHaveAttribute('tabindex', '-1')
  await page.keyboard.press('End')
  await expect(first.last()).toBeFocused()
})

test('text bends word by word near the rim, so its lines arc with the glass', async ({ page }) => {
  await page.setViewportSize({ width: 2000, height: 1040 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(1000, 520)
  await page.keyboard.press('7')
  await page.waitForTimeout(2600)
  // Pull the craft list up against the top of the glass.
  await page.mouse.down()
  await page.mouse.move(1000, 120, { steps: 12 })
  await page.mouse.up()
  await page.mouse.move(1990, 1030)
  await page.waitForTimeout(1500)
  const lines = await page.evaluate(() => [...document.querySelectorAll('[data-pieces]')].flatMap(block => {
    // The pieces of the block's longest line.
    const units = [...block.querySelectorAll('.lens-unit')].filter(el => el.style.transform.startsWith('matrix') && !el.parentElement.closest('.lens-unit'))
    const rows = new Map()
    for (const el of units) rows.set(el.offsetTop, [...(rows.get(el.offsetTop) ?? []), el])
    const row = [...rows.values()].sort((p, q) => q.length - p.length)[0]
    if (!row || row.length < 3) return []
    const centres = row.map(el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })
    const [x0, y0] = centres[0]
    const [x1, y1] = centres[centres.length - 1]
    const [mx, my] = centres[centres.length >> 1]
    const leans = new Set(row.map(el => el.style.transform.match(/matrix\(([^)]+)\)/)[1].split(',')[1]))
    return [{ bow: Math.abs(my - (y0 + ((y1 - y0) * (mx - x0)) / (x1 - x0))), leans: leans.size, y: my }]
  }))
  expect(lines.length).toBeGreaterThan(0)
  // Each piece leans its own way, and a line near the rim bows off its chord.
  expect(lines.every(line => line.leans > 1)).toBe(true)
  expect(Math.max(...lines.filter(line => line.y < 300).map(line => line.bow))).toBeGreaterThan(1)
  // Links bent with their words are clicked where they show (once their
  // entrances, which clip them for a moment, have played).
  await page.keyboard.press('8')
  await page.waitForTimeout(2600)
  await expect(page.locator('.contact__foot a').first()).toBeInViewport({ timeout: 6000 })
  // (An entrance that has started, not just one with no clip yet: before it
  // starts there is none either.)
  await expect.poll(() => page.evaluate(() => {
    const blocks = [...document.querySelectorAll('.contact__foot [data-r]')]
    return blocks.some(el => el.matches('ul[data-shown]')) && blocks.every(el => !el.style.clipPath)
  }), { timeout: 8000 }).toBe(true)
  await page.waitForTimeout(600)
  const hits = await page.evaluate(() => [...document.querySelectorAll('a .lens-unit')].flatMap(unit => {
    // (Only what shows: a block still faded out or mid-entrance doesn't.)
    const gate = unit.closest('[data-r]')
    if (gate && (!gate.hasAttribute('data-shown') || gate.style.clipPath)) return []
    const r = unit.getBoundingClientRect()
    if (r.top < 40 || r.bottom > innerHeight - 40 || r.left < 40 || r.right > innerWidth - 40) return []
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return [hit?.closest('a') === unit.closest('a') ? true : `${unit.textContent || unit.tagName} → ${hit?.className?.baseVal ?? hit?.className} "${hit?.textContent?.slice(0, 16)}"`]
  }))
  expect(hits.length).toBeGreaterThan(0)
  expect(hits.filter(hit => hit !== true)).toEqual([])
})

test('the views draw their boxes curved, and typed text ends whole', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('2')
  await page.waitForTimeout(2600)
  // The works title re-types itself on hover, letter by letter, and ends whole.
  await page.locator('.work').first().hover()
  await page.waitForTimeout(1600)
  expect(await page.locator('.work').first().locator('.split-char').evaluateAll(list => list.length > 0 && list.every(el => el.style.visibility !== 'hidden'))).toBe(true)
  await page.mouse.move(720, 450)
  await page.getByRole('button', { name: 'Open Earth Arcade' }).click()
  const tv = page.getByRole('dialog', { name: 'Earth Arcade' })
  await expect(tv).toBeVisible({ timeout: 5000 })
  await page.waitForTimeout(2500)
  // Its title typed in, every letter showing.
  expect(await tv.locator('.tv__title .split-char').evaluateAll(list => list.length > 5 && list.every(el => el.style.visibility !== 'hidden'))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
  // A certificate's details bar is a curved box.
  await page.keyboard.press('6')
  await page.waitForTimeout(2600)
  await page.locator('.certs__open').first().click()
  await page.waitForTimeout(1800)
  await page.mouse.move(700, 440, { steps: 2 })
  const cert = page.getByRole('dialog')
  await expect(cert.locator('.surface--hud')).toHaveAttribute('d', /^M.+Z$/)
  await expect(cert.locator('.cert__hud')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  // Stepping on, the new title arrives.
  const before = await cert.locator('.cert__title').textContent()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => cert.locator('.cert__title').textContent(), { timeout: 3000 }).not.toBe(before)
})

test('full-screen views keep inside what the glass shows', async ({ page }) => {
  // (Two screen sizes, a project and a certificate each.)
  test.setTimeout(90000 * (process.env.CI ? 3 : 1))
  for (const viewport of [{ width: 1440, height: 900 }, { width: 2000, height: 1040 }]) {
    await page.setViewportSize(viewport)
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
    await page.mouse.move(viewport.width / 2, viewport.height / 2)
    // Every piece of a view's edge text shows inside the rim's window.
    const inside = selector => page.evaluate(sel => {
      const pieces = [...document.querySelectorAll(sel)].flatMap(el => [el, ...el.querySelectorAll('.lens-unit')])
      // (Text scrolled out of the notes' box isn't shown: it scrolls in,
      // inside the box, which is the part that must keep inside the glass.)
      const scrolledAway = el => {
        const box = el.parentElement?.closest('.tv__info')
        if (!box || box.scrollHeight <= box.clientHeight) return false
        const r = el.getBoundingClientRect()
        const b = box.getBoundingClientRect()
        return r.top >= b.bottom || r.bottom <= b.top
      }
      return pieces.filter(el => el.getClientRects().length && !scrolledAway(el)).every(el => {
        const r = el.getBoundingClientRect()
        return r.top >= 4 && r.bottom <= innerHeight - 4 && r.left >= 4 && r.right <= innerWidth - 4
      })
    }, selector)
    await page.keyboard.press('2')
    await page.waitForTimeout(2600)
    await page.getByRole('button', { name: 'Open Earth Arcade' }).evaluate(el => el.click())
    await expect(page.getByRole('dialog', { name: 'Earth Arcade' })).toBeVisible({ timeout: 5000 })
    await page.waitForTimeout(2500)
    expect(await inside('.tv__kicker, .tv__off, .tv__title, .tv__links')).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 4000 })
    await page.keyboard.press('6')
    await page.waitForTimeout(2600)
    await page.locator('.certs__open').first().evaluate(el => el.click())
    await page.waitForTimeout(1800)
    await page.mouse.move(viewport.width / 2 - 40, viewport.height / 2, { steps: 2 })
    expect(await inside('.cert__hud')).toBe(true)
    // And the certificate's box clears the details bar.
    const [image, hud] = await Promise.all([page.locator('.cert__image').boundingBox(), page.locator('.cert__hud').boundingBox()])
    expect(image.y + image.height).toBeLessThan(hud.y)
    await page.keyboard.press('Escape')
    // (It flies back onto its card first; a software-rendered browser under
    // a full suite's load can stretch that.)
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 15000 })
  }
})

test('hover follows the bent words: callout chips, and the beam redraws a link', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.waitForTimeout(1500)
  // A text block keeps its own stacking, so a callout's chip shows behind
  // its own words when pointed at.
  const works = page.getByRole('link', { name: /Works/ })
  await expect(works).toHaveCSS('isolation', 'isolate')
  await works.locator('.plate__name').hover()
  await expect(works.locator('.plate__chip')).toHaveCSS('clip-path', 'inset(0px)')
  const chipOnTop = await works.locator('.plate__chip').evaluate(chip => {
    const r = chip.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + 4, r.top + r.height / 2)
    return Boolean(hit && chip.closest('a').contains(hit))
  })
  expect(chipOnTop).toBe(true)
  // Pointed at, a link is redrawn by the beam: its pieces light left to right
  // and carry the line, then cool when the pointer leaves.
  await page.keyboard.press('8')
  await page.waitForTimeout(2600)
  // (A link's text that shows on the glass.)
  const spot = await page.evaluate(() => {
    const words = [...document.querySelectorAll('.contact__foot .link')].flatMap(link => {
      const units = [...link.querySelectorAll('.lens-unit:not(svg)')]
      return units.length ? units : [link]
    })
    for (const word of words) {
      const r = word.getBoundingClientRect()
      if (r.width && r.top > 60 && r.bottom < innerHeight - 60 && r.left > 60 && r.right < innerWidth - 60) {
        word.closest('.link').setAttribute('data-probe', '')
        return [r.left + r.width / 2, r.top + r.height / 2]
      }
    }
    return null
  })
  expect(spot).not.toBeNull()
  const link = page.locator('[data-probe]')
  // (The board leans towards the pointer on the way and holds still once it
  // is over the link: aim, let it settle, aim again, as a hand does.)
  const aim = () => link.evaluate(el => {
    const word = el.querySelector('.lens-unit:not(svg)') ?? el
    const r = word.getBoundingClientRect()
    return [r.left + r.width / 2, r.top + r.height / 2]
  })
  await page.mouse.move(spot[0], spot[1], { steps: 3 })
  for (let i = 0; i < 3 && !(await link.getAttribute('data-lit') === ''); i++) {
    await settled(page)
    const [x, y] = await aim()
    await page.mouse.move(x, y, { steps: 2 })
  }
  await expect(link).toHaveAttribute('data-lit', '')
  await expect.poll(() => link.evaluate(el => getComputedStyle(el.querySelector('.beam') ?? el).backgroundSize), { timeout: 2000 }).toBe('100% 1px')
  await page.mouse.move(720, 120, { steps: 3 })
  await expect(link).not.toHaveAttribute('data-lit', '')
  // No glitch, hop or retype handlers are left.
  expect(await page.locator('[data-hover]').count()).toBe(0)
})

test('works: a card shows its caption when pointed at or nearest the middle, as on ntch', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('2')
  await page.waitForTimeout(2600)
  await page.mouse.move(1430, 10)
  await expect.poll(() => page.locator('.work[data-near]').count(), { timeout: 3000 }).toBe(1)
  // (Once its short fade has settled.)
  await expect.poll(() => page.locator('.work').evaluateAll(cards => cards.every(card => getComputedStyle(card.querySelector('.work__caption')).opacity === (card.hasAttribute('data-near') ? '1' : '0'))), { timeout: 4000 }).toBe(true)
  // Pointed at: its caption shows.
  // (Held by its place: pointing at it can make it the near one, and a
  // ':not([data-near])' locator would then move on to another card.)
  const index = await page.locator('.work').evaluateAll(cards => cards.findIndex(card => !card.hasAttribute('data-near')))
  const other = page.locator('.work').nth(index)
  await other.locator('.work__image').hover({ force: true })
  await expect(other.locator('.work__caption')).toHaveCSS('opacity', '1')
})

test('zoomed out, the works are pictures only: no card shows its title', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(800, 450)
  await page.keyboard.press('2')
  await page.waitForTimeout(3000)
  await page.keyboard.down('Control')
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(60) }
  await page.keyboard.up('Control')
  await expect(page.locator('html')).toHaveAttribute('data-far', '')
  await page.locator('.work').first().hover({ force: true })
  await page.waitForTimeout(400)
  expect(await page.locator('.work__caption').evaluateAll(els => els.filter(el => getComputedStyle(el).opacity !== '0').length)).toBe(0)
})

test('the picture layer survives losing its WebGL context', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('2')
  await page.waitForTimeout(2600)
  await expect(page.locator('.lens')).toHaveAttribute('data-pictures', '')
  await page.locator('.lens__pictures').evaluate(async canvas => {
    const lose = canvas.getContext('webgl').getExtension('WEBGL_lose_context')
    lose.loseContext()
    await new Promise(resolve => setTimeout(resolve, 300))
    lose.restoreContext()
  })
  await expect(page.locator('.lens')).toHaveAttribute('data-pictures', '', { timeout: 4000 })
  await page.mouse.move(700, 440, { steps: 3 })
  await expect.poll(() => page.locator('.lens__pictures').evaluate(el => Number(el.dataset.drawn)), { timeout: 5000 }).toBeGreaterThan(0)
})

test('the camera keeps to the sections: dragged into an empty corner, it springs back', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('6')
  await page.waitForTimeout(2600)
  // From the lower right of the certificates, towards the empty board under
  // Contact.
  await page.mouse.move(1300, 800)
  await page.mouse.down()
  for (let i = 1; i <= 40; i++) await page.mouse.move(1300 - i * 25, 800 - i * 18)
  await page.mouse.up()
  await page.waitForTimeout(1600)
  // At rest the middle of the screen is on (or right beside) a section.
  const gap = await page.evaluate(() => {
    const W = window.innerWidth
    const H = window.innerHeight
    const [tx, ty] = document.querySelector('.page').style.transform.match(/-?[\d.]+(?=px)/g).map(Number)
    const z = Number(document.querySelector('.page').style.transform.match(/scale\(([\d.]+)\)/)[1])
    const cx = (W / 2 - tx) / z
    const cy = (H / 2 - ty) / z
    return Math.min(...[...document.querySelectorAll('[data-cluster-key]')].map(el => {
      const x = el.offsetLeft
      const y = el.offsetTop
      const dx = Math.max(x - cx, 0, cx - x - el.offsetWidth) / W
      const dy = Math.max(y - cy, 0, cy - y - el.offsetHeight) / H
      return Math.max(dx, dy)
    }))
  })
  expect(gap).toBeLessThanOrEqual(0.12)
})

test('long names never leave their bar: they swipe instead', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('6')
  await page.waitForTimeout(2600)
  // (The twelfth certificate is on the second page.)
  await page.locator('.certs__pager').getByRole('button', { name: 'Next page of certificates' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.certs__pager .tv__count')).toHaveText('02 / 02')
  const card = page.locator('[data-cert="11"] .certs__open')
  await card.focus()
  await page.waitForTimeout(1200)
  await card.click()
  const cert = page.getByRole('dialog')
  await expect(cert).not.toHaveAttribute('data-flying', '', { timeout: 4000 })
  await page.mouse.move(700, 440, { steps: 2 })
  // One line, the long name swiping; the steps as in a project's channel.
  const hud = cert.locator('.cert__hud')
  await expect(hud.locator('.tv__count')).toHaveText('12 / 13')
  await expect(hud.locator('.cert__name')).toHaveAttribute('data-overflow', '')
  expect(await hud.evaluate(el => el.offsetHeight / parseFloat(getComputedStyle(el).fontSize))).toBeLessThan(3.2)
  expect(await hud.locator('.marquee__text').evaluate(el => getComputedStyle(el).animationName)).toBe('marquee-swipe')
  // A name that fits holds still (the step's count never swipes).
  expect(await hud.locator('.tv__nav .marquee').count()).toBe(0)
})

test('every label follows the curve: section labels word by word, plate callouts letter by letter', async ({ page }) => {
  await page.setViewportSize({ width: 2000, height: 1040 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  // No label on the board bends as one slab, except the few whose text
  // changes live (data-lens-whole).
  expect(await page.locator('.lens .label[data-lens=""]:not([data-lens-whole])').count()).toBe(0)
  // The plate's callouts type themselves in, letter by letter, each a piece.
  await expect.poll(() => page.locator('.plate__name').evaluateAll(names => names.every(el => el.querySelectorAll('.lens-unit').length === el.textContent.replace(/\s/g, '').length && !el.querySelector('[style*="hidden"]')))).toBe(true)
  // Fly to Experience: its label lands against the top of the glass.
  await page.mouse.move(1000, 520)
  await page.locator('.plate__callout a[href="#experience"]').click()
  await page.waitForTimeout(3000)
  await page.mouse.move(1000, 900)
  const label = page.locator('#experience p.label')
  await expect(label).toHaveText('[02] experience — roles & recognition', { timeout: 6000 })
  await expect.poll(() => label.evaluate(el => {
    const words = [...el.querySelectorAll('.lens-word')]
    const leans = new Set(words.map(w => w.style.transform.match(/matrix\(([^)]+)\)/)?.[1].split(',')[1]))
    return words.length === 6 && words.every(w => w.style.visibility !== 'hidden') && leans.size > 1
  }), { timeout: 8000 }).toBe(true)
})

test('fast navigation never leaves content half-built: a flight builds its section on the way, what it passes simply shows', async ({ page }) => {
  await page.setViewportSize({ width: 2000, height: 1040 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(1000, 520)
  for (const key of ['2', '6', '3', '8']) {
    await page.keyboard.press(key)
    await page.waitForTimeout(300)
  }
  await page.waitForTimeout(1300)
  // Nothing in view is still waiting for its entrance, or caught mid-way.
  const unfinished = await page.evaluate(() => [...document.querySelectorAll('.lens [data-r]')].filter(el => {
    const r = el.getBoundingClientRect()
    if (!(r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)) return false
    return !el.hasAttribute('data-shown') || (el.style.clipPath && el.style.clipPath !== 'none')
  }).map(el => `${el.className || el.tagName} ${el.dataset.r}`))
  expect(unfinished).toEqual([])
})

test('a project\'s notes: a tuning-dial rail and a cue, lines typing out at the edges, bullets bent with their lines, screenshots change like a channel', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('2')
  await page.waitForTimeout(2400)
  await page.getByRole('button', { name: 'Open Pungolay sa Panay' }).evaluate(el => el.click())
  const dialog = page.getByRole('dialog', { name: 'Pungolay sa Panay' })
  await expect(dialog.locator('.tv__title')).toHaveText('Pungolay sa Panay', { timeout: 6000 })
  await page.waitForTimeout(1600)
  const notes = dialog.locator('.tv__notes')
  const info = dialog.locator('.tv__info')
  // More than fits: the rail and the cue show.
  await expect(notes).toHaveAttribute('data-scrollable', '')
  await expect(dialog.locator('.tv__rail')).toHaveCSS('opacity', '1')
  await expect(dialog.locator('.tv__more')).not.toHaveCSS('opacity', '0')
  // Each bullet is a bend piece, on its line's first row.
  const dots = await dialog.locator('.tv__mine li').evaluateAll(items => items.map(li => {
    const dot = li.querySelector('.tv__dot')
    const word = li.querySelector('.lens-word') ?? li
    const a = dot.getBoundingClientRect()
    const b = word.getBoundingClientRect()
    return { unit: dot.classList.contains('lens-unit'), off: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2), half: b.height / 2 }
  }))
  expect(dots.length).toBeGreaterThan(0)
  expect(dots.every(dot => dot.unit && dot.off < dot.half)).toBe(true)
  // Scrolled down, the title near the top edge has typed itself out…
  // (Its first line: at 900 px the notes scroll less than the title's
  // height, so only that line ever reaches the top edge.)
  const titleHidden = () => dialog.locator('.tv__title').evaluate(el => {
    // (Lines by where they lie on screen: each letter's offsetTop is its word's.)
    const units = [...el.querySelectorAll('.lens-unit')].map(unit => ({ unit, top: unit.getBoundingClientRect().top }))
    const top = Math.min(...units.map(u => u.top))
    const first = units.filter(u => u.top - top < el.getBoundingClientRect().height / 4)
    return first.length > 0 && first.length < units.length && first.every(u => u.unit.style.visibility === 'hidden')
  })
  await info.evaluate(el => { el.scrollTop = el.scrollHeight })
  await expect.poll(titleHidden).toBe(true)
  // …and types back in when scrolled back.
  await info.evaluate(el => { el.scrollTop = 0 })
  await expect.poll(titleHidden).toBe(false)
  await expect.poll(() => dialog.locator('.tv__title').evaluate(el => [...el.querySelectorAll('.lens-unit')].some(unit => unit.style.visibility === 'hidden'))).toBe(false)
  // At the end, the knob is at the bottom and the cue goes.
  await info.evaluate(el => { el.scrollTop = el.scrollHeight })
  await expect(notes).toHaveAttribute('data-end', '')
  await expect(dialog.locator('.tv__more')).toHaveCSS('opacity', '0')
  // → : the picture collapses to a line (clipped), then opens on the next.
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => dialog.locator('.tv__screen').evaluate(el => el.style.clipPath)).toMatch(/inset/)
  await expect(dialog.locator('.tv__count')).toHaveText('02 / 06')
  await expect.poll(() => dialog.locator('.tv__screen').evaluate(el => el.style.clipPath)).toBe('')
})

test('no block is ever blurred, at rest or moving, and no layer is promised a filter', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('5')
  await page.waitForTimeout(2600)
  // At rest nothing softens, the rim's edge included (warp.js SOFTEN = 0).
  await page.waitForTimeout(1500)
  expect(await page.locator('[data-lens], .lens-unit').evaluateAll(blocks => blocks.filter(el => /blur\(/.test(el.style.filter)).length)).toBe(0)
  expect(await page.locator('[data-lensing]').evaluateAll(els => els.filter(el => /filter/.test(getComputedStyle(el).willChange)).length)).toBe(0)
  // Dragging: no block carries a filter.
  await page.mouse.down()
  let blurred = 0
  for (let i = 0; i < 30; i++) {
    await page.mouse.move(720 + 200 * Math.sin(i / 5), 450, { steps: 2 })
    if (i > 10) blurred = Math.max(blurred, await page.locator('[data-lens]').evaluateAll(blocks => blocks.filter(el => /blur\(/.test(el.style.filter)).length))
  }
  await page.mouse.up()
  expect(blurred).toBe(0)
})

test('lite: a session dropped to lite and the lowest GL step comes back once the board runs fast again', async ({ page }) => {
  test.skip(process.env.PLAYWRIGHT_REQUIRE_HARDWARE_GPU !== '1', 'recovery needs a GPU: a software renderer starts lite and stays')
  test.setTimeout(120000 * (process.env.CI ? 3 : 1))
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    sessionStorage.setItem('lens-quality', 'lite')
    sessionStorage.setItem('lens-surface-step-2', '4')
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await expect(page.locator('html')).toHaveAttribute('data-quality', 'lite')
  await expect(page.locator('.lens__pictures')).toHaveAttribute('data-step', '4')
  await page.mouse.move(720, 450)
  // Still for a moment first, past the warm-up: that is when the screen's own
  // frame time is read (quality.ts: screenFrame), and headless Chrome's is
  // often 30 Hz, which no frame can beat.
  await page.waitForTimeout(4500)
  // Keep the board moving (fast, on a GPU) until both have stepped back up.
  const recovered = () => page.evaluate(() => document.documentElement.dataset.quality === 'full' && document.querySelector('.lens__pictures')?.dataset.step === '0')
  await page.mouse.down()
  for (let i = 0; i < 3000 && !(i % 50 === 0 && await recovered()); i++) await page.mouse.move(720 + 300 * Math.sin(i / 12), 450 + 120 * Math.cos(i / 17))
  await page.mouse.up()
  expect(await recovered()).toBe(true)
})

test('typing moves a letter at a time, and the availability line is whole again whenever it comes back into view', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
  await page.mouse.move(720, 450)
  // A section label typing in: its caret sits on one letter, not a word.
  await page.keyboard.press('7')
  await expect.poll(() => page.evaluate(() => {
    const caret = document.querySelector('.label [data-caret]')
    return caret ? caret.classList.contains('type-char') && caret.textContent.length === 1 : null
  }), { timeout: 4000, intervals: [16] }).toBe(true)
  // The availability line, mid-erase, leaves the view; back, it is whole.
  await page.keyboard.press('5')
  await page.waitForTimeout(2400 + 5300)
  await page.keyboard.press('1')
  await page.waitForTimeout(1600)
  await page.keyboard.press('5')
  await page.waitForTimeout(300)
  const hidden = await page.locator('.about__open [data-lens-chars]').evaluate(el => [...el.querySelectorAll('.split-char')].filter(c => c.style.visibility === 'hidden' || c.closest('[style*="hidden"]')).length)
  expect(hidden).toBe(0)
})

test('on a phone nothing runs past its column: no sideways scroll, and every heading\'s longest word fits', async ({ page }) => {
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
    const report = await page.evaluate(() => {
      const column = el => { const c = el.closest('[data-cluster-key]'); const cs = getComputedStyle(c); return c.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) }
      const widest = el => {
        const cs = getComputedStyle(el)
        let max = 0
        for (const word of el.textContent.trim().split(/\s+/)) {
          const probe = document.createElement('span')
          probe.textContent = word
          Object.assign(probe.style, { position: 'fixed', left: '-9999px', whiteSpace: 'nowrap', font: cs.font, letterSpacing: cs.letterSpacing, textTransform: cs.textTransform })
          document.body.appendChild(probe)
          max = Math.max(max, probe.getBoundingClientRect().width)
          probe.remove()
        }
        return max
      }
      const over = [...document.querySelectorAll('.work__title, .about__statement, .contact__line, .exp__title, .works__title, .craft__title, .certs__title')].filter(el => widest(el) > column(el) + 1).map(el => el.textContent.trim().slice(0, 20))
      const boxes = [...document.querySelectorAll('.plate__specimen, .hero__word, .contact__foot')].filter(el => el.offsetWidth > column(el) + 1).map(el => el.className)
      return { sideways: document.documentElement.scrollWidth - innerWidth, over, boxes }
    })
    expect(report).toEqual({ sideways: 0, over: [], boxes: [] })
  }
})

test('a works card\'s boxed chip bows with its words, its text never sliding off its box', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const chips = page.locator('.work__caption .label')
  await expect.poll(() => chips.evaluateAll(list => list.length > 0 && list.every(el => el.querySelector('.lens-word')))).toBe(true)
  // (The box is its words' own backs: each reaches round its word, and as far
  // as the next one's, so there is no gap for a word to show through.)
  expect(await chips.evaluateAll(list => list.flatMap(chip => {
    const words = [...chip.querySelectorAll('.lens-word')].map(el => {
      const back = getComputedStyle(el, '::before')
      return { left: el.offsetLeft, right: el.offsetLeft + el.offsetWidth, over: -parseFloat(back.top), before: -parseFloat(back.left), after: -parseFloat(back.right), paint: back.backgroundColor }
    })
    return words.filter((word, at) => {
      const next = words[at + 1]
      return !/^rgb\(/.test(word.paint) || word.over <= 0 || word.before <= 0 || word.after <= 0 || (next && next.left - next.before > word.right + word.after)
    }).map(() => chip.textContent)
  }))).toEqual([])
})

test('on a phone the toolkit folds into a narrower checker, every tool\'s name whole under its icon', async ({ page }) => {
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 8000 })
    const report = await page.evaluate(() => {
      const squares = [...document.querySelectorAll('.chess__sq')]
      return {
        cut: squares.filter(s => { const t = s.querySelector('.chess__tag'); return t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1 }).map(s => s.getAttribute('aria-label')),
        overlap: squares.filter(s => s.querySelector('.chess__tag').getBoundingClientRect().top < s.querySelector('.chess__piece').getBoundingClientRect().bottom - 1).map(s => s.getAttribute('aria-label')),
        // (Light squares only: rank + file always the same parity.)
        offChecker: squares.filter(s => { const cs = getComputedStyle(s); return (Number(cs.gridRowStart) + Number(cs.gridColumnStart)) % 2 !== 0 }).length,
        tooWide: [...document.querySelectorAll('.chess__board')].filter(b => b.offsetWidth > b.parentElement.clientWidth + 1).length,
      }
    })
    expect(report).toEqual({ cut: [], overlap: [], offChecker: 0, tooWide: 0 })
  }
})

for (const size of PHONES) {
  test(`${size.name}: on the board by finger the works stack, nothing pins, and a card opens by a tap`, async ({ browser }) => {
    const context = await touchContext(browser, size)
    const page = await context.newPage()
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    // (Nothing scrolls on the board to slide a row: the cards stack.)
    await expect(page.locator('.works__pin')).toHaveCSS('position', 'static')
    const tops = await page.locator('.works__track .work').evaluateAll(cards => cards.map(card => Math.round(card.offsetTop)))
    expect(new Set(tops).size).toBe(tops.length)
    await expect(page.locator('.works__progress')).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await tapOn(page, page.locator('.work').nth(3).locator('.work__image'))
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 5000 })
    await context.close()
  })
}

test('phones, reduced motion: the works stack, nothing pins', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('.works__pin')).toHaveCSS('position', 'static')
  const tops = await page.locator('.works__track .work').evaluateAll(cards => cards.map(card => Math.round(card.offsetTop)))
  expect(new Set(tops).size).toBe(tops.length)
  await context.close()
})

const zoomOf = page => page.locator('.page').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a)

for (const size of PHONES) {
  test(`${size.name}: opening a document zooms the board in, the static stays under the rim, closing zooms back out`, async ({ browser }) => {
    const context = await touchContext(browser, size)
    const page = await context.newPage()
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    const before = await zoomOf(page)
    await tapOn(page, page.locator('#experience [data-doc-link]').first())
    await expect.poll(() => zoomOf(page), { timeout: 3000 }).toBeGreaterThan(before * 1.2)
    // (The static is in the glass's fixed view, which the rim covers.)
    const under = await page.evaluate(() => {
      const view = document.querySelector('.screen-static').closest('.lens__view')
      return Boolean(view) && getComputedStyle(view).position === 'fixed' && (Number(getComputedStyle(view).zIndex) || 0) < Number(getComputedStyle(document.querySelector('.lens__rim')).zIndex)
    })
    expect(under, 'the static sits under the rim').toBe(true)
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5000 })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 5000 })
    await expect.poll(() => zoomOf(page), { timeout: 4000 }).toBeLessThan(before * 1.05)
    await context.close()
  })

  test(`${size.name}: the contact links sit inside the screen, every section breathes, and no text splits mid-drag`, async ({ browser }) => {
    const context = await touchContext(browser, size)
    const page = await context.newPage()
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    // (Text is split into its bend pieces ahead, behind the loading screen:
    // none is split while moving. Text not drawn at this size waits until it is.)
    await expect.poll(() => page.locator('[data-lens="words"]:not([data-split])').evaluateAll(list => list.filter(el => el.getClientRects().length).length), { timeout: 8000 }).toBe(0)
    const units = await page.locator('.lens-unit').count()
    await bring(page, page.locator('.contact__foot'), { fly: false })
    await page.waitForTimeout(600)
    expect(await page.locator('.lens-unit').count()).toBe(units)
    for (const box of await page.locator('.contact__foot a').evaluateAll(links => links.map(a => { const r = a.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }))) {
      expect(box.left).toBeGreaterThanOrEqual(0)
      expect(box.right).toBeLessThanOrEqual(size.width)
      expect(box.bottom).toBeLessThanOrEqual(size.height)
    }
    for (const id of ['experience', 'contributions', 'about', 'certificates', 'craft', 'contact']) {
      const gap = await page.locator(`#${id}`).evaluate(section => {
        // (As laid out: on the glass the label is bent and the section isn't.)
        const top = el => { let y = 0; for (let node = el; node; node = node.offsetParent) y += node.offsetTop; return y }
        return top(section.querySelector('.label')) - top(section)
      })
      expect(gap, `#${id}'s label clear of the divider above`).toBeGreaterThanOrEqual(32)
    }
    await context.close()
  })
}

for (const size of PHONES) {
  test(`${size.name}: a certificate keeps its bar after a rest, and zooms by key, button, Esc and pinch`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    await tapOn(page, page.locator('.certs__open').nth(2))
    await expect(page.getByRole('dialog')).toBeVisible()
    // Resting: the bar and its curved box stay.
    await page.waitForTimeout(3000)
    const bar = await page.evaluate(() => [getComputedStyle(document.querySelector('.cert__hud')).opacity, getComputedStyle(document.querySelector('.cert__hud')).filter, getComputedStyle(document.querySelector('.surface--hud')).opacity, (document.querySelector('.surface--hud').getAttribute('d') || '').length])
    expect(bar.slice(0, 3)).toEqual(['1', 'none', '1'])
    expect(bar[3]).toBeGreaterThan(10)
    const width = () => page.locator('.cert__image').evaluate(el => el.getBoundingClientRect().width)
    const whole = await width()
    await page.keyboard.press('+')
    await expect.poll(width).toBeGreaterThan(whole * 1.4)
    expect(await page.locator('.cert__stage').evaluate(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight)).toBe(true)
    // Esc steps back to the whole certificate first, the view still open.
    await page.keyboard.press('Escape')
    await expect.poll(width).toBeLessThan(whole * 1.05)
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await expect.poll(width).toBeGreaterThan(whole * 1.4)
    await page.keyboard.press('0')
    await expect.poll(width).toBeLessThan(whole * 1.05)
    // Two fingers spread: it zooms in.
    const at = (d, x = size.width / 2, y = size.height * 0.4) => [{ x: x - d / 2, y, id: 1 }, { x: x + d / 2, y, id: 2 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(80) })
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(80 + i * 15) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(width).toBeGreaterThan(whole * 1.4)
    await page.keyboard.press('0')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 6000 })
    await context.close()
  })

  test(`${size.name}: an enlarged screenshot changes without static, and zooms by key, button, Esc and pinch`, async ({ browser }) => {
    const context = await touchContext(browser, size)
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    await tapOn(page, page.getByRole('button', { name: 'Open Quarto' }))
    const dialog = page.getByRole('dialog', { name: 'Quarto' })
    await expect(dialog).toBeVisible()
    await page.getByRole('tab', { name: 'Screenshots' }).tap()
    await expect(dialog.locator('.tv__media')).toBeVisible()
    await page.waitForTimeout(500)
    // No static over the screenshots, small or enlarged.
    await expect(dialog.locator('.static')).toHaveCount(0)
    const screen = await dialog.locator('.tv__screen').boundingBox()
    await page.touchscreen.tap(screen.x + screen.width / 2, screen.y + screen.height / 2)
    await expect(dialog.locator('.tv__lightbox')).toBeVisible()
    await expect(dialog).not.toHaveAttribute('data-enlarging', '', { timeout: 4000 })
    await expect(dialog.locator('.static')).toHaveCount(0)
    const width = () => dialog.locator('.tv__bigshot').evaluate(el => el.getBoundingClientRect().width)
    const whole = await width()
    // Keys and the bar's buttons zoom in; the stage then scrolls.
    await page.keyboard.press('+')
    await expect.poll(width).toBeGreaterThan(whole * 1.4)
    expect(await dialog.locator('.tv__stage').evaluate(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight)).toBe(true)
    // Esc steps back to the whole screenshot first, still enlarged.
    await page.keyboard.press('Escape')
    await expect.poll(width).toBeLessThan(whole * 1.05)
    await expect(dialog.locator('.tv__lightbox')).toBeVisible()
    await dialog.getByRole('button', { name: 'Zoom in' }).tap()
    await expect.poll(width).toBeGreaterThan(whole * 1.4)
    await expect(dialog.locator('.tv__zoom .doc__zoom-level')).toHaveText('150%')
    await dialog.getByRole('button', { name: 'Zoom out' }).tap()
    await expect.poll(width).toBeLessThan(whole * 1.05)
    // Two fingers spread: it zooms in; pinched together: back out.
    const at = (d, x = size.width / 2, y = size.height * 0.4) => [{ x: x - d / 2, y, id: 1 }, { x: x + d / 2, y, id: 2 }]
    const pinch = async (from, to) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) })
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * i) / 8) })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await pinch(80, 200)
    await expect.poll(width).toBeGreaterThan(whole * 1.4)
    await pinch(200, 80)
    await expect.poll(width).toBeLessThan(whole * 1.05)
    // Zoomed in, the next screenshot arrives whole.
    await page.keyboard.press('+')
    await expect.poll(width).toBeGreaterThan(whole * 1.4)
    await dialog.getByRole('button', { name: 'Next screenshot' }).tap()
    await expect(dialog.locator('.tv__lightbox .tv__count')).toHaveText('02 / 08')
    await expect.poll(width).toBeLessThan(whole * 1.05)
    await expect(dialog.locator('.tv__zoom .doc__zoom-level')).toHaveText('100%')
    await page.keyboard.press('Escape')
    await expect(dialog.locator('.tv__lightbox')).toHaveCount(0, { timeout: 4000 })
    await expect(dialog).toBeVisible()
    await context.close()
  })

  test(`${size.name}: the résumé zooms by button and pinch, drawn sharp`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    await tapOn(page, page.locator('#experience [data-doc-link]').first())
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 6000 })
    const pageBox = page.locator('.doc__page').first()
    const width = () => pageBox.evaluate(el => el.getBoundingClientRect().width)
    // Drawn at the screen's sharpness (2x here), not 1x.
    await expect.poll(() => pageBox.evaluate(el => { const c = el.querySelector('canvas'); return c ? c.width / c.getBoundingClientRect().width : 0 }), { timeout: 6000 }).toBeGreaterThan(1.5)
    const whole = await width()
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await expect.poll(width).toBeGreaterThan(whole * 1.4)
    await page.keyboard.press('0')
    await expect.poll(width).toBeLessThan(whole * 1.05)
    const at = d => [{ x: size.width / 2 - d / 2, y: size.height * 0.4, id: 1 }, { x: size.width / 2 + d / 2, y: size.height * 0.4, id: 2 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(80) })
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(80 + i * 15) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(width).toBeGreaterThan(whole * 1.4)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 6000 })
    await context.close()
  })
}

for (const size of PHONES) {
  test(`${size.name}: opening the résumé zooms in on its name; the page sits centred above the bar, and zoomed keeps a margin to the glass`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: true, isMobile: true })
    const page = await context.newPage()
    // (Word by word: calm, while the page zooms the name's whole row is bent,
    // and its box reads where the bend carries the row, not where the zoom
    // aimed. On screen the words are in the same place either way.)
    await page.addInitScript(() => sessionStorage.setItem('lens-calm-pin', 'off'))
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    const link = page.locator('#experience [data-doc-link="resume"]')
    // Where the name lands as the screen zooms in (just before the static cut).
    const name = link.locator('[data-zoom-on]')
    await bring(page, link)
    const flat = (await name.boundingBox()).width
    await tapOn(page, link)
    await page.waitForTimeout(800)
    const box = await name.boundingBox()
    // (Zoomed on the name, not the whole row: it fills much of the glass, and
    // stays inside it. Centred as far as its section reaches: the board
    // never shows the open board past a section's edge, so a name near the
    // section's left edge lands left of the middle on a wide screen.)
    const inset = await page.evaluate(() => ['left', 'right'].map(side => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--glass-${side}`)) || 0))
    expect(box.width, 'the zoom closes in on the name').toBeGreaterThan(flat * 2)
    expect(box.x, 'the name inside the glass').toBeGreaterThanOrEqual(inset[0])
    expect(box.x + box.width, 'the name inside the glass').toBeLessThanOrEqual(size.width - inset[1])
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 6000 })
    await page.waitForTimeout(600)
    const place = () => page.evaluate(() => {
      const style = getComputedStyle(document.documentElement)
      const top = parseFloat(style.getPropertyValue('--glass-top')) || 0
      const left = parseFloat(style.getPropertyValue('--glass-left')) || 0
      const right = innerWidth - (parseFloat(style.getPropertyValue('--glass-right')) || 0)
      const p = document.querySelector('.doc__page').getBoundingClientRect()
      const bar = document.querySelector('.doc__hud').getBoundingClientRect()
      return { mid: (p.top + p.bottom) / 2, room: (top + bar.top) / 2, top, left, right, page: { left: p.left, top: p.top, right: p.right }, fits: p.bottom <= bar.top }
    })
    const whole = await place()
    // (A page taller than the room scrolls from its top instead.)
    if (whole.fits) expect(Math.abs(whole.mid - whole.room), 'centred in the room above the bar').toBeLessThan(size.height * 0.02)
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await page.getByRole('button', { name: 'Zoom in' }).click()
    const strip = page.locator('.doc__strip')
    await strip.evaluate(el => { el.scrollLeft = 0; el.scrollTop = 0 })
    await page.waitForTimeout(300)
    const start = await place()
    expect(start.page.left - start.left, 'a margin before the left edge').toBeGreaterThan(size.width * 0.02)
    expect(start.page.top - start.top, 'and the top').toBeGreaterThan(size.width * 0.02)
    await strip.evaluate(el => { el.scrollLeft = el.scrollWidth })
    await page.waitForTimeout(300)
    const end = await place()
    expect(end.right - end.page.right, 'and the right').toBeGreaterThan(size.width * 0.02)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 6000 })
    await context.close()
  })

  test(`${size.name}: a project fits one screen, never scrolling: it opens on its description, scrolling by finger in its box, its links and the other projects always in view; its screenshot centred on the other tab`, async ({ browser }) => {
    const context = await touchContext(browser, size)
    const page = await context.newPage()
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    await tapOn(page, page.locator('#works .work').first().locator('button, a').first())
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 8000 })
    await page.waitForTimeout(1800)
    const glass = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement)
      const side = name => parseFloat(style.getPropertyValue(`--glass-${name}`)) || 0
      return { left: side('left'), right: innerWidth - side('right'), top: side('top'), bottom: innerHeight - side('bottom') }
    })
    const still = () => page.locator('.tv__picture').evaluate(el => el.scrollHeight <= el.clientHeight + 1)
    expect(await still(), 'the view never scrolls').toBe(true)
    // It opens on the description (the first tab).
    const tabs = page.getByRole('tab')
    await expect(tabs).toHaveText(['Description', 'Screenshots'])
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.tv__summary')).toBeVisible()
    await expect(page.locator('.tv__media')).toBeHidden()
    // Its type stays easy to read; what doesn't fit scrolls by finger, in
    // its own box (the view around it stays put).
    const info = page.locator('.tv__info')
    expect(Number(await info.evaluate(el => el.style.getPropertyValue('--tv-fit')))).toBeGreaterThanOrEqual(0.85)
    const over = await info.evaluate(el => el.scrollHeight - el.clientHeight)
    if (over > 1) {
      await expect(page.locator('.tv__more')).toBeVisible()
      const box = await info.boundingBox()
      const y = Math.min(box.y + box.height, glass.bottom) - 60
      await touchDrag(page, 0, -Math.min(250, box.height / 2), { from: [box.x + box.width / 2, y] })
      // (How much there is to scroll depends on the machine's font.)
      await expect.poll(() => info.evaluate(el => el.scrollTop), { timeout: 3000 }).toBeGreaterThan(Math.min(40, over * 0.6))
      expect(await still(), 'only the notes scroll').toBe(true)
      await info.evaluate(el => { el.scrollTop = 0 })
    }
    // Its links and the other projects show, inside the glass, on both tabs.
    const shown = async () => {
      for (const sel of ['.tv__top .tv__links a', '.tv__tuner']) {
        // (Its words: round them a finger's worth of empty room reaches lower.)
        for (const r of await page.locator(sel).evaluateAll(els => els.map(el => { const words = [...el.querySelectorAll('.lens-unit')]; return { bottom: Math.max(...(words.length ? words : [el]).map(word => word.getBoundingClientRect().bottom)), visible: getComputedStyle(el).visibility === 'visible' } }))) {
          expect(r.visible, `${sel} shows`).toBe(true)
          expect(r.bottom, `${sel} inside the glass`).toBeLessThanOrEqual(glass.bottom)
        }
      }
    }
    await expect(page.locator('.tv__top .tv__links a').first()).toBeVisible()
    await shown()
    await page.getByRole('tab', { name: 'Screenshots' }).tap()
    await expect(page.locator('.tv__media')).toBeVisible()
    await page.waitForTimeout(500)
    await shown()
    const shot = await page.locator('.tv__shot').boundingBox()
    expect(shot.x, 'the screenshot inside the glass').toBeGreaterThanOrEqual(glass.left)
    expect(shot.x + shot.width).toBeLessThanOrEqual(glass.right)
    expect(Math.abs(shot.x + shot.width / 2 - (glass.left + glass.right) / 2), 'centred across').toBeLessThan(size.width * 0.03)
    // The title, clear of the close.
    const order = await page.evaluate(() => ({ title: document.querySelector('.tv__title').getBoundingClientRect().top, close: document.querySelector('.tv__off').getBoundingClientRect().bottom }))
    expect(order.title).toBeGreaterThan(order.close)
    // A swipe across the screenshot changes it.
    const touch = await touchOf(page)
    const y = shot.y + shot.height / 2
    await touch('touchStart', [[shot.x + shot.width * 0.8, y]])
    for (let k = 1; k <= 6; k++) {
      await touch('touchMove', [[shot.x + shot.width * (0.8 - k * 0.1), y]])
      await page.waitForTimeout(16)
    }
    // (Held still a moment before lifting: lifted mid-move, the browser
    // starts a fling, and the next touch only stops it, with no click, as
    // on a phone: the tap below would then open nothing.)
    await page.waitForTimeout(150)
    await touch('touchEnd', [])
    await expect(page.locator('.tv__media .tv__count')).toHaveText('02 / 08', { timeout: 3000 })
    await expect(dialog.locator('.tv__lightbox')).toHaveCount(0)
    expect(await still()).toBe(true)
    // Enlarged: centred in the glass both ways, nothing to scroll.
    await page.waitForTimeout(500)
    const box = await page.locator('.tv__screen').boundingBox()
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    await expect(dialog.locator('.tv__lightbox')).toBeVisible()
    await page.waitForTimeout(1200)
    const big = await page.locator('.tv__bigshot').boundingBox()
    expect(Math.abs(big.x + big.width / 2 - (glass.left + glass.right) / 2), 'enlarged, centred across').toBeLessThan(size.width * 0.03)
    expect(Math.abs(big.y + big.height / 2 - (glass.top + glass.bottom) / 2), 'and down').toBeLessThan(size.height * 0.08)
    expect(big.y + big.height).toBeLessThanOrEqual(glass.bottom)
    expect(await still()).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialog.locator('.tv__lightbox')).toHaveCount(0, { timeout: 4000 })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 8000 })
    await context.close()
  })
}

for (const size of PHONES) {
  // (By default words are carried, arcs and all: warp.ts CARRY_SLIP.
  // 'default' pins nothing; how true they are is curve.spec.js's.)
  for (const calm of ['default', 'on', 'off']) {
    test(`${size.name}: calm ${calm}: ${calm === 'on' ? 'blocks bend whole while a finger drags the board, and their words arc again at rest' : 'words arc while a finger drags the board'}`, async ({ browser }) => {
      const context = await touchContext(browser, size)
      const page = await context.newPage()
      if (calm !== 'default') await page.addInitScript(pin => sessionStorage.setItem('lens-calm-pin', pin), calm)
      await page.goto('./')
      await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
      await bring(page, page.locator('#experience .exp__row').nth(1))
      await page.waitForTimeout(800)
      // Drag a frame at a time (a touch pointer, as camera.js reads one),
      // counting the blocks bent piece by piece. (Not after a frame long
      // enough to count as rest, SETTLE_MS: that can happen to a loaded test
      // machine, and rest is exact on purpose.)
      const during = await page.evaluate(() => new Promise(done => {
        const at = { x: innerWidth / 2, y: innerHeight * 0.7 }
        const send = type => window.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: at.x, clientY: at.y, bubbles: true }))
        send('pointerdown')
        const counts = [0]
        let n = 0
        let last = performance.now()
        const tick = () => {
          at.y -= 14
          send('pointermove')
          const now = performance.now()
          if (n++ > 3 && now - last < 100) counts.push(document.querySelectorAll('[data-pieces]').length)
          last = now
          if (n < 30) requestAnimationFrame(tick)
          else {
            send('pointerup')
            done(counts)
          }
        }
        requestAnimationFrame(tick)
      }))
      // (Let go moving, it coasts on a while first.)
      await expect(page.locator('html')).not.toHaveAttribute('data-moving', '', { timeout: 5000 })
      await expect.poll(() => page.locator('[data-pieces]').count(), { message: 'at rest, blocks near the rim bend word by word', timeout: 3000 }).toBeGreaterThan(0)
      if (calm === 'on') expect(Math.max(...during), 'calm: none while dragging').toBe(0)
      else expect(Math.max(...during), 'words arc while dragging').toBeGreaterThan(0)
      await context.close()
    })
  }
}

test('phones: a finger drags the board and nothing scrolls, so the browser\'s bars never slide away; pinch zooms out, a tap flies back in', async ({ browser }) => {
  const context = await touchContext(browser, PHONES[0])
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await expect(page.locator('html')).toHaveAttribute('data-board', '')
  // Nothing scrolls (a scrolling document, or even a scroller inside it,
  // is what makes a phone's browser slide its bars away), and the browser
  // leaves a finger on the board to the board.
  const doc = await page.evaluate(() => ({ overflow: getComputedStyle(document.documentElement).overflow, room: document.documentElement.scrollHeight - innerHeight, touch: getComputedStyle(document.querySelector('.lens__view')).touchAction }))
  expect(doc).toEqual({ overflow: 'hidden', room: 0, touch: 'none' })
  const transform = () => page.locator('.page').evaluate(el => el.style.transform)
  const home = await transform()
  await touchDrag(page, 0, -500)
  await expect.poll(transform).not.toBe(home)
  const still = await page.evaluate(() => [innerHeight, window.scrollY, document.querySelector('.lens__view').scrollTop])
  expect(still).toEqual([844, 0, 0])
  // The glass's layers still reach the screen's bottom edge.
  for (const layer of ['.lens__pictures', '.lens__rim-view', '.lens__fields']) {
    const bottom = await page.locator(layer).evaluate(el => el.getBoundingClientRect().bottom)
    expect(bottom, `${layer} reaches the bottom`).toBeGreaterThanOrEqual(843)
  }
  // A fling coasts on after the finger lifts, then rests on a section.
  await touchDrag(page, 0, -300, { steps: 6, hold: 0 })
  const lifted = await transform()
  await page.waitForTimeout(150)
  expect(await transform(), 'it coasts on').not.toBe(lifted)
  await expect(page.locator('html')).not.toHaveAttribute('data-moving', '', { timeout: 5000 })
  // Two fingers pinch together: the board zooms out to the map of it.
  const touch = await touchOf(page)
  const pair = d => [[195 - d / 2, 420], [195 + d / 2, 420]]
  await touch('touchStart', pair(260))
  for (let k = 1; k <= 12; k++) {
    await touch('touchMove', pair(260 - k * 17))
    await page.waitForTimeout(16)
  }
  await touch('touchEnd', [])
  await expect(page.locator('html')).toHaveAttribute('data-far', '')
  // A tap on a section flies into it.
  await page.waitForTimeout(600)
  const contact = await page.locator('#contact').boundingBox()
  await page.touchscreen.tap(contact.x + contact.width / 2, contact.y + contact.height / 2)
  await expect(page.locator('html')).not.toHaveAttribute('data-far', '', { timeout: 4000 })
  await expect(page.locator('.contact__mail')).toBeInViewport()
  // Anchors still fly the board there.
  await bring(page, page.locator('.plate a[href="#works"]').first())
  await page.locator('.plate a[href="#works"]').first().tap()
  await expect(page.locator('#works-title')).toBeInViewport({ timeout: 4000 })
  await context.close()
})

test('phones: what a drag brings into view shows whole, never mid-entrance', async ({ browser }) => {
  const context = await touchContext(browser, PHONES[0])
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  // By finger only (a flight plays the entrances of where it lands), over to
  // the toolkit.
  await bring(page, page.locator('.chess__row').nth(2), { fly: false })
  await page.waitForTimeout(120)
  // (Every toolkit row in view is whole: no mask, no slide.)
  const rows = await page.locator('.chess__row').evaluateAll(els => els.filter(el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight }).map(el => ({ shown: el.hasAttribute('data-shown'), clip: el.style.clipPath, ry: el.style.getPropertyValue('--ry') })))
  expect(rows.length).toBeGreaterThan(0)
  for (const row of rows) expect(row).toEqual({ shown: true, clip: '', ry: '' })
  await context.close()
})

test('phones: the screen behind the board takes the colour of the section in the middle of the glass', async ({ browser }) => {
  const context = await touchContext(browser, PHONES[0])
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const lens = page.locator('.lens')
  await expect(lens).toHaveAttribute('data-screen', 'grey')
  for (const [id, tone] of [['#experience', 'green'], ['#contributions', 'git'], ['#craft', 'rose'], ['#contact', 'paper'], ['#top', 'grey']]) {
    await bring(page, page.locator(id === '#top' ? '.plate__specimen' : `${id} .label`).first())
    await expect(lens, `${id} sets the screen`).toHaveAttribute('data-screen', tone)
  }
  await context.close()
})

async function toFootOfCerts(page) {
  const lens = page.locator('.lens')
  const n = await page.evaluate(() => [...document.querySelectorAll('[data-cluster-key]')].findIndex(el => el.dataset.clusterKey === 'certificates'))
  await page.keyboard.press(String(n + 1))
  await expect(lens).toHaveAttribute('data-screen', 'butter', { timeout: 6000 })
  await expect(page.locator('html')).not.toHaveAttribute('data-flying', '', { timeout: 6000 })
}
async function toFoot(page) {
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(5000)
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(600)
}

// The foot of Certificates once had open board to its right (and before
// that, a pull on to Contact). With Contributions in the middle column,
// Contact now lies right beside it: an ordinary neighbour, named by the
// right signpost. Small nudges right still spring back (no lead, no pull
// marker); a long drag right rests on Contact, as onto any neighbour.
test('desktop: at the foot of Certificates, Contact lies beside it: nudges spring back, no pull marker, a long drag rests on Contact', async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const lens = page.locator('.lens')
  const { W, H } = await page.evaluate(() => ({ W: innerWidth, H: innerHeight }))
  await toFootOfCerts(page)
  await toFoot(page)
  await expect(lens).toHaveAttribute('data-screen', 'butter')
  await expect(page.locator('.lens__pull')).toHaveCount(0)
  await expect(page.locator('.signpost[data-side="up"]')).toHaveAttribute('href', '#about')
  await expect(page.locator('.signpost[data-side="right"]')).toHaveAttribute('href', '#contact')
  // A few wheel nudges: back where it was.
  await page.mouse.move(W / 2, H / 2)
  for (let k = 0; k < 3; k++) {
    await page.mouse.wheel(120, 0)
    await page.waitForTimeout(60)
  }
  await page.waitForTimeout(1500)
  await expect(lens, 'after the wheel').toHaveAttribute('data-screen', 'butter')
  await expect(page.locator('.lens__pull')).toHaveCount(0)
  // A long drag right, let go of held still: on Contact.
  await page.mouse.move(W * 0.8, H / 2)
  await page.mouse.down()
  for (let k = 1; k <= 12; k++) {
    await page.mouse.move(W * 0.8 - (W * 0.6 * k) / 12, H / 2)
    await page.waitForTimeout(16)
  }
  await page.waitForTimeout(150)
  await page.mouse.up()
  await expect(lens, 'after a long drag').toHaveAttribute('data-screen', 'paper', { timeout: 4000 })
})

// Edge signposts (Signposts.tsx): what lies beyond each side of the screen,
// in the CRT's OSD lettering: there while the board is dragged and for as
// long as the view stays breathed out after it (coasting, easing back in),
// gone the instant it is back to full size (and never while it flies or
// zooms); with a mouse, also a side's while the pointer is near that side,
// and a click flies there.

// From now for `ms`, every frame: how many signposts are on, and the board's
// scale (under 1: still breathed out). Read back with tagFrames().
const recordTags = (page, ms = 2500) => page.evaluate(ms => {
  const frames = []
  window.__tagFrames = frames
  const t0 = performance.now()
  const tick = () => {
    const m = getComputedStyle(document.querySelector('.lens .page')).transform.match(/matrix\(([^,]+)/)
    frames.push({ on: document.querySelectorAll('.signpost[data-on]').length, scale: m ? Number(m[1]) : 1 })
    if (performance.now() - t0 < ms) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}, ms)
const tagFrames = async page => {
  await page.waitForTimeout(2600)
  return page.evaluate(() => window.__tagFrames)
}
// Let go: on in every frame the view is still breathed out (some are),
// none once it is back at full size.
const expectTagsWhileOut = (frames, count) => {
  const out = frames.filter(f => f.scale < 0.995)
  expect(out.length).toBeGreaterThan(0)
  for (const f of out) expect(f.on).toBe(count)
  const last = frames.at(-1)
  expect(last.scale).toBeGreaterThan(0.995)
  expect(last.on).toBe(0)
}

test('desktop: signposts show while the board is dragged, stay while the view is zoomed out after it, gone once back in, never at rest or in a flight; near a side, that side\'s; a click flies there', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const lens = page.locator('.lens')
  const html = page.locator('html')
  const { W, H } = await page.evaluate(() => ({ W: innerWidth, H: innerHeight }))
  const post = side => page.locator(`.signpost[data-side="${side}"]`)
  const shown = page.locator('.signpost[data-on]')
  // At home: About to the left, Works to the right, Experience below.
  await expect(post('left')).toHaveAttribute('href', '#about')
  await expect(post('right')).toHaveAttribute('href', '#works')
  await expect(post('down')).toHaveAttribute('href', '#experience')
  await expect(post('up')).toHaveCount(0)
  // At rest with the pointer in the middle: nothing on the glass, ever.
  await page.mouse.move(W / 2, H / 2)
  for (let k = 0; k < 6; k++) {
    await expect(shown).toHaveCount(0)
    await page.waitForTimeout(250)
  }
  // Dragging the board: all of them, not to be clicked (a drag let go over
  // one is no click) …
  await page.mouse.down()
  await page.mouse.move(W * 0.62, H / 2, { steps: 6 })
  await expect(shown).toHaveCount(3)
  expect(await post('left').evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none')
  // … still while the view breathes back in after it is let go, and gone
  // the instant it is back to full size: no lingering past it, no fade.
  await recordTags(page)
  await page.mouse.up()
  await expect(html).not.toHaveAttribute('data-dragging', '')
  expectTagsWhileOut(await tagFrames(page), 3)
  await expect(shown).toHaveCount(0)
  expect(await post('left').evaluate(el => getComputedStyle(el).opacity)).toBe('0')
  // Near a side, only that side's, and it is drawn in the pixel lettering.
  await page.mouse.move(W * 0.04, H * 0.45, { steps: 4 })
  await expect(shown).toHaveCount(1)
  await expect(shown).toHaveAttribute('data-side', 'left')
  await expect(post('left')).toBeVisible()
  expect(await post('left').locator('path').nth(1).getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+L/)
  await page.mouse.move(W / 2, H * 0.95, { steps: 4 })
  await expect(shown).toHaveAttribute('data-side', 'down')
  // A click on one flies there, with none shown on the way (only that side's,
  // the pointer resting by it), and on arriving they name what is around About.
  await page.mouse.move(W * 0.04, H * 0.45, { steps: 4 })
  await post('left').click()
  await expect(html).toHaveAttribute('data-flying', '')
  await expect(post('right')).not.toHaveAttribute('data-on', '')
  await expect(post('down')).not.toHaveAttribute('data-on', '')
  await expect(lens).toHaveAttribute('data-screen', 'graphite', { timeout: 6000 })
  await expect(post('right')).toHaveAttribute('href', '#top', { timeout: 6000 })
  await expect(html).not.toHaveAttribute('data-flying', '', { timeout: 6000 })
  await expect(post('right')).not.toHaveAttribute('data-on', '')
  await expect(page.locator('#about-title')).toBeInViewport()
  // Never in the overview.
  await page.keyboard.press('m')
  await expect(html).toHaveAttribute('data-overview', '')
  await page.mouse.move(W * 0.97, H / 2, { steps: 4 })
  await page.waitForTimeout(600)
  await expect(page.locator('.signpost')).toHaveCount(0)
})

// An enlarged screenshot's bar is the certificate's (CertView): one wide
// line along the bottom, centred by layout, with the project, the steps,
// the zoom and the way back, in a box the lens bows with the glass and its
// words bent for where they sit (a translated bar's words were bent for
// somewhere else, tilted against the box). And once the picture has landed
// the flight canvas is gone, never a second copy over it.
test('desktop: an enlarged screenshot\'s bar is the certificate\'s, bent where it sits; no flight frame stays over the picture', async ({ page }) => {
  await page.setViewportSize({ width: 1534, height: 797 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.getByRole('button', { name: 'Open TIP Airlines' }).evaluate(el => el.click())
  const dialog = page.getByRole('dialog', { name: 'TIP Airlines' })
  await expect(dialog.locator('.tv__screen')).toBeVisible({ timeout: 8000 })
  await page.waitForTimeout(600)
  await dialog.locator('.tv__screen').click()
  await expect(dialog).not.toHaveAttribute('data-enlarging', '', { timeout: 4000 })
  await expect(dialog.locator('.tv__flight')).toHaveCSS('visibility', 'hidden')
  const hud = dialog.locator('.tv__lightbox .tv__hud')
  await expect(hud).toContainText('TIP Airlines')
  await expect(hud.getByRole('button', { name: 'Previous screenshot' })).toBeVisible()
  await expect(hud.getByRole('button', { name: 'Zoom in' })).toBeVisible()
  await expect(hud.getByRole('button', { name: /Close the enlarged screenshot/ })).toHaveText('[esc] back')
  await expect(dialog.locator('.tv__lightbox').getByText('[esc] back')).toHaveCount(1)
  await page.waitForTimeout(800)
  const bar = await hud.evaluate(el => {
    const r = el.getBoundingClientRect()
    const box = document.querySelector('path.surface--hud').getBBox()
    const pieces = [...el.querySelectorAll('[data-lens]')].map(piece => ({ text: piece.textContent.trim(), ...JSON.parse(JSON.stringify(piece.getBoundingClientRect())) }))
    return { left: r.left, width: r.width, W: innerWidth, em: parseFloat(getComputedStyle(el).fontSize), translate: getComputedStyle(el).translate, box: { x: box.x, y: box.y, w: box.width, h: box.height }, pieces }
  })
  // As wide as a certificate's, and centred.
  expect(Math.abs(bar.left + bar.width / 2 - bar.W / 2)).toBeLessThan(2)
  expect(bar.width).toBeGreaterThan(Math.min(bar.W * 0.88, bar.em * 64) - 2)
  expect(bar.translate).toBe('none')
  // Every word inside its curved box.
  for (const piece of bar.pieces) {
    expect(piece.left, piece.text).toBeGreaterThan(bar.box.x - 2)
    expect(piece.right, piece.text).toBeLessThan(bar.box.x + bar.box.w + 2)
    expect(piece.top, piece.text).toBeGreaterThan(bar.box.y - 2)
    expect(piece.bottom, piece.text).toBeLessThan(bar.box.y + bar.box.h + 2)
  }
  // And bowed with it, evenly: the count (by the screen's middle) lower
  // than the words at either end (the project's name, [esc] back), and the
  // two ends level.
  const middle = bar.pieces.find(piece => /^\d\d \/ \d\d$/.test(piece.text))
  const [first, last] = [bar.pieces[0], bar.pieces.at(-1)]
  expect(middle.top).toBeGreaterThan(first.top + 4)
  expect(middle.top).toBeGreaterThan(last.top + 4)
  expect(Math.abs(first.top - last.top)).toBeLessThan(5)
  // Back: the picture flies home, and the canvas is gone again once it has.
  await page.keyboard.press('Escape')
  await expect(dialog.locator('.tv__lightbox')).toHaveCount(0)
  await expect(dialog).not.toHaveAttribute('data-enlarging', '', { timeout: 4000 })
  await expect(dialog.locator('.tv__flight')).toHaveCSS('visibility', 'hidden')
})

// A project's pictures have rounded corners, drawn in the bend: on its
// card (pictures.ts reads the card's border-radius), its screenshot in the
// view (BentImage) and its thumbnails.
test('a project\'s pictures and screenshots are rounded, on the board and in its view', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const radius = locator => locator.evaluate(el => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0)
  expect(await radius(page.locator('.work [data-bent]').first())).toBeGreaterThan(4)
  await page.keyboard.press('2')
  await expect(page.locator('html')).not.toHaveAttribute('data-flying', '', { timeout: 6000 })
  await page.locator('.work__image').first().click()
  const shot = page.locator('.tv__shot')
  await expect(shot).toBeVisible({ timeout: 8000 })
  expect(await radius(shot)).toBeGreaterThan(4)
  expect(await radius(page.locator('.tv__thumb').first())).toBeGreaterThan(2)
  // Drawn rounded: the bent picture covers less of its canvas than it does
  // square-cornered, by about the four corners' (4 − π)·r². (Compared, not
  // probed at a corner: the glass bows a picture's corners outward.)
  const canvas = shot.locator('canvas')
  await expect(canvas).toHaveAttribute('data-drawn-src', /./, { timeout: 8000 })
  const covered = () => canvas.evaluate(el => {
    const copy = document.createElement('canvas')
    copy.width = el.width
    copy.height = el.height
    const context = copy.getContext('2d')
    context.drawImage(el, 0, 0)
    const data = context.getImageData(0, 0, el.width, el.height).data
    let n = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] > 128) n++
    // (In CSS px², at the canvas's own scale.)
    return n / ((el.width / el.getBoundingClientRect().width) ** 2)
  })
  const rounded = await covered()
  const r = await radius(shot)
  await shot.evaluate(el => {
    el.style.borderRadius = '0px'
    window.dispatchEvent(new Event('resize'))
  })
  await expect.poll(covered, { timeout: 4000 }).toBeGreaterThan(rounded + (4 - Math.PI) * r * r * 0.5)
})

test('phones: by finger the signposts show while the board is swiped, along the edge, never in the way of a tap; stay while the view is zoomed out after, gone once back in; never at rest', async ({ browser }) => {
  const context = await touchContext(browser, PHONES[0])
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const shown = page.locator('.signpost[data-on]')
  await expect(page.locator('.signpost[data-side="left"]')).toBeAttached({ timeout: 4000 })
  // Home at rest: nothing.
  for (let k = 0; k < 6; k++) {
    await expect(shown).toHaveCount(0)
    await page.waitForTimeout(250)
  }
  // A finger moving the board: all of them, along the edge, only to look at.
  const touch = await touchOf(page)
  const { W, H } = { W: PHONES[0].width, H: PHONES[0].height }
  await touch('touchStart', [[W / 2, H * 0.6]])
  for (let k = 1; k <= 8; k++) {
    await touch('touchMove', [[W / 2, H * 0.6 - k * 6]])
    await page.waitForTimeout(16)
  }
  await expect(shown).toHaveCount(3)
  await expect(page.locator('.signpost[data-side="left"]')).toHaveAttribute('data-spine', '')
  expect(await page.locator('.signpost[data-side="down"]').evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none')
  await page.waitForTimeout(150)
  await recordTags(page)
  await touch('touchEnd', [])
  // Let go: there while the view breathes back in, gone once it is back.
  expectTagsWhileOut(await tagFrames(page), 3)
  for (let k = 0; k < 6; k++) {
    await expect(shown).toHaveCount(0)
    await page.waitForTimeout(250)
  }
  await context.close()
})

// The same on a phone on its side (the landscape layout, resting a little
// under full size to fit the glass: that fit is no breathing out).
test('landscape phone: signposts show while the board is swiped and while the view is zoomed out after, never at rest', async ({ browser }) => {
  const context = await touchContext(browser, { width: 844, height: 390 })
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const shown = page.locator('.signpost[data-on]')
  await expect(page.locator('.signpost[data-side="left"]')).toBeAttached({ timeout: 4000 })
  for (let k = 0; k < 4; k++) {
    await expect(shown).toHaveCount(0)
    await page.waitForTimeout(250)
  }
  const touch = await touchOf(page)
  await touch('touchStart', [[422, 230]])
  for (let k = 1; k <= 8; k++) {
    await touch('touchMove', [[422 - k * 5, 230 - k * 5]])
    await page.waitForTimeout(16)
  }
  await expect(shown).toHaveCount(3)
  await page.waitForTimeout(150)
  await recordTags(page)
  await touch('touchEnd', [])
  expectTagsWhileOut(await tagFrames(page), 3)
  for (let k = 0; k < 4; k++) {
    await expect(shown).toHaveCount(0)
    await page.waitForTimeout(250)
  }
  await context.close()
})

// Between two sections of a column the camera rests on one of them, never
// on the column beside (camera.ts SNAP_ACROSS): on a tall phone screen the
// next column's side lay nearer, and a swipe down from home rested on About.
test('phones: straight swipes down the middle column rest in that column, from home to Contact', async ({ browser }) => {
  const context = await touchContext(browser, PHONES[0])
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const lens = page.locator('.lens')
  const seen = []
  for (let k = 0; k < 9 && seen.at(-1) !== 'paper'; k++) {
    await touchDrag(page, 0, -PHONES[0].height * 0.6)
    await page.waitForTimeout(700)
    seen.push(await lens.getAttribute('data-screen'))
  }
  expect(seen.every(tone => ['grey', 'green', 'git', 'paper'].includes(tone)), `rested on ${seen}`).toBe(true)
  expect(seen.at(-1)).toBe('paper')
  await context.close()
})

test('phones: nothing of the page shows past the glass, whatever the browser\'s bars do', async ({ browser }) => {
  const context = await touchContext(browser, { width: 390, height: 788 })
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  for (const height of [788, 844, 788]) {
    await page.setViewportSize({ width: 390, height })
    await page.waitForTimeout(400)
    const view = await page.evaluate(() => ({ bottom: document.querySelector('.lens__view').getBoundingClientRect().bottom, glass: parseFloat(document.documentElement.style.getPropertyValue('--view-h')), H: innerHeight, overflow: getComputedStyle(document.querySelector('.lens__view')).overflow, contain: getComputedStyle(document.querySelector('.lens__view')).contain }))
    // (The board's page is a fixed layer, which an overflow alone never cuts:
    // the view contains its paint, and clips rather than hides so that
    // nothing can scroll it. responsive.spec.js checks what shows there.)
    expect(view.overflow).toBe('clip')
    expect(view.contain).toBe('paint')
    expect(Math.abs(view.bottom - view.glass), `the page's layer ends with the glass at ${height}px`).toBeLessThanOrEqual(1)
    expect(view.glass).toBe(view.H)
  }
  await context.close()
})

test('phones: pictures stay as sharp as the screen at the GPU\'s lowest step', async ({ browser }) => {
  test.skip(process.env.PLAYWRIGHT_REQUIRE_HARDWARE_GPU !== '1', 'drawn at the screen\'s density only with a GPU')
  const context = await touchContext(browser, PHONES[0], { deviceScaleFactor: 2.6 })
  const page = await context.newPage()
  await page.addInitScript(() => sessionStorage.setItem('lens-surface-step-2', '4'))
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await bring(page, page.locator('#works .work').first())
  const canvas = page.locator('.lens__pictures')
  await expect(canvas).toHaveAttribute('data-step', '4')
  const sharp = await canvas.evaluate(el => ({ density: el.width / el.getBoundingClientRect().width, sharp: Number(el.dataset.sharp), scale: Number(el.dataset.scale) }))
  expect(sharp.scale, 'the surface is at its cheapest').toBeLessThan(0.5)
  expect(sharp.sharp).toBe(2)
  expect(sharp.density).toBeGreaterThan(1.9)
  await context.close()
})

test('phones: a pinch ends on a section or on the map, never in between; a tap on the map flies in', async ({ browser }) => {
  const context = await touchContext(browser, PHONES[0])
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  const html = page.locator('html')
  const zoom = () => page.locator('.page').evaluate(el => new DOMMatrix(el.style.transform).a)
  const touch = await touchOf(page)
  const pinch = async (from, to) => {
    const pair = d => [[195 - d / 2, 420], [195 + d / 2, 420]]
    await touch('touchStart', pair(from))
    for (let k = 1; k <= 10; k++) {
      await touch('touchMove', pair(from + ((to - from) * k) / 10))
      await page.waitForTimeout(16)
    }
    await touch('touchEnd', [])
  }
  // A little: back in to full size.
  await pinch(260, 220)
  await expect.poll(zoom, { timeout: 3000 }).toBeGreaterThan(0.99)
  await expect(html).not.toHaveAttribute('data-overview', '')
  // A lot: the map.
  await pinch(300, 90)
  await expect(html).toHaveAttribute('data-overview', '')
  await expect(html).not.toHaveAttribute('data-flying', '', { timeout: 4000 })
  // Nothing is printed over the map: no button.
  await expect(page.getByRole('button', { name: 'Map of the whole board' })).toHaveCount(0)
  // A tap on a section there flies into it.
  const exp = await page.locator('#experience').boundingBox()
  await page.touchscreen.tap(exp.x + exp.width / 2, exp.y + exp.height / 2)
  await expect(html).not.toHaveAttribute('data-overview', '', { timeout: 4000 })
  await expect(page.locator('#experience .label').first()).toBeInViewport({ timeout: 4000 })
  await context.close()
})

// Two fingers zoom in and out on phones and tablets (camera.ts:
// PINCH_MAX_ZOOM): spread, the board zooms in and stays zoomed, a finger
// pans it there; pinched back, it settles at full size.
for (const size of PHONES) {
  test(`${size.name}: two fingers spread zoom in and it stays, a finger pans it, pinched back it returns to full size`, async ({ browser }) => {
    const context = await touchContext(browser, size)
    const page = await context.newPage()
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    const html = page.locator('html')
    const zoom = () => page.locator('.page').evaluate(el => new DOMMatrix(el.style.transform).a)
    const touch = await touchOf(page)
    const pinch = async (from, to) => {
      const pair = d => [[size.width / 2 - d / 2, size.height / 2], [size.width / 2 + d / 2, size.height / 2]]
      await touch('touchStart', pair(from))
      for (let k = 1; k <= 10; k++) {
        await touch('touchMove', pair(from + ((to - from) * k) / 10))
        await page.waitForTimeout(16)
      }
      await touch('touchEnd', [])
    }
    // Spread: zoomed in, and held there once the breath has settled.
    await pinch(140, 320)
    await page.waitForTimeout(900)
    const zoomed = await zoom()
    expect(zoomed).toBeGreaterThan(1.6)
    expect(zoomed).toBeLessThanOrEqual(2.51)
    await expect(html).not.toHaveAttribute('data-overview', '')
    // A finger pans it, still zoomed in.
    const before = await page.locator('.page').evaluate(el => new DOMMatrix(el.style.transform).f)
    await touchDrag(page, 0, -size.height * 0.3)
    await page.waitForTimeout(900)
    expect(await zoom()).toBeCloseTo(zoomed, 1)
    expect(await page.locator('.page').evaluate(el => new DOMMatrix(el.style.transform).f)).toBeLessThan(before - 20)
    // Further still: no further than the most it zooms.
    await pinch(120, 360)
    await page.waitForTimeout(900)
    expect(await zoom()).toBeLessThanOrEqual(2.51)
    // Pinched hard back together: full size, not past it to the map …
    await pinch(360, 110)
    await expect.poll(zoom, { timeout: 3000 }).toBeGreaterThan(0.99)
    expect(await zoom()).toBeLessThan(1.01)
    await expect(html).not.toHaveAttribute('data-overview', '')
    // … that is the next pinch.
    await pinch(300, 90)
    await expect(html).toHaveAttribute('data-overview', '')
    await context.close()
  })
}

test('no map button on any screen: the board stays clean (a pinch opens the map)', async ({ browser }) => {
  for (const make of [() => browser.newContext({ viewport: sizes[0] }), () => touchContext(browser, PHONES[0]), () => touchContext(browser, PHONES[0], { reducedMotion: 'reduce' })]) {
    const context = await make()
    const page = await context.newPage()
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    await expect(page.locator('.hud')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Map of the whole board' })).toHaveCount(0)
    await context.close()
  }
})

test('phones: when the address bar slides away the glass grows with the screen; the rim is painted once per height and the insets keep still', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 788 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.locator('#experience').scrollIntoViewIfNeeded()
  await page.waitForTimeout(800)
  const layers = '.lens__screen, .lens__pictures, .lens__fields, .lens__glass, .lens__rim-view'
  const state = () => page.evaluate(layers => ({
    height: innerHeight,
    // Each layer that shows: where its bottom is.
    bottoms: [...document.querySelectorAll(layers)].filter(el => getComputedStyle(el).display !== 'none').map(el => Math.round(el.getBoundingClientRect().bottom)),
    canvas: Math.round(document.querySelector('.lens__pictures').getBoundingClientRect().height),
    sides: ['left', 'right', 'top', 'bottom'].map(side => document.documentElement.style.getPropertyValue(`--glass-${side}`)).join(),
    rim: document.querySelector('.lens__rim-view').getAttribute('src'),
  }), layers)
  const before = await state()
  const rims = new Set([before.rim])
  // The bar slides away: the screen is 56px taller, the width the same.
  for (const height of [844, 788, 844]) {
    await page.setViewportSize({ width: 390, height })
    await page.evaluate(() => window.scrollBy(0, 300))
    await page.waitForTimeout(700)
    const now = await state()
    expect(now.bottoms.every(bottom => Math.abs(bottom - height) <= 1), `every glass layer reaches the bottom at ${height}px: ${now.bottoms}`).toBe(true)
    expect(now.canvas, 'the GL layer is as tall as the screen').toBe(height)
    expect(now.sides, 'the insets keep still (no relayout for the bar)').toBe(before.sides)
    rims.add(now.rim)
  }
  // One painted rim per height; going back to either swaps in the one kept.
  expect(rims.size, 'one rim image per height').toBe(2)
  await context.close()
})

// On a phone or tablet, upright or on its side, a project's notes scroll in
// a box that starts at the hairline under its tabs (never past it), beside
// the yellow dial, which a finger drags.
for (const size of [...PHONES, { width: 812, height: 375, name: 'phone on its side' }]) {
  test(`${size.name}: the notes stop at the tabs' hairline, and the yellow dial scrolls them by finger`, async ({ browser }) => {
    const context = await touchContext(browser, size)
    const page = await context.newPage()
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    // ICSLink: its notes run longer than their box.
    await tapOn(page, page.locator('#works .work[data-slug="icslink"]').locator('button, a').first())
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 8000 })
    await page.waitForTimeout(2500)
    const info = page.locator('.tv__info')
    const place = await page.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect()
      return { tabs: r('.tv__tabs'), info: r('.tv__info'), side: getComputedStyle(document.querySelector('.tv__picture')).gridTemplateColumns.split(' ').length > 1 }
    })
    // (Side by side on a short screen: the notes start at the top of their column.)
    if (!place.side) expect(place.info.top, 'the notes start at the hairline').toBeGreaterThanOrEqual(place.tabs.bottom - 1)
    // The chosen tab is underlined under its words, above the hairline, which only separates.
    const under = await page.locator('.tv__tab[aria-selected="true"]').evaluate(tab => {
      const marks = [...tab.querySelectorAll('.lens-unit, .tv__tabname')].filter(el => getComputedStyle(el).backgroundImage !== 'none')
      return { n: marks.length, bottom: Math.max(...marks.map(el => el.getBoundingClientRect().bottom)), shadow: getComputedStyle(tab).boxShadow }
    })
    expect(under.n, 'an underline under the chosen tab\'s words').toBeGreaterThan(0)
    expect(under.bottom, 'above the tabs\' hairline').toBeLessThan(place.tabs.bottom - 4)
    expect(under.shadow, 'not drawn along the tab\'s foot').toBe('none')
    const rail = page.locator('.tv__rail')
    // (A tablet's taller box may hold them all: then there is no dial.)
    if (await info.evaluate(el => el.scrollHeight > el.clientHeight + 1)) {
      await expect(rail).toHaveCSS('opacity', '1')
      const r = await rail.boundingBox()
      expect(r.height).toBeGreaterThan(20)
      await touchDrag(page, 0, r.height * 0.8, { from: [r.x + r.width / 2, r.y + 4] })
      await expect.poll(() => info.evaluate(el => el.scrollTop), { timeout: 3000 }).toBeGreaterThan(20)
    } else {
      expect(size.name, 'a phone\'s box is too short for ICSLink\'s notes').toBe('tablet')
      await expect(rail).toHaveCSS('opacity', '0')
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'no sideways scroll').toBeLessThanOrEqual(0)
    await context.close()
  })
}

// Pointed at, a link's beam line runs under its letters, never along its
// (padded) box's foot, where a hairline may run: hairlines only separate.
test('the beam line runs under a link\'s words, not along its box\'s foot', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.waitForLoadState('networkidle')
  const hosts = page.locator('.plate__callout a')
  const n = await hosts.count()
  expect(n).toBeGreaterThan(3)
  for (let i = 0; i < n; i++) {
    const host = hosts.nth(i)
    if (!(await host.isVisible())) continue
    await host.hover()
    await expect(host).toHaveAttribute('data-lit', '')
    await page.waitForTimeout(400)
    const gaps = await host.evaluate(el => {
      const pieces = el.classList.contains('beam') ? [el] : [...el.querySelectorAll('.beam')]
      return pieces.map(piece => {
        const box = piece.getBoundingClientRect()
        const scale = box.width / (piece.offsetWidth || box.width || 1)
        const line = box.bottom - (parseFloat(getComputedStyle(piece).getPropertyValue('--beam-lift')) || 0) * scale
        const range = document.createRange()
        range.selectNodeContents(piece)
        return Math.round(line - range.getBoundingClientRect().bottom)
      })
    })
    expect(gaps.length).toBeGreaterThan(0)
    for (const gap of gaps) expect(Math.abs(gap), 'the line sits at its letters\' foot').toBeLessThanOrEqual(8)
    await page.mouse.move(5, 5)
  }
})
