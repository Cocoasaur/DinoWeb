import { expect, test as base } from '@playwright/test'
import { stubFixtures } from './github-stub.js'

// Responsiveness: the portfolio holds together from a small phone to a wide
// desktop. At each size: nothing scrolls sideways, every section is there,
// no line of type is cut off by its own box (descenders included), long
// one-line names swipe far enough to show their last letter, the contact
// address fits, and a project opens to fill the screen and closes again.
// Also run against the live GitHub Pages site after each deploy
// (.github/workflows/pages.yml, PLAYWRIGHT_BASE_URL).

// Every visit waits for the loading screen to lift (as shell.spec.js does).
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

const VIEWPORTS = [
  { name: 'small phone', width: 320, height: 568 },
  { name: 'phone', width: 375, height: 812 },
  { name: 'phone landscape', width: 812, height: 375 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'tablet landscape', width: 1024, height: 768 },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'full hd', width: 1920, height: 1080 },
]
const SECTIONS = ['top', 'works', 'experience', 'contributions', 'about', 'certificates', 'craft', 'contact']

// Text boxes that clip (overflow hidden or clip) yet are shorter than their
// own text: a line cut off at the top or bottom.
const clippedText = page => page.evaluate(() => {
  const out = []
  // (Measured flat: the glass's per-word bends move words a pixel or two,
  // which counts as overflow but is drawn, not laid out. Put back before
  // anything paints.)
  const bent = [...document.querySelectorAll('.lens-unit')].filter(unit => unit.style.transform).map(unit => [unit, unit.style.transform])
  for (const [unit] of bent) unit.style.transform = ''
  for (const el of document.querySelectorAll('.marquee, .label, .display, h1, h2, h3, p')) {
    const style = getComputedStyle(el)
    if (!/hidden|clip/.test(style.overflowY) || !el.textContent.trim() || !el.offsetParent || el.clientHeight <= 2) continue
    // (A deliberate line clamp shows its own ellipsis.)
    if (style.webkitLineClamp !== 'none' && style.webkitLineClamp) continue
    if (el.scrollHeight > el.clientHeight + 1) out.push(`${el.className || el.tagName}: ${el.scrollHeight} > ${el.clientHeight} "${el.textContent.trim().slice(0, 40)}"`)
  }
  for (const [unit, transform] of bent) unit.style.transform = transform
  return out
})

// Each swiping line (Marquee) shifts at least as far as its words overflow.
const shortSwipes = page => page.evaluate(() => [...document.querySelectorAll('.marquee[data-overflow]')].flatMap(box => {
  const text = box.firstElementChild
  const words = text.offsetWidth - parseFloat(getComputedStyle(text).paddingRight)
  const shift = -parseFloat(box.style.getPropertyValue('--shift') || '0')
  // (The box's padding is bleed for the glass's bend, not room for words.)
  const own = getComputedStyle(box)
  const room = box.clientWidth - parseFloat(own.paddingLeft) - parseFloat(own.paddingRight)
  return shift + room + 0.5 >= words ? [] : [`"${text.textContent.trim().slice(0, 40)}": shifts ${shift}px, needs ${Math.ceil(words - room)}px`]
}))

const sideways = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const viewport of VIEWPORTS) {
  test(`responsive at ${viewport.width}×${viewport.height} (${viewport.name})`, async ({ page }) => {
    const errors = []
    page.on('pageerror', error => errors.push(String(error)))
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 10000 })
    await expect(page.getByRole('heading', { level: 1 })).toContainText('John Jessienel Arquesola')
    for (const id of SECTIONS) await expect(page.locator(`#${id}`), `section #${id}`).toHaveCount(1)
    expect(await sideways(page), 'sideways scroll').toBeLessThanOrEqual(0)

    const mode = await page.locator('.lens').getAttribute('data-mode')
    if (mode === 'page') {
      // The scrolling page: each section in turn, in full view, its
      // headings inside the screen and the page still never wider.
      // (Measured by their letters' boxes: a heading's letter masks bleed
      // past it on purpose, so its scrollWidth always reads a little wide.)
      const offscreen = []
      for (const id of SECTIONS) {
        await page.locator(`#${id}`).scrollIntoViewIfNeeded()
        await page.waitForTimeout(150)
        offscreen.push(...await page.locator(`#${id}`).evaluate(section => [...section.querySelectorAll('h1, h2, h3, .display')].flatMap(el => {
          if (!el.offsetParent || !el.textContent.trim()) return []
          // (The page's scroll slides the works sideways: only cards wholly
          // on screen must fit; the rest wait off to either side.)
          const card = el.closest('.works__track > .work')
          if (card) {
            const r = card.getBoundingClientRect()
            if (r.left < -1 || r.right > window.innerWidth + 1) return []
          }
          // (What shows: its text, or its visible parts — never the
          // screen-reader copy, which lies along one long line off to the side.)
          const parts = [...el.children].filter(child => !child.classList.contains('sr-only'))
          const rects = parts.length ? parts.map(part => part.getBoundingClientRect()) : [(() => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect() })()]
          const box = { width: Math.max(...rects.map(r => r.width)), left: Math.min(...rects.map(r => r.left)), right: Math.max(...rects.map(r => r.right)) }
          return box.width && (box.left < -1 || box.right > window.innerWidth + 1) ? [`${el.className || el.tagName}: ${Math.round(box.left)}…${Math.round(box.right)} of ${window.innerWidth}`] : []
        })))
      }
      expect(offscreen, 'headings past the edge of the screen').toEqual([])
      expect(await sideways(page), 'sideways scroll after scrolling').toBeLessThanOrEqual(0)
    }

    expect(await clippedText(page), 'text cut off by its box').toEqual([])
    // The contact address fits its box.
    const mail = await page.locator('.contact__mail').evaluate(el => ({ over: el.scrollWidth - el.clientWidth, text: el.textContent }))
    expect(mail.text).toContain('arquesola.jl@gmail.com')
    expect(mail.over, 'contact address wider than its box').toBeLessThanOrEqual(1)

    // A project opens to fill the screen, its notes inside it, and closes.
    if (mode === 'page') await page.locator('#works').scrollIntoViewIfNeeded()
    else {
      await page.mouse.move(viewport.width / 2, viewport.height / 2)
      await page.keyboard.press('2')
      await page.waitForTimeout(2600)
    }
    await page.getByRole('button', { name: 'Open Quarto' }).click()
    const dialog = page.getByRole('dialog', { name: 'Quarto' })
    await expect(dialog).toBeVisible()
    await expect(dialog).not.toHaveAttribute('data-flying', '', { timeout: 5000 })
    expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: viewport.width, height: viewport.height })
    await expect(dialog.locator('.tv__summary')).toBeVisible()
    const notes = await dialog.locator('.tv__info').boundingBox()
    expect(notes.x, 'notes start inside the screen').toBeGreaterThanOrEqual(-1)
    expect(notes.x + notes.width, 'notes end inside the screen').toBeLessThanOrEqual(viewport.width + 1)
    expect(await clippedText(page), 'text cut off in the project view').toEqual([])
    expect(await shortSwipes(page), 'swiping lines that stop short').toEqual([])
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 5000 })
    expect(await sideways(page), 'sideways scroll after the project').toBeLessThanOrEqual(0)
    expect(errors).toEqual([])
  })
}

// Samsung Internet's fixed layers are taller than its innerHeight while its
// bars show. The glass (--view-h) stops at innerHeight, and so must the board
// behind it: no strip of flat page between the rim and the browser's toolbar.
// (The board's page is a fixed layer, which its parent's overflow can't cut:
// lens.css contains the view's paint instead.) Stood in for here by a glass
// shorter than the screen.
test.describe('phone board', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('nothing of the board shows below the glass', async ({ page }) => {
    await page.goto('./')
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 10000 })
    await expect(page.locator('.lens')).toHaveAttribute('data-mode', 'board')
    await page.keyboard.press('3')
    await expect(page.locator('html')).not.toHaveAttribute('data-flying', '', { timeout: 4000 })
    await page.waitForTimeout(800)
    const below = 60
    const glass = await page.evaluate(gap => {
      const height = innerHeight - gap
      document.documentElement.style.setProperty('--view-h', `${height}px`)
      return height
    }, below)
    // (The Experience rows run past the screen's bottom here, so the strip
    // would show them.)
    const under = await page.evaluate(top => [...document.querySelectorAll('#experience .exp__row')].some(row => row.getBoundingClientRect().bottom > top), glass)
    expect(under, 'board content reaches past the glass').toBe(true)
    const hits = await page.evaluate(([top, gap]) => {
      const out = []
      for (let y = top + 2; y < top + gap; y += 8) {
        for (const x of [innerWidth * 0.2, innerWidth / 2, innerWidth * 0.8]) {
          const el = document.elementFromPoint(x, y)
          if (el?.closest('.page, .lens__view')) out.push(`${Math.round(x)},${Math.round(y)}: ${el.className.baseVal ?? el.className}`)
        }
      }
      return out
    }, [glass, below])
    expect(hits, 'page under the glass\'s bottom').toEqual([])
  })
})
