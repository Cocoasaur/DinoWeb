import { expect, test } from '@playwright/test'
import { lensGeometry, warpPoint, bend, glassInsets, fringeSpread, screenFringe, chromaFor, K, FIT, CHROMA, PORTRAIT_CHROMA } from '../../src/lens/glass.js'
import { aspectOf } from '../../src/lens/gl.js'

// ntch.design's CRT shader, transcribed: a screen uv shows the page at warped.
function ntch(uv, width, height) {
  const a = width / height
  const len = Math.hypot(a, 1) / Math.SQRT2
  const aspect = [a / len, 1 / len]
  const c = [(uv[0] * 2 - 1) * aspect[0], (uv[1] * 2 - 1) * aspect[1]]
  const r2 = c[0] * c[0] + c[1] * c[1]
  const f = (1 + 0.25 * 0.35 * r2) * (1 / (1 + 0.7 * 0.25))
  return [(c[0] * f / aspect[0]) * 0.5 + 0.5, (c[1] * f / aspect[1]) * 0.5 + 0.5]
}

test('the glass is ntch\'s barrel, exactly', () => {
  expect(K).toBeCloseTo(0.0875, 6)
  expect(FIT).toBeCloseTo(1 / 1.175, 6)
  for (const [width, height] of [[1440, 900], [2000, 1040], [2560, 1600], [390, 844]]) {
    const g = lensGeometry({ left: 0, top: 0, width, height })
    for (const [u, v] of [[0.5, 0.5], [0.1, 0.2], [0.9, 0.5], [0.5, 0.05], [0.02, 0.97], [0.7, 0.3]]) {
      const [wx, wy] = ntch([u, v], width, height)
      const [px, py] = warpPoint(g, u * width, v * height)
      expect(px).toBeCloseTo(wx * width, 6)
      expect(py).toBeCloseTo(wy * height, 6)
      // bend() undoes it: where the page point shows is the screen point.
      const [sx, sy] = bend(g, px, py)
      expect(Math.abs(sx - u * width) + Math.abs(sy - v * height)).toBeLessThan(1e-6)
    }
  }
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

test('the colour fringe is ntch\'s: none in the middle, growing to the rim, spread along the line from the middle', () => {
  expect(CHROMA).toBeCloseTo(1.15 * 0.05, 9)
  const width = 2000
  const height = 1040
  const g = lensGeometry({ left: 0, top: 0, width, height })
  // ntch's spread, transcribed: fromCenter · uChroma · (d2 + d2²), d2 against the half-layout².
  const ntch = (x, y) => {
    const fx = x - width / 2
    const fy = y - height / 2
    const d2 = (fx * fx + fy * fy) / ((width / 2) ** 2 + (height / 2) ** 2)
    const k = CHROMA * (d2 + d2 * d2)
    return [fx * k, fy * k]
  }
  for (const [x, y] of [[1000, 520], [1200, 600], [100, 900], [1990, 10], [0, 520]]) {
    const [sx, sy] = fringeSpread(g, x, y)
    const [nx, ny] = ntch(x, y)
    expect(sx).toBeCloseTo(nx, 9)
    expect(sy).toBeCloseTo(ny, 9)
  }
  // Nothing in the middle: under the single-sample threshold well out from it.
  expect(Math.hypot(...fringeSpread(g, 1000, 520))).toBe(0)
  expect(Math.hypot(...fringeSpread(g, 1150, 600))).toBeLessThan(0.5)
  // Growing steadily towards the rim, along the line from the middle (outward).
  let last = 0
  for (let x = 1000; x <= 2000; x += 100) {
    const [sx, sy] = fringeSpread(g, x, 520)
    const reach = Math.hypot(sx, sy)
    expect(reach).toBeGreaterThanOrEqual(last)
    if (x > 1000) expect(sx).toBeGreaterThan(0)
    expect(sy).toBeCloseTo(0, 9)
    last = reach
  }
  const [cx, cy] = fringeSpread(g, 0, 0)
  expect(cx).toBeLessThan(0)
  expect(cy).toBeLessThan(0)
  // A portrait screen fringes 1.5× as much.
  expect(chromaFor(844, 390)).toBeCloseTo(CHROMA, 9)
  expect(chromaFor(390, 844)).toBeCloseTo(CHROMA * PORTRAIT_CHROMA, 9)
})

test('the DOM\'s fringe (warp.js) and the GL pictures\' fringe (pictures.js) agree at every screen point', () => {
  // pictures.js's FRINGE shader, transcribed: the blue sample is taken half
  // the spread inward, so the blue image sits half the spread outward.
  const shader = (sx, sy, width, height) => {
    const [ax, ay] = aspectOf(width, height)
    const hx = width / 2
    const hy = height / 2
    const nx = ((sx - hx) / hx) * ax
    const ny = ((sy - hy) / hy) * ay
    const f = (1 + K * (nx * nx + ny * ny)) * FIT
    const fx = (sx - hx) * f
    const fy = (sy - hy) * f
    const d2 = (fx * fx + fy * fy) / (hx * hx + hy * hy)
    const chroma = chromaFor(width, height)
    return [(0.5 * fx * chroma * (d2 + d2 * d2)) / f, (0.5 * fy * chroma * (d2 + d2 * d2)) / f]
  }
  for (const [width, height] of [[2000, 1040], [1440, 900], [390, 844]]) {
    const g = lensGeometry({ left: 0, top: 0, width, height })
    for (const [u, v] of [[0.5, 0.5], [0.05, 0.08], [0.9, 0.5], [0.5, 0.97], [0.3, 0.7], [0.99, 0.01]]) {
      const [dx, dy] = screenFringe(g, u * width, v * height)
      const [ex, ey] = shader(u * width, v * height, width, height)
      expect(dx).toBeCloseTo(ex, 9)
      expect(dy).toBeCloseTo(ey, 9)
    }
  }
  // Blue outward, red (the opposite) inward; nothing in the middle.
  const g = lensGeometry({ left: 0, top: 0, width: 2000, height: 1040 })
  expect(screenFringe(g, 1000, 520)).toEqual([0, 0])
  const [bx, by] = screenFringe(g, 40, 40)
  expect(bx).toBeLessThan(0)
  expect(by).toBeLessThan(0)
  expect(screenFringe(g, 1960, 520)[0]).toBeGreaterThan(0)
})
