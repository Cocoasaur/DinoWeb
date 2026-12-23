import { readFileSync } from 'node:fs'
import { expect, test as base } from '@playwright/test'
import { stubFixtures } from './github-stub.js'

// Everything on the glass follows its curve, at rest and in hand: the text
// word by word (or letter by letter), and the dino along its edges.
const test = base.extend(stubFixtures)
test.use({ serviceWorkers: 'block', bypassCSP: true })
test.describe.configure({ timeout: process.env.CI ? 180_000 : 90_000 })

const GLASS = readFileSync(new URL('../../src/lens/glass.js', import.meta.url), 'utf8')
const SCREENS = [
  { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
  { name: 'tablet', use: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } },
  { name: 'laptop', use: { viewport: { width: 1440, height: 900 } } },
]

const open = async (page, key) => {
  await page.goto('./')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 25000 })
  await page.waitForTimeout(600)
  if (key) await page.keyboard.press(key)
  await page.waitForTimeout(2600)
  // The glass's own numbers, to check what is on it against.
  await page.evaluate(async source => {
    const glass = await import(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })))
    const world = document.querySelector('.page[data-lens-frame]')
    const g = glass.lensGeometry({ left: 0, top: 0, width: innerWidth, height: innerHeight })
    const flat = el => {
      let [x, y] = [el.offsetWidth / 2, el.offsetHeight / 2]
      for (let node = el; node && node !== world; node = node.offsetParent) {
        x += node.offsetLeft + (node === el ? 0 : node.clientLeft)
        y += node.offsetTop + (node === el ? 0 : node.clientTop)
      }
      return [x, y]
    }
    // (The words that are there to be read: not one still coming in.)
    const still = el => {
      for (let node = el.parentElement; node && node !== world; node = node.parentElement) if (!['none', '0px'].includes(getComputedStyle(node).translate)) return false
      return el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    }
    window.__glass = { ...glass, g }
    window.__words = () => [...world.querySelectorAll('.lens-unit')]
      .filter(el => el.offsetParent && el.textContent.trim() && !el.parentElement.closest('.lens-unit') && !el.closest('.marquee__text'))
      .map(el => ({ el, at: flat(el) }))
    // How far each word on the glass is from where the glass shows it (px).
    window.__astray = words => {
      const { x, y, scale } = world.lensOrigin
      return words.flatMap(({ el, at }) => {
        const [fx, fy] = [x + at[0] * scale, y + at[1] * scale]
        if (fx < 0 || fx > innerWidth || fy < 0 || fy > innerHeight || !still(el)) return []
        const [bx, by] = glass.bend(g, fx, fy)
        const box = el.getBoundingClientRect()
        return [{ word: el.textContent, off: Math.hypot(box.left + box.width / 2 - bx, box.top + box.height / 2 - by) }]
      })
    }
  }, GLASS)
}
const mean = list => list.reduce((sum, { off }) => sum + off, 0) / list.length
const worst = list => list.reduce((most, one) => (one.off > most.off ? one : most))

for (const screen of SCREENS) {
  test.describe(screen.name, () => {
    test.use(screen.use)

    // (Whole pixels of layout, and a tenth of one in the transforms: a word
    // reads up to a pixel and a half off without being so.)
    test('words lie on the curve at rest, and go on lying on it while the board is dragged', async ({ page }) => {
      await open(page, '3')
      const { rest, drag } = await page.evaluate(touch => new Promise(done => {
        const words = window.__words()
        const rest = window.__astray(words)
        const drag = []
        const at = { x: innerWidth / 2, y: innerHeight * 0.75 }
        const send = type => window.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: touch ? 'touch' : 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: at.x, clientY: at.y, bubbles: true }))
        send('pointerdown')
        let frame = 0
        const tick = () => {
          at.y -= 9
          send('pointermove')
          if (frame++ > 3) drag.push(...window.__astray(words))
          if (frame < 40) requestAnimationFrame(tick)
          else {
            send('pointerup')
            done({ rest, drag })
          }
        }
        requestAnimationFrame(tick)
      }), Boolean(screen.use.hasTouch))
      expect(rest.length).toBeGreaterThan(20)
      expect(drag.length).toBeGreaterThan(200)
      expect(worst(rest).off, `at rest: ${worst(rest).word}`).toBeLessThan(2.2)
      // (Bent whole while a finger dragged them, words were 3 px off on
      // average on a phone, and up to 12.)
      expect(mean(drag), 'dragged, on average').toBeLessThan(1.2)
    })

    test('no line of text is bent as one stiff piece', async ({ page }) => {
      await open(page)
      const stiff = []
      for (const key of ['1', '2', '3', '4', '5', '6', '7', '8']) {
        await page.keyboard.press(key)
        await page.waitForTimeout(1500)
        stiff.push(...await page.evaluate(() => {
          const { g, bend, warpPoint } = window.__glass
          const seen = new Set()
          const found = []
          const walk = document.createTreeWalker(document.querySelector('.lens .page'), NodeFilter.SHOW_TEXT)
          while (walk.nextNode()) {
            const el = walk.currentNode.parentElement
            if (!walk.currentNode.data.trim() || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
            // What bends it, and how far a corner of that lies off the curve.
            let host = el
            while (host && !host.style?.transform?.startsWith('matrix(')) host = host.parentElement
            if (!host || seen.has(host) || !host.offsetWidth) continue
            seen.add(host)
            const box = host.getBoundingClientRect()
            if (box.right < 20 || box.left > innerWidth - 20 || box.bottom < 20 || box.top > innerHeight - 20) continue
            const [w, h] = [host.offsetWidth, host.offsetHeight]
            const [x, y] = warpPoint(g, box.left + box.width / 2, box.top + box.height / 2)
            const [c, l, r, t, b] = [[0, 0], [-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]].map(([u, v]) => bend(g, x + u * w, y + v * h))
            const off = Math.max(...[[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([u, v]) => {
              const p = bend(g, x + u * w, y + v * h)
              return Math.hypot(p[0] - c[0] - (r[0] - l[0]) * u - (b[0] - t[0]) * v, p[1] - c[1] - (r[1] - l[1]) * u - (b[1] - t[1]) * v)
            }))
            // (More than one word in it, and visibly off: a long word on its
            // own is a word.)
            if (off > 2 && /\S\s+\S/.test(host.textContent)) found.push(`${host.textContent.trim().slice(0, 40)} (${off.toFixed(1)} px)`)
          }
          return found
        }))
      }
      expect(stiff).toEqual([])
    })

    test('the dino bows along its edges, and what takes the pointer bows with it', async ({ page }) => {
      await open(page)
      // (On a laptop the board leans with the pointer, and the dino floats:
      // its shapes are compared inside the drawing, where neither shows.)
      const { off, apart, straight } = await page.evaluate(() => {
        const { g, bend } = window.__glass
        const world = document.querySelector('.page[data-lens-frame]')
        const svg = document.querySelector('.dino')
        const block = svg.closest('[data-lens]')
        const [a, b, c, d, e, f] = block.style.transform.match(/-?[\d.]+/g).map(Number)
        let [bx, by] = [0, 0]
        for (let node = block; node && node !== world; node = node.offsetParent) {
          bx += node.offsetLeft
          by += node.offsetTop
        }
        const { x: ox, y: oy, scale } = world.lensOrigin
        const [w, h] = [block.offsetWidth, block.offsetHeight]
        const view = svg.viewBox.baseVal
        const unit = Math.min(w / view.width, h / view.height)
        const [px, py] = [(w - view.width * unit) / 2 - view.x * unit, (h - view.height * unit) / 2 - view.y * unit]
        const points = el => el.getAttribute('points').split(' ').map(pair => pair.split(',').map(Number))
        // A corner as drawn, through the glass; and as the page shows it.
        const truth = ([x, y]) => bend(g, ox + (bx + px + x * unit) * scale, oy + (by + py + y * unit) * scale)
        const shown = ([x, y]) => {
          const [lx, ly] = [px + x * unit - w / 2, py + y * unit - h / 2]
          return [ox + (bx + w / 2 + a * lx + c * ly + e) * scale, oy + (by + h / 2 + b * lx + d * ly + f) * scale]
        }
        const face = svg.querySelector('.dino__facet[data-name="face"]')
        const corners = [[94, 108], [247, 2], [237, 437]]
        const off = corners.map(corner => {
          const [tx, ty] = truth(corner)
          return Math.min(...points(face).map(shown).map(([x, y]) => Math.hypot(x - tx, y - ty)))
        })
        const hit = svg.querySelector('.dino__hit[data-name="face"]')
        return { off: Math.max(...off), apart: hit.getAttribute('points') !== face.getAttribute('points'), straight: points(face).length <= 5 }
      })
      expect(straight, 'its edges have points along them').toBe(false)
      expect(apart, 'the pointer\'s copy is the same shape').toBe(false)
      expect(off, 'corners on the curve').toBeLessThan(1.5)
    })
  })
}

for (const screen of SCREENS.filter(({ use }) => use.hasTouch)) {
  test.describe(`${screen.name}, full screen`, () => {
    test.use(screen.use)

    test('a document\'s bar lies under its words, and a project\'s lines keep their first letters', async ({ page }) => {
      await open(page, '8')
      await page.locator('#contact').getByText('résumé').first().evaluate(el => el.click())
      await expect(page.locator('.doc__hud')).toBeVisible({ timeout: 10000 })
      await page.waitForTimeout(1500)
      // (Its bar is drawn apart from its words: once it was bent twice.)
      const out = await page.evaluate(() => {
        const bar = [...document.querySelectorAll('.doc .lens__surface path')].map(path => path.getBoundingClientRect()).find(({ height }) => height > 10)
        return [...document.querySelectorAll('.doc__hud .lens-unit')].map(el => el.getBoundingClientRect())
          .filter(({ width }) => width).map(word => Math.max(bar.top - word.top, word.bottom - bar.bottom, bar.left - word.left, word.right - bar.right))
      })
      expect(out.length).toBeGreaterThan(3)
      expect(Math.max(...out), 'px a word reaches past its bar').toBeLessThan(2)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 8000 })

      await page.keyboard.press('2')
      await page.waitForTimeout(1600)
      await page.locator('.work__image').first().evaluate(el => el.click())
      await expect(page.locator('.tv__summary')).toBeVisible({ timeout: 10000 })
      await page.waitForTimeout(1500)
      const spare = await page.evaluate(() => {
        const box = document.querySelector('.tv__info').getBoundingClientRect()
        return Math.min(...[...document.querySelectorAll('.tv__summary .lens-unit')].map(el => el.getBoundingClientRect().left - box.left))
      })
      expect(spare, 'px between the first letters and the box that clips them').toBeGreaterThan(0)
    })
  })
}

test.describe('the contributions\' line', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('changes word by word under the pointer, on the curve, without the site being measured again', async ({ page }) => {
    await page.addInitScript(() => {
      window.__measures = 0
      const all = Element.prototype.querySelectorAll
      Element.prototype.querySelectorAll = function (selector) {
        if (selector === '[data-lens]' && this.classList.contains('lens')) window.__measures++
        return all.call(this, selector)
      }
    })
    await open(page, '4')
    const readout = page.locator('.gh__readout')
    await expect(readout).toContainText('contributions on')
    const box = await page.locator('.gh__canvas').boundingBox()
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5)
    await page.waitForTimeout(400)
    const before = await page.evaluate(() => window.__measures)
    const said = new Set()
    for (let i = 0; i < 16; i++) {
      await page.mouse.move(box.x + box.width * (0.3 + i * 0.025), box.y + box.height * 0.5)
      await page.waitForTimeout(40)
      said.add(await readout.textContent())
    }
    expect(said.size, 'days pointed at').toBeGreaterThan(6)
    expect(await page.evaluate(() => window.__measures) - before, 'full measures').toBe(0)
    await page.waitForTimeout(500)
    const words = await page.evaluate(() => window.__astray(window.__words().filter(({ el }) => el.closest('.gh__readout'))))
    expect(words.length).toBeGreaterThan(3)
    expect(worst(words).off, worst(words).word).toBeLessThan(2.2)
  })
})
