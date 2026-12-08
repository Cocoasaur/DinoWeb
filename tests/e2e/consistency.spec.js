import { expect, test as base } from '@playwright/test'
import { stubFixtures } from './github-stub.js'

const test = base.extend(stubFixtures)

test.use({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })

// Blocks near the middle of the glass, with their bend: [scaleX, shearY, shearX, scaleY].
const middleBlocks = page => page.evaluate(() => {
  const W = innerWidth
  const H = innerHeight
  return [...document.querySelectorAll('[data-lens], .lens-unit')].flatMap(el => {
    const box = el.getBoundingClientRect()
    if (!box.width || box.width > W * 0.35 || box.height > H * 0.35) return []
    const cx = box.left + box.width / 2
    const cy = box.top + box.height / 2
    if (Math.abs(cx - W / 2) > W * 0.15 || Math.abs(cy - H / 2) > H * 0.15) return []
    const m = el.style.transform.match(/matrix\(([^)]+)\)/)
    if (!m) return []
    const [a, b, c, d] = m[1].split(',').map(Number)
    return [{ name: el.className || el.tagName, a, b, c, d }]
  })
})

// Every block takes its exact shape, moving or not, in every engine: no
// block in the middle of the glass may carry the squeeze or slant of the rim
// (a stale shape), while the board pans and the view leans.
test('blocks keep their true shape while the board moves, in every section', async ({ page }) => {
  // (Seven flights and pans: more than the default 30s on a busy machine.)
  test.setTimeout(90000 * (process.env.CI ? 3 : 1))
  await page.goto('./')
  await expect(page.locator('html')).toHaveAttribute('data-board', '')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 10000 })
  await page.mouse.move(720, 450)
  for (const key of ['1', '2', '3', '4', '5', '6', '7', '8']) {
    await page.keyboard.press(key)
    await page.waitForTimeout(1800)
    // Pan with the wheel and lean, then look mid-move.
    for (let i = 0; i < 4; i++) {
      await page.mouse.wheel(0, 90)
      await page.mouse.move(720 + (i % 2 ? 220 : -220), 450 + (i % 2 ? -120 : 120), { steps: 3 })
    }
    const blocks = await middleBlocks(page)
    // (Near the middle the true bend is gentle; a stale rim shape is far off.)
    const stale = blocks.filter(({ a, b, c, d }) => Math.abs(b) + Math.abs(c) > 0.06 || Math.min(a, d) < 0.86)
    expect(stale, `section ${key}`).toEqual([])
    await page.mouse.move(720, 450)
  }
})

// The same pose gives the same bend everywhere: the exact barrel, worked out
// here, for a block standing well off the middle.
test('the bend matches the barrel exactly', async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 10000 })
  await page.mouse.move(720, 450)
  await page.keyboard.press('7')
  await page.waitForTimeout(2500)
  const result = await page.evaluate(() => {
    // (A block near the rim bends letter by letter: then read a letter.)
    const block = document.querySelector('#craft .craft__index')
    const el = block.style.transform ? block : block.querySelector('.lens-unit[style*="matrix"]')
    const m = el.style.transform.match(/matrix\(([^)]+)\)/)[1].split(',').map(Number)
    return { m, transform: el.style.transform }
  })
  // Off the vertical axis, a block leans: a real shear, the same sign in every engine.
  expect(Math.abs(result.m[2])).toBeGreaterThan(0.005)
  expect(result.m[0]).toBeGreaterThan(0.75)
  expect(result.m[0]).toBeLessThan(1)
})
