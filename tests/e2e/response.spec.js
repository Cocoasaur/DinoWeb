import { expect, test as base } from '@playwright/test'
import { stubFixtures } from './github-stub.js'

// How quickly the screen answers a hand, and that it never makes one wait.
// (On CI everything is drawn by the CPU, several times slower: the limits in
// time are eased there; what happens, and in which order, is not.)
const test = base.extend(stubFixtures)
const SLOW = process.env.CI ? 6 : process.env.PLAYWRIGHT_REQUIRE_HARDWARE_GPU === '1' ? 1 : 3

test.use({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })
// (Drawn by the CPU, a dense screen takes its time.)
test.describe.configure({ timeout: process.env.CI ? 180_000 : 90_000 })
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { sessionStorage.setItem('lens-quality', 'full') } catch { /* private mode */ } })
})

const open = async (page, key) => {
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.mouse.move(720, 450)
  if (key) await page.keyboard.press(key)
  await page.waitForTimeout(1600)
}
// Where the board is: its transform, as numbers.
const board = page => page.evaluate(() => {
  const world = [...document.querySelectorAll('[data-lens-frame]')].find(el => el.lensOrigin)
  return { ...world.lensOrigin }
})
// Every frame from now on: when, and where the board is.
const record = page => page.evaluate(() => {
  const world = [...document.querySelectorAll('[data-lens-frame]')].find(el => el.lensOrigin)
  const frames = (window.__frames = [])
  const run = (window.__run = {})
  const step = () => {
    if (window.__run !== run) return
    frames.push({ t: performance.now(), ...world.lensOrigin })
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
})
const recorded = page => page.evaluate(() => {
  window.__run = null
  return window.__frames
})
const still = async page => {
  let last = null
  await expect.poll(async () => {
    const now = await board(page)
    const same = last && Math.abs(now.x - last.x) + Math.abs(now.y - last.y) < 0.1 && now.scale === last.scale
    last = now
    return Boolean(same)
  }, { intervals: [150] }).toBe(true)
  return last
}

test('a click moves the board at once, and it lands soon after', async ({ page }) => {
  await open(page)
  await page.evaluate(() => document.addEventListener('click', () => { window.__clicked = performance.now() }, { capture: true, once: true }))
  await record(page)
  await page.locator('.plate__callout a[href="#about"]').click()
  await page.waitForTimeout(1500 * SLOW)
  const clicked = await page.evaluate(() => window.__clicked)
  const frames = (await recorded(page)).filter(frame => frame.t >= clicked)
  const from = frames[0]
  const to = frames.at(-1)
  const gone = frame => Math.hypot(frame.x - from.x, frame.y - from.y)
  const whole = gone(to)
  expect(whole).toBeGreaterThan(500)
  expect(frames.find(frame => gone(frame) > 8).t - clicked, 'under way').toBeLessThan(100 * SLOW)
  expect(frames.find(frame => gone(frame) > whole * 0.95).t - clicked, 'as good as there').toBeLessThan(700 * SLOW)
})

test('every link and button answers as it is held, and lets go', async ({ page }) => {
  await open(page)
  // Each of them, whatever section it is in.
  const deaf = await page.evaluate(async () => {
    const all = [...document.querySelectorAll('.lens a, .lens button')].filter(el => !el.disabled && el.getClientRects().length)
    const send = (el, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, button: 0, clientX: 5, clientY: 5 }))
    const missed = []
    for (const el of all) {
      send(el, 'pointerdown')
      if (!el.closest('[data-pressed]')) missed.push(el.outerHTML.slice(0, 80))
      send(el, 'pointerup')
    }
    await new Promise(resolve => setTimeout(resolve, 300))
    return { count: all.length, missed, left: document.querySelectorAll('[data-pressed]').length }
  })
  expect(deaf.count).toBeGreaterThan(20)
  expect(deaf.missed).toEqual([])
  expect(deaf.left).toBe(0)

  // By hand: the words brighten and dip, and so does the cursor.
  const link = page.locator('.plate__callout a[href="#works"]')
  await link.hover()
  await page.waitForTimeout(500)
  const words = () => link.evaluate(el => {
    const piece = el.querySelector('.beam') ?? el
    const style = getComputedStyle(piece)
    return { color: style.color, dip: style.translate }
  })
  const before = await words()
  const box = await link.boundingBox()
  await page.mouse.down()
  const held = await words()
  expect(held.color).not.toBe(before.color)
  expect(held.dip).toBe('0px 1px')
  await expect(page.locator('.cursor')).toHaveAttribute('data-down', '')
  // Dragged off instead: no longer pressed, and no longer a click.
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 60, { steps: 4 })
  await expect(page.locator('[data-pressed]')).toHaveCount(0)
  await page.mouse.up()
  await expect(page.locator('.cursor')).not.toHaveAttribute('data-down', '')
})

test('a notch of the wheel glides; a trackpad stays exact', async ({ page }) => {
  await open(page, '5')
  const run = async delta => {
    const before = await still(page)
    await record(page)
    await page.mouse.wheel(0, delta)
    // (0.12 s of gliding, in as many frames as the machine draws in that.)
    await page.waitForTimeout(150 * SLOW)
    const frames = await recorded(page)
    const moved = frames.map(frame => Math.round((before.y - frame.y) / before.scale))
    return { steps: new Set(moved.filter(y => y > 1 && y < delta - 1)).size, most: Math.max(...moved) }
  }
  const notch = await run(120)
  expect(notch.steps, 'in between').toBeGreaterThan(process.env.CI ? 0 : 1)
  expect(Math.abs(notch.most - 120)).toBeLessThan(4)
  const pad = await run(33)
  expect(pad.steps).toBe(0)
  expect(Math.abs(pad.most - 33)).toBeLessThan(2)
})

test('a document on its way in is called off by Escape, or by a press elsewhere', async ({ page }) => {
  await open(page, '8')
  const link = page.locator('#contact [data-doc-link]').first()
  const rest = await still(page)
  for (const callOff of [() => page.keyboard.press('Escape'), () => page.mouse.click(720, 130)]) {
    await link.click()
    await page.waitForTimeout(180)
    expect((await board(page)).scale, 'zooming in').toBeGreaterThan(rest.scale)
    await callOff()
    await page.waitForTimeout(1300 * Math.min(2, SLOW))
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const back = await still(page)
    expect(Math.abs(back.scale - rest.scale)).toBeLessThan(0.01)
  }
  // And left alone, it opens; Escape closes it.
  await link.click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a project turned back mid-flight goes home from where it is, and the next opens without waiting', async ({ page }) => {
  await open(page, '2')
  const rest = await still(page)
  const cards = page.locator('#works .work')
  const seen = await cards.evaluateAll(all => all.map((el, i) => ({ i, r: el.getBoundingClientRect() })).filter(({ r }) => r.left > 120 && r.right < innerWidth - 120 && r.top > 80 && r.bottom < innerHeight - 40).map(({ i }) => i))
  expect(seen.length).toBeGreaterThan(1)
  const view = page.locator('[role="dialog"]')
  // (Escape pressed from inside the page, on the frame the view is half lit,
  // and its light noted on every frame after.)
  await page.evaluate(() => {
    const lit = (window.__lit = [])
    let pressed = false
    const step = () => {
      const el = document.querySelector('[role="dialog"]')
      const now = el ? Number(el.style.getPropertyValue('--arrive') || (pressed ? 0 : 1)) : null
      if (pressed) lit.push(now)
      else if (now > 0.2 && now < 0.9) {
        pressed = true
        lit.push(now)
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      }
      if (!pressed || el) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })
  await cards.nth(seen[0]).click()
  await expect.poll(() => page.evaluate(() => window.__lit.length > 1 && !document.querySelector('[role="dialog"]')), { timeout: 8000 }).toBe(true)
  const lit = await page.evaluate(() => window.__lit)
  expect(Math.max(...lit), 'never brighter on its way out').toBeLessThanOrEqual(lit[0] + 0.02)
  const back = await still(page)
  expect(Math.abs(back.scale - rest.scale)).toBeLessThan(0.01)

  // Closing one, a press on another card opens that at once.
  await cards.nth(seen[0]).click()
  await expect(view).not.toHaveAttribute('data-flying', '', { timeout: 8000 })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(120)
  await cards.nth(seen[1]).locator('button').first().dispatchEvent('click')
  await expect(view).toHaveCount(1)
  await expect(view).not.toHaveAttribute('data-flying', '', { timeout: 8000 })
  await expect(view).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(view).toHaveCount(0)
  expect(Math.abs((await still(page)).scale - rest.scale)).toBeLessThan(0.01)
})

test('dragged while something flies home, the board follows the hand and still ends at full size', async ({ page }) => {
  await open(page, '2')
  const rest = await still(page)
  const view = page.locator('[role="dialog"]')
  await page.locator('#works .work button').first().dispatchEvent('click')
  await expect(view).not.toHaveAttribute('data-flying', '', { timeout: 8000 })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  await page.mouse.move(720, 500)
  await page.mouse.down()
  await page.mouse.move(700, 380, { steps: 6 })
  await expect(page.locator('html')).toHaveAttribute('data-dragging', '')
  await page.mouse.up()
  await expect(view).toHaveCount(0)
  expect(Math.abs((await still(page)).scale - rest.scale)).toBeLessThan(0.01)
})

test.describe('by finger', () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true })

  test('a tapped tool lifts, and a tapped facet stays out as the board leaves', async ({ page }) => {
    await open(page)
    const facet = page.locator('.dino__hits a').first()
    const r = await facet.boundingBox()
    await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2)
    await page.waitForTimeout(60)
    await expect(page.locator('.dino__facet.is-active')).toHaveCount(1)
    await expect(page.locator('.dino__facet.is-active')).toHaveCount(0, { timeout: 4000 })

    await page.evaluate(() => { location.hash = '' })
    await page.keyboard.press('5')
    await page.waitForTimeout(1500)
    const square = page.locator('.chess__sq').first()
    await square.evaluate(el => el.dispatchEvent(new PointerEvent('click', { bubbles: true, pointerType: 'touch' })))
    await expect(square).toHaveAttribute('data-up', '')
    await expect.poll(() => square.locator('.chess__piece').evaluate(el => getComputedStyle(el).scale)).toBe('1.1')
    const other = page.locator('.chess__sq').nth(1)
    await other.evaluate(el => el.dispatchEvent(new PointerEvent('click', { bubbles: true, pointerType: 'touch' })))
    await expect(square).not.toHaveAttribute('data-up', '')
    await expect(other).toHaveAttribute('data-up', '')
  })
})
