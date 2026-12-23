import { readFileSync } from 'node:fs'
import { expect, test as base } from '@playwright/test'
import { stubFixtures } from './github-stub.js'

const test = base.extend(stubFixtures)
import { CURVATURE, EDGE_FRINGE, curvatureFor, lensGeometry, warpPoint, bend, glassInsets, rimOutline, edgeBand, edgeFringe, outlineFringe, K, FIT, EDGE_STEPS, EDGE_FRINGE_DEPTH, EDGE_FRINGE_MAX_PX, MOBILE_EDGE_FRINGE_SCALE, MOBILE_EDGE_FRINGE_DEPTH } from '../../src/lens/glass.js'

// ntch.design's CRT shader, transcribed: a screen uv shows the page at warped.
function ntch(uv, width, height, curvature = 0.25) {
  const a = width / height
  const len = Math.hypot(a, 1) / Math.SQRT2
  const aspect = [a / len, 1 / len]
  const c = [(uv[0] * 2 - 1) * aspect[0], (uv[1] * 2 - 1) * aspect[1]]
  const r2 = c[0] * c[0] + c[1] * c[1]
  const f = (1 + curvature * 0.35 * r2) * (1 / (1 + 0.7 * curvature))
  return [(c[0] * f / aspect[0]) * 0.5 + 0.5, (c[1] * f / aspect[1]) * 0.5 + 0.5]
}

test('the glass is ntch\'s barrel, exactly', () => {
  expect(K).toBeCloseTo(0.0875, 6)
  expect(FIT).toBeCloseTo(1 / 1.175, 6)
  // (A phone's and a tablet's are the same glass, rounder.)
  for (const [width, height, curvature] of [[1440, 900, 0.25], [2000, 1040, 0.25], [2560, 1600, 0.25], [390, 844, 0.45], [820, 1180, 0.35]]) {
    const g = lensGeometry({ left: 0, top: 0, width, height })
    for (const [u, v] of [[0.5, 0.5], [0.1, 0.2], [0.9, 0.5], [0.5, 0.05], [0.02, 0.97], [0.7, 0.3]]) {
      const [wx, wy] = ntch([u, v], width, height, curvature)
      const [px, py] = warpPoint(g, u * width, v * height)
      expect(px).toBeCloseTo(wx * width, 6)
      expect(py).toBeCloseTo(wy * height, 6)
      // bend() undoes it: where the page point shows is the screen point.
      const [sx, sy] = bend(g, px, py)
      expect(Math.abs(sx - u * width) + Math.abs(sy - v * height)).toBeLessThan(1e-6)
    }
  }
})

test('rounder the narrower the screen, with no jump at any width, and a laptop\'s as it was', () => {
  for (const width of [320, 390, 480]) expect(curvatureFor(width)).toBe(0.45)
  expect(curvatureFor(820)).toBeCloseTo(0.35, 6)
  for (const width of [1180, 1280, 1440, 1536, 2560]) expect(curvatureFor(width)).toBe(CURVATURE)
  for (let width = 300; width < 1400; width++) {
    const step = curvatureFor(width) - curvatureFor(width + 1)
    expect(step).toBeGreaterThanOrEqual(0)
    expect(step).toBeLessThan(0.001)
  }
  // The loading screen is drawn before any script loads, through its own copy.
  const copy = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').match(/function curvature\(width\) \{[^}]+\}/)[0]
  const boot = new Function(`${copy}; return curvature`)()
  for (let width = 300; width < 1400; width += 7) expect(boot(width)).toBeCloseTo(curvatureFor(width), 9)
})

test('round, magnified in the middle, the corners on the corners', () => {
  const width = 2000
  const height = 1040
  const g = lensGeometry({ left: 0, top: 0, width, height })
  // The middle magnified by 1/FIT.
  const [mx] = bend(g, width / 2 + 10, height / 2)
  expect((mx - width / 2) / 10).toBeCloseTo(1 / FIT, 3)
  // The corners land on the corners.
  for (const [x, y] of [[0, 0], [width, 0], [0, height], [width, height]]) {
    const [bx, by] = bend(g, ...warpPoint(g, x, y))
    expect(Math.abs(bx - x) + Math.abs(by - y)).toBeLessThan(1e-6)
    const [px, py] = warpPoint(g, x, y)
    expect(Math.abs(px - x) + Math.abs(py - y)).toBeLessThan(1e-6)
  }
  // Round, not per axis: on a wide screen the glass hides more of the page's
  // height at the top than of its width at the sides.
  const inset = glassInsets(width, height)
  expect(inset.top / height).toBeGreaterThan(inset.left / width)
  expect(inset.top).toBeCloseTo(inset.bottom, 6)
  expect(inset.left).toBeCloseTo(inset.right, 6)
})

test('the colour fringe is an edge band: none in the middle, strongest at the visible edge, fading to nothing inward, pointing outward', () => {
  test.skip(!EDGE_FRINGE, 'the colour fringe is off for now (glass.js EDGE_FRINGE)')
  for (const [width, height] of [[2000, 1040], [1440, 900], [938, 733], [390, 844]]) {
    const band = edgeBand({ left: 0, top: 0, width, height })
    const depth = EDGE_FRINGE_DEPTH * Math.min(width, height)
    expect(band.depth).toBeCloseTo(depth, 9)
    // Nothing in the middle, nor anywhere deeper in than the band.
    expect(edgeFringe(band, width / 2, height / 2).amount).toBe(0)
    for (const [x, y] of rimOutline(width, height)) {
      const vx = x - width / 2
      const vy = y - height / 2
      const r = Math.hypot(vx, vy)
      // On the visible edge (the rim's outline): all of it, outward.
      const at = edgeFringe(band, x, y)
      expect(at.amount).toBeCloseTo(1, 3)
      expect(Math.hypot(at.dx, at.dy)).toBeCloseTo(EDGE_FRINGE_MAX_PX, 2)
      expect(at.dx * vx + at.dy * vy).toBeGreaterThan(0)
      // Just past the band's inner side, as good as none (the edge table is
      // read between its angles), and further in exactly none.
      const inside = k => edgeFringe(band, width / 2 + vx * (1 - (depth * k) / r), height / 2 + vy * (1 - (depth * k) / r)).amount
      expect(inside(1.01)).toBeLessThan(1e-3)
      for (const k of [1.25, 1.5, 3]) expect(inside(k)).toBe(0)
      // Falling steadily from the edge inward.
      let last = Infinity
      for (let d = 0; d <= depth; d += depth / 8) {
        const here = edgeFringe(band, width / 2 + vx * (1 - d / r), height / 2 + vy * (1 - d / r)).amount
        expect(here).toBeLessThanOrEqual(last + 1e-9)
        last = here
      }
    }
  }
  // The scrolling page's band: weaker, and its own depth.
  const page = edgeBand({ left: 0, top: 0, width: 390, height: 844 }, { scale: MOBILE_EDGE_FRINGE_SCALE, depth: MOBILE_EDGE_FRINGE_DEPTH })
  expect(page.max).toBeCloseTo(EDGE_FRINGE_MAX_PX * MOBILE_EDGE_FRINGE_SCALE, 9)
  expect(page.depth).toBeCloseTo(MOBILE_EDGE_FRINGE_DEPTH * 390, 9)
  // A box is tested along its whole outline: the strongest point of it.
  const band = edgeBand({ left: 0, top: 0, width: 2000, height: 1040 })
  const outline = []
  for (let i = 0; i <= 10; i++) outline.push([1500 + i * 48, 40], [1980, 40 + i * 30])
  const most = outlineFringe(band, outline)
  expect(most.amount).toBeCloseTo(Math.max(...outline.map(([x, y]) => edgeFringe(band, x, y).amount)), 12)
  expect(outlineFringe(band, [[900, 500], [1100, 500], [1100, 540], [900, 540]]).amount).toBe(0)
})

test('the DOM\'s fringe (glass.js) and the GL pictures\' fringe (pictures.js FRINGE_BAND) agree at every screen point', () => {
  test.skip(!EDGE_FRINGE, 'the colour fringe is off for now (glass.js EDGE_FRINGE)')
  // pictures.js's fringeAt, transcribed: the edge table as the texture holds
  // it (two bytes per entry), read by angle and interpolated.
  const shader = (band, px, py) => {
    const bytes = band.table.map(r => Math.round((r / band.most) * 65535))
    const edgeAt = i => (bytes[i] / 65535) * band.most
    const vx = px - band.cx
    const vy = py - band.cy
    const r = Math.hypot(vx, vy)
    if (r < 0.001) return [0, 0]
    const u = (Math.atan2(Math.abs(vy), Math.max(Math.abs(vx), 1e-6)) / (Math.PI / 2)) * EDGE_STEPS
    const i = Math.min(Math.floor(u), EDGE_STEPS - 1)
    const edge = edgeAt(i) + (edgeAt(i + 1) - edgeAt(i)) * (u - i)
    const t = 1 - (edge - r) / band.depth
    if (t <= 0) return [0, 0]
    const k = band.max * Math.min(t, 1) ** band.power
    return [(vx / r) * k, (vy / r) * k]
  }
  for (const [width, height] of [[2000, 1040], [1440, 900], [390, 844]]) {
    const band = edgeBand({ left: 0, top: 0, width, height })
    for (const [u, v] of [[0.5, 0.5], [0.02, 0.5], [0.05, 0.08], [0.98, 0.5], [0.5, 0.985], [0.3, 0.7], [0.97, 0.03]]) {
      const ours = edgeFringe(band, u * width, v * height)
      const [ex, ey] = shader(band, u * width, v * height)
      expect(ours.dx).toBeCloseTo(ex, 2)
      expect(ours.dy).toBeCloseTo(ey, 2)
    }
  }
})
