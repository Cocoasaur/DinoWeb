import { expect, test as base } from '@playwright/test'
import { stubFixtures } from './github-stub.js'

const test = base.extend(stubFixtures)

// The maintenance lock (scripts/maintenance.sh). Runs only against a locked
// build: VITE_MAINTENANCE=on npm run build, then PLAYWRIGHT_MAINTENANCE=1.
test.skip(process.env.PLAYWRIGHT_MAINTENANCE !== '1', 'only against a build made with VITE_MAINTENANCE=on')

for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  test(`locked (${name}): the loading screen says the site is under maintenance, and stays`, async ({ page }) => {
    test.setTimeout(90000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize(viewport)
    await page.goto('./')
    const boot = page.locator('#boot')
    await expect(boot).toHaveAttribute('data-state', 'locked')
    await expect(boot.locator('.boot__sr')).toHaveText('Under maintenance')
    await expect(boot.locator('.boot__hint')).not.toBeEmpty()
    await expect(boot).toBeVisible()
    // The site never starts, and nothing can lift the screen: not the app's
    // signal, a failure, or the minutes a slow load would take to give up.
    await page.evaluate(() => { window.__boot.done(); window.__boot.fail('timeout') })
    await page.waitForTimeout(50000)
    await expect(boot).toHaveAttribute('data-state', 'locked')
    await expect(boot.locator('.boot__sr')).toHaveText('Under maintenance')
    await expect(page.locator('#root')).toBeEmpty()
    expect(errors).toEqual([])
  })
}
