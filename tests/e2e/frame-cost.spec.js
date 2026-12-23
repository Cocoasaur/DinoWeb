import { expect, test as base } from '@playwright/test'
import { stubFixtures } from './github-stub.js'

// What moving costs: work that must happen once, or not at all, however long
// the pointer or the board moves. Each of these once ran on every frame.
const test = base.extend(stubFixtures)

test.use({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })

// (Drawn by the CPU, a dense screen takes its time.)
test.describe.configure({ timeout: process.env.CI ? 180_000 : 90_000 })
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { sessionStorage.setItem('lens-quality', 'full') } catch { /* private mode */ }
    // (Counted from outside: the site keeps no counters of its own.)
    const counts = (window.__counts = { measures: 0, dino: 0, links: 0, failedLinks: 0, glErrors: 0 })
    const all = Element.prototype.querySelectorAll
    Element.prototype.querySelectorAll = function (selector) {
      if (selector === '[data-lens]' && this.classList.contains('lens')) counts.measures++
      return all.call(this, selector)
    }
    const rect = Element.prototype.getBoundingClientRect
    Element.prototype.getBoundingClientRect = function () {
      if (this instanceof SVGSVGElement && this.closest('.dino')) counts.dino++
      return rect.call(this)
    }
    const gl = WebGLRenderingContext.prototype
    const link = gl.linkProgram
    gl.linkProgram = function (program) {
      link.call(this, program)
      counts.links++
      if (!this.getProgramParameter(program, this.LINK_STATUS)) counts.failedLinks++
    }
    // The middle of the surface as each draw leaves it, while asked for.
    const draw = gl.drawArrays
    gl.drawArrays = function (...args) {
      draw.apply(this, args)
      if (!window.__watchGL) return
      if (this.getError()) counts.glErrors++
      if (this.getParameter(this.FRAMEBUFFER_BINDING)) return
      const pixel = new Uint8Array(4)
      this.readPixels(this.drawingBufferWidth >> 1, this.drawingBufferHeight >> 1, 1, 1, this.RGBA, this.UNSIGNED_BYTE, pixel)
      window.__middle = [...pixel]
    }
  })
})

const open = async (page, key) => {
  await page.goto('./')
  // (A dense screen drawn by a CI machine's CPU took over 25 s once.)
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: process.env.CI ? 60_000 : 25_000 })
  await page.mouse.move(720, 450)
  if (key) await page.keyboard.press(key)
  await page.waitForTimeout(2600)
}
const counts = page => page.evaluate(() => ({ ...window.__counts }))

test.describe('on a dense screen', () => {
  test.use({ deviceScaleFactor: 2 })

  test('the surface\'s cheaper layer is built once, and drawn, not black', async ({ page }) => {
    // (A step whose surface is coarser than the pictures', GPU or not.)
    await page.addInitScript(() => sessionStorage.setItem('lens-surface-step-2', '1'))
    await open(page, '3')
    const canvas = page.locator('.lens__pictures')
    await expect(canvas).toHaveAttribute('data-step', '1')
    const scales = await canvas.evaluate(el => [Number(el.dataset.scale), Number(el.dataset.sharp)])
    expect(scales[0], 'the layer is in use').toBeLessThan(scales[1])

    const before = await counts(page)
    await page.evaluate(() => { window.__watchGL = true })
    for (let i = 0; i < 12; i++) await page.mouse.move(720 + 200 * Math.sin(i), 450 + 90 * Math.cos(i), { steps: 2 })
    await expect.poll(() => page.evaluate(() => window.__middle ?? null)).not.toBeNull()
    const after = await counts(page)
    expect(after.failedLinks, 'every shader links').toBe(0)
    expect(after.links, 'none is built again').toBe(before.links)
    expect(after.glErrors).toBe(0)
    const [r, g, b, a] = await page.evaluate(() => window.__middle)
    expect(a).toBe(255)
    expect(g, 'Experience is on green').toBeGreaterThan(Math.max(r, b) + 20)
  })
})

test('pointing along the Experience rows slides their words without measuring the site again', async ({ page }) => {
  await open(page, '3')
  const rows = page.locator('.exp__row')
  const what = rows.first().locator('.exp__what')
  const before = await counts(page)
  for (let pass = 0; pass < 2; pass++) {
    for (const row of (await rows.all()).slice(0, 4)) {
      await row.hover()
      await page.waitForTimeout(120)
    }
  }
  await rows.first().hover()
  await expect.poll(() => what.evaluate(el => parseFloat(getComputedStyle(el).translate) || 0)).toBeGreaterThan(8)
  expect((await counts(page)).measures).toBe(before.measures)
})

test('a drag and a flight move the board without measuring the site again', async ({ page }) => {
  await open(page, '5')
  // (Each section once, so nothing is still arriving for the first time.)
  await page.keyboard.press('3')
  await page.waitForTimeout(2600)
  const before = await counts(page)
  await page.mouse.move(720, 620)
  await page.mouse.down()
  for (let i = 1; i <= 20; i++) await page.mouse.move(720, 620 - i * 14)
  await page.mouse.up()
  await page.waitForTimeout(900)
  expect((await counts(page)).measures, 'the drag').toBe(before.measures)
  await page.keyboard.press('5')
  await page.waitForTimeout(2200)
  expect((await counts(page)).measures, 'the flight').toBe(before.measures)
})

test('the dino follows the pointer without asking the page where it stands', async ({ page }) => {
  await open(page)
  const before = await counts(page)
  const pose = () => page.locator('.dino').first().evaluate(el => [...el.querySelectorAll('g')].map(g => g.getAttribute('transform') ?? g.style.transform).join('|'))
  const sweep = async to => {
    for (let i = 0; i <= 20; i++) await page.mouse.move(720 + (to - 720) * (i / 20), 450)
    await page.waitForTimeout(700)
    return pose()
  }
  const left = await sweep(200)
  const right = await sweep(1240)
  expect(right).not.toBe(left)
  expect((await counts(page)).dino - before.dino).toBeLessThanOrEqual(2)
})

test('a slow screen is not taken for a slow device', async () => {
  // (Loaded first: with a document it would mark the tier on its <html>.)
  const { frameWindows, WARMUP_MS } = await import('../../src/lens/quality.ts')
  const had = globalThis.document
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} }
  try {
    const run = (rest, moving) => {
      const told = { slow: 0, fast: 0 }
      const windows = frameWindows({ size: 40, slowMs: 30, slowWindows: 2, fastMs: 18, recoverWindows: 2, onSlow: () => told.slow++, onFast: () => told.fast++ })
      let now = performance.now() + WARMUP_MS + 1
      // (Long enough at rest to push out what the last run learnt.)
      for (let i = 0; i < 24 * 9; i++) windows.sample(now += rest, false)
      for (let i = 0; i < 40 * 4; i++) windows.sample(now += moving, true)
      windows.stop()
      return told
    }
    const HZ60 = 1000 / 60
    const HZ30 = 1000 / 30
    expect(run(HZ60, HZ60).slow, '60 Hz, keeping up').toBe(0)
    expect(run(HZ60, HZ30).slow, '60 Hz, every other frame missed').toBeGreaterThan(0)
    const slowScreen = run(HZ30, HZ30)
    expect(slowScreen.slow, '30 Hz, keeping up').toBe(0)
    expect(slowScreen.fast, '30 Hz, as fast as it goes').toBeGreaterThan(0)
    expect(run(HZ30, HZ30 * 2).slow, '30 Hz, every other frame missed').toBeGreaterThan(0)
    expect(run(60, 60).slow, 'slow even at rest: the device').toBeGreaterThan(0)
    expect(run(1000 / 120, HZ60).slow, '120 Hz at 60: still smooth').toBe(0)
  } finally {
    globalThis.document = had
  }
})
