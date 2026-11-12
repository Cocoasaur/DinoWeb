import { expect, test } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

test('hero renders its content without errors or sideways scroll', async ({ page }) => {
  const errors = []
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', error => errors.push(String(error)))

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await page.goto('./')
    await expect(page.locator('html')).toHaveAttribute('data-dinoweb-shell', '2')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Logic meets imagination.')
    await expect(page.getByRole('img', { name: /exploded stack of four plates/i })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link')).toHaveCount(5)
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `sideways scroll at ${viewport.width}px`).toBeLessThanOrEqual(0)
  }
  expect(errors).toEqual([])
})

test('pointer parallax moves nearer plates further, and stops for reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('./')
  const offsets = async () => page.locator('.stack__layer').evaluateAll(layers => layers.map(layer => new DOMMatrix(getComputedStyle(layer).transform).m41))

  await page.mouse.move(1300, 200)
  await expect.poll(async () => Math.abs((await offsets()).at(-1))).toBeGreaterThan(10)
  const moved = (await offsets()).map(Math.abs)
  // Layers are ordered far to near; travel must grow with nearness.
  expect(moved).toEqual([...moved].sort((a, b) => a - b))
  expect(moved[0]).toBe(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.mouse.move(200, 700)
  await expect.poll(async () => (await offsets()).every(value => value === 0)).toBe(true)
})
