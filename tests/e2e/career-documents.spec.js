import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { openAbout } from './helpers/skills.js'

const profile = { width: 1440, height: 900 }
test.use({ viewport: profile, serviceWorkers: 'block', reducedMotion: 'reduce' })

test('previews and downloads both updated career documents', async ({ page }) => {
  test.setTimeout(60000)
  await openAbout(page, profile)
  await page.locator('.about-cv-viewer').scrollIntoViewIfNeeded()

  for (const [label, filename, pages] of [
    ['Résumé', 'John_Arquesola_Resume_ATS.pdf', 1],
    ['Curriculum Vitae', 'John_Arquesola_Curriculum_Vitae_ATS.pdf', 2],
  ]) {
    const tab = page.getByRole('tab', { name: label, exact: true })
    await tab.click()
    const panel = page.getByRole('tabpanel', { name: label, exact: true })
    await expect(panel.locator('.about-cv-page-wrap')).toHaveCount(pages)
    await expect(panel.locator('canvas').first()).toBeVisible()
    const pending = page.waitForEvent('download')
    await page.getByRole('link', { name: `Download ${label}`, exact: true }).click()
    const download = await pending
    expect(download.suggestedFilename()).toBe(filename)
    const expected = await readFile(new URL(`../../src/assets/resume/${filename}`, import.meta.url))
    expect(await readFile(await download.path())).toEqual(expected)
  }
})
