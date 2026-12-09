import { expect, test as base } from '@playwright/test'
import { stubFixtures, stubYear, STUB_HOSTS } from './github-stub.js'

// The GitHub contributions section (Contributions.tsx, content/contributions.ts):
// a year's calendar, drawn on one canvas the glass bends, fetched in the
// browser and kept per year in localStorage. The data comes from the stub
// (github-stub.js), never the real services.

const test = base.extend({
  ...stubFixtures,
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page)
    page.goto = async (url, options) => {
      const response = await goto(url, options)
      await page.waitForFunction(() => window.__booted || !window.__boot, null, { timeout: 15000 }).catch(() => { })
      return response
    }
    await provide(page)
  },
})

test.use({ serviceWorkers: 'block' })

const YEAR = new Date().getFullYear()
const CACHE = 'dinoweb.ghcontrib.v2.Cocoasaur'
const totalOf = year => stubYear(year).total[year]
const totalText = year => `${totalOf(year).toLocaleString('en')} contributions in ${year}`
const requests = page => {
  const seen = []
  page.on('request', request => { if (STUB_HOSTS.test(request.url())) seen.push(request.url()) })
  return seen
}

async function arrive(page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(720, 450)
  // (By its box: the board's view is clipped and paint-contained, which an
  // IntersectionObserver can misread while the board is fixed and moving.)
  const onGlass = selector => page.locator(selector).evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth })
  // Keys follow the sections' order: 4 is Contributions, right under
  // Experience. (Pressed again if the camera, still taking in the sections
  // just after the loading screen, let the first go.)
  await expect(async () => {
    await page.keyboard.press('4')
    await expect.poll(() => onGlass('#contributions .gh__years'), { timeout: 6000 }).toBe(true)
  }).toPass({ timeout: 20000 })
  await expect.poll(() => onGlass('#contributions .gh__foot'), { timeout: 15000 }).toBe(true)
  await expect(page.locator('html')).not.toHaveAttribute('data-flying', '', { timeout: 8000 })
  await page.waitForTimeout(800)
}

test('desktop: the calendar sits under Experience in its own git-scm colours, with the year\'s total and its peak, drawn for the glass', async ({ page }) => {
  const errors = []
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await arrive(page)
  const section = page.locator('#contributions')
  await expect(section).toHaveAttribute('data-screen', 'git')
  await expect(page.locator('.lens')).toHaveAttribute('data-screen', 'git', { timeout: 8000 })
  await expect(section.locator('p.label').first()).toHaveText('[03] activity — github @cocoasaur')
  await expect(section.getByRole('heading', { level: 2 })).toHaveText('Contributions')
  await expect(section.locator('.gh__total')).toHaveText(totalText(YEAR), { timeout: 10000 })
  await expect(section.locator('.gh__readout')).toHaveText(`peak — 40 contributions on oct 18th, ${YEAR}`)
  await expect(section.getByRole('img', { name: /GitHub contributions calendar/ })).toHaveAttribute('aria-label', new RegExp(totalText(YEAR)))
  // One canvas, not a cell per day, handed to the glass as a picture.
  const canvas = section.locator('canvas.gh__canvas')
  await expect(canvas).toHaveAttribute('data-bent', '')
  await expect.poll(() => canvas.evaluate(el => el.lensVersion ?? 0)).toBeGreaterThan(0)
  await expect(section.locator('canvas')).toHaveCount(1)
  // (No element per day: the words split for the lens are all there is.)
  expect(await section.locator('*').count()).toBeLessThan(200)
  // The board: under Experience, above Contact, in the middle column.
  const at = key => page.locator(`[data-cluster-key="${key}"]`).evaluate(el => ({ left: parseFloat(el.style.left), top: parseFloat(el.style.top), bottom: parseFloat(el.style.top) + el.offsetHeight }))
  const [experience, contributions, contact] = [await at('experience'), await at('contributions'), await at('contact')]
  expect(contributions.left).toBe(experience.left)
  expect(contributions.top).toBeGreaterThan(experience.bottom)
  expect(contact.top).toBeGreaterThan(contributions.bottom)
  expect(errors).toEqual([])
})

test('desktop: a year is fetched once when its tab is picked, then comes from what is kept', async ({ page }) => {
  const seen = requests(page)
  await arrive(page)
  const section = page.locator('#contributions')
  await expect(section.locator('.gh__total')).toHaveText(totalText(YEAR), { timeout: 10000 })
  const last = section.getByRole('button', { name: String(YEAR - 1) })
  await last.click()
  await expect(last).toHaveAttribute('aria-pressed', 'true')
  await expect(section.locator('.gh__total')).toHaveText(totalText(YEAR - 1), { timeout: 10000 })
  await section.getByRole('button', { name: String(YEAR) }).click()
  await last.click()
  await expect(section.locator('.gh__total')).toHaveText(totalText(YEAR - 1))
  await page.waitForTimeout(1500)
  expect(seen.filter(url => url.includes(`y=${YEAR - 1}`))).toHaveLength(1)
  expect(seen.filter(url => url.includes(`y=${YEAR}`))).toHaveLength(1)
  // Kept for the next visit: that year, and only the years the tabs offer.
  const kept = await page.evaluate(key => Object.keys(JSON.parse(localStorage.getItem(key))), CACHE)
  expect(kept.sort()).toEqual([String(YEAR - 1), String(YEAR)])
})

test('desktop: a kept year paints at once; this year\'s is checked again when it is old, a past year\'s never', async ({ page }) => {
  const seen = requests(page)
  await page.addInitScript(([key, year]) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    const day = `${year}-03-04`
    localStorage.setItem(key, JSON.stringify({
      [year]: { total: 7, days: [[day, 4, 7]], fetchedAt: Date.now() - 60 * 60 * 1000 },
      [year - 1]: { total: 3, days: [[`${year - 1}-03-04`, 2, 3]], fetchedAt: 0 },
    }))
  }, [CACHE, YEAR])
  // (Held back, so the old copy can be seen before the fresh one lands.)
  let release
  const held = new Promise(resolve => { release = resolve })
  await page.route(/jogruber/, async route => { await held; await route.fallback() })
  await arrive(page)
  const total = page.locator('#contributions .gh__total')
  await expect(total).toHaveText(`7 contributions in ${YEAR}`)
  release()
  await expect(total).toHaveText(totalText(YEAR), { timeout: 10000 })
  await page.getByRole('button', { name: String(YEAR - 1) }).click()
  await expect(total).toHaveText(`3 contributions in ${YEAR - 1}`)
  await page.waitForTimeout(1500)
  expect(seen.filter(url => url.includes(`y=${YEAR - 1}`))).toHaveLength(0)
})

test('desktop: with every source down it shows no signal, and retry tunes it in', async ({ page }) => {
  test.setTimeout(60000)
  // (Every source refused, each of its tries: page routes come before the stub's.)
  await page.route(STUB_HOSTS, route => route.abort())
  await arrive(page)
  const section = page.locator('#contributions')
  await expect(section.locator('.gh__readout')).toContainText('no signal', { timeout: 20000 })
  await expect(section.locator('.gh__total')).toHaveText(`— contributions in ${YEAR}`)
  await page.unroute(STUB_HOSTS)
  await section.getByRole('button', { name: 'retry' }).click()
  await expect(section.locator('.gh__total')).toHaveText(totalText(YEAR), { timeout: 10000 })
  await expect(section.locator('.gh__readout')).toContainText('peak')
})

test('desktop: pointing at a day reads it out and outlines it; off the calendar, the peak again', async ({ page }) => {
  await arrive(page)
  const section = page.locator('#contributions')
  await expect(section.locator('.gh__total')).toHaveText(totalText(YEAR), { timeout: 10000 })
  const readout = section.locator('.gh__readout')
  const canvas = section.locator('canvas')
  const box = await canvas.boundingBox()
  const drawn = await canvas.evaluate(el => el.lensVersion)
  // Into the middle of the grid, and held there while the board leans.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.45, { steps: 6 })
  await expect(readout).toHaveText(/^(no contributions|\d+ contributions?) on [a-z]{3} \d+(st|nd|rd|th), \d{4}$/, { timeout: 4000 })
  // (Drawn again with the day outlined, and the glass handed the new drawing.)
  expect(await canvas.evaluate(el => el.lensVersion)).toBeGreaterThan(drawn)
  await page.mouse.move(5, 5, { steps: 4 })
  await expect(readout).toHaveText(/^peak — /, { timeout: 4000 })
})

for (const size of [{ name: 'phone', width: 390, height: 844 }, { name: 'tablet', width: 820, height: 1180 }]) {
  test(`${size.name}: the year fits the glass without sideways scroll (two half-years on a phone)`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: true, isMobile: true, serviceWorkers: 'block' })
    const page = await context.newPage()
    await page.goto('./')
    await expect(page.locator('#contributions .gh__total')).toHaveText(totalText(YEAR), { timeout: 25000 })
    // (Measured once every section is in: until then React may hide the ones
    // already there, display: none, while the next one arrives.)
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
    await expect.poll(() => page.locator('.gh__canvas').evaluate(el => el.clientWidth), { timeout: 4000 }).toBeGreaterThan(0)
    const shape = await page.locator('.gh__canvas').evaluate(el => ({ w: el.clientWidth, h: el.clientHeight }))
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    // One band of 53 weeks is about 7 cells tall for 53+ wide; two halves
    // about 14 for 27.
    if (size.width < 600) expect(shape.h / shape.w).toBeGreaterThan(0.45)
    else expect(shape.h / shape.w).toBeLessThan(0.35)
    await context.close()
  })
}
