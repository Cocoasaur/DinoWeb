// The CRT's glass as numbers: no DOM, no animation, so it can be checked on
// its own (tests/e2e/glass.spec.js).

// ntch.design's glass, exactly (its CRT shader, CRT_PARAMS: curvature 25,
// aberration 0.05, vignette 60). A round barrel: positions are measured in
// the screen's own proportions, scaled so the corners sit at r² = 2, which
// makes the sides of a wide screen bend more than its top and bottom. A
// screen point s shows the page at s · (1 + K·r²) · FIT: FIT magnifies the
// middle (by 1/FIT) and lands the corners exactly on the corners, so the
// picture fills the glass and a band along each side falls outside it.
export const CURVATURE = 0.25
export const K = 0.35 * CURVATURE
export const FIT = 1 / (1 + 0.7 * CURVATURE)

// ntch's colour fringe (its CRT shader: aberration 0.05, uChroma =
// 1.15 · aberration, ×1.5 on a portrait screen). Each colour is sampled
// along the line from the middle, red pushed outward and blue inward, by
// fringeSpread(): zero in the middle, then growing fast towards the rim
// (d² + d⁴). Drawn on the glass's GL pictures only (pictures.js); the DOM's
// text stays clean.
export const ABERRATION = 0.05
export const CHROMA = 1.15 * ABERRATION
// Extra strength on a screen taller than it is wide.
export const PORTRAIT_CHROMA = 1.5
// Samples either side of the middle (the most; fewer where the spread is
// short), across this share of the spread.
export const FRINGE_HALF = 7
export const FRINGE_SPAN = 0.875
// Under this spread (px) a pixel takes one plain sample: the middle of the glass.
export const FRINGE_MIN_PX = 0.5
// (The lite tier draws pictures without it: with few samples, the long
// spread near the corners showed as separate ghost copies.)

/** The glass rectangle in the terms the warp is written in. */
export function lensGeometry({ left, top, width, height }) {
  // ntch's aspect: the screen's proportions, scaled to a diagonal of √2.
  const a = width / (height || 1)
  const o = Math.hypot(a, 1) / Math.SQRT2
  return {
    left, top, width, height,
    cx: left + width / 2,
    cy: top + height / 2,
    hw: width / 2,
    hh: height / 2,
    ax: a / o,
    ay: 1 / o,
    diag2: (width * width + height * height) / 4,
  }
}

// The barrel's factor at r², eased by `amount` (0 flat … 1 full): A + B·r².
const factor = amount => [1 + amount * (FIT - 1), amount * K * FIT]

/** The page point a screen point shows (viewport px): the glass's warp. */
export function warpPoint(g, x, y, amount = 1) {
  const nx = ((x - g.cx) / g.hw) * g.ax
  const ny = ((y - g.cy) / g.hh) * g.ay
  const [A, B] = factor(amount)
  const f = A + B * (nx * nx + ny * ny)
  return [g.cx + (x - g.cx) * f, g.cy + (y - g.cy) * f]
}

/**
 * Where a point of the page (viewport px) shows through the glass: the
 * inverse of warpPoint, ρ·(A + B·ρ²) = σ solved by Newton's method.
 * `amount` eases the bend (the views bend a little less, the rim's outline
 * less still).
 */
export function bend(g, x, y, amount = 1) {
  const qx = ((x - g.cx) / g.hw) * g.ax
  const qy = ((y - g.cy) / g.hh) * g.ay
  const sigma = Math.hypot(qx, qy)
  const [A, B] = factor(amount)
  if (sigma < 1e-6) return [g.cx + (x - g.cx) / A, g.cy + (y - g.cy) / A]
  let rho = sigma / A
  for (let i = 0; i < 6; i++) {
    const r2 = rho * rho
    rho -= (rho * (A + B * r2) - sigma) / (A + 3 * B * r2)
  }
  const k = rho / sigma
  return [g.cx + (x - g.cx) * k, g.cy + (y - g.cy) * k]
}

/** The black rim's thickness at the middle of each side (px), as Lens.jsx paints it. */
export function rimThickness(width) {
  const phone = width < 768
  return { x: phone ? 5 : width * 0.007, y: phone ? 9 : width * 0.0125 }
}

/**
 * How much of the flat page each side of the glass hides (px): with the
 * middle magnified, a band along every side falls outside the glass, widest
 * at the middle of each side (the corners show the page's own corners). What
 * fills the screen (a full-screen view, a focused card) keeps inside it.
 */
export function glassInsets(width, height) {
  const g = lensGeometry({ left: 0, top: 0, width, height })
  const rim = rimThickness(width)
  return {
    top: warpPoint(g, g.cx, rim.y)[1],
    bottom: height - warpPoint(g, g.cx, height - rim.y)[1],
    left: warpPoint(g, rim.x, g.cy)[0],
    right: width - warpPoint(g, width - rim.x, g.cy)[0],
  }
}

/** The fringe's strength on a `width` × `height` screen (ntch: ×1.5 in portrait). */
export function chromaFor(width, height) {
  return CHROMA * (height > width ? PORTRAIT_CHROMA : 1)
}

/**
 * ntch's fringe at a page point (viewport px): how far (px, along the line
 * from the middle, outward) the red is taken from; blue the same inward.
 * fromCentre · chroma · (d² + d⁴), d² the point's share of the half-diagonal².
 */
export function fringeSpread(g, x, y, chroma = chromaFor(g.width, g.height)) {
  const dx = x - g.cx
  const dy = y - g.cy
  const d2 = (dx * dx + dy * dy) / g.diag2
  const k = chroma * (d2 + d2 * d2)
  return [dx * k, dy * k]
}

/**
 * Where a screen point's blue shows (screen px), exactly as the GL pictures
 * draw it (pictures.js, FRINGE): ntch takes each pixel's red from half the
 * spread further out and its blue from half the spread further in, so the
 * blue image sits half the spread outward and the red half the spread
 * inward. The spread is ntch's, worked out at the page point the screen point
 * shows, then carried back onto the screen by the barrel's factor there. The
 * red's offset is the opposite. Everything else that fringes (warp.js) takes
 * it from here, so the DOM and the pictures match.
 */
export function screenFringe(g, x, y, chroma = chromaFor(g.width, g.height)) {
  const nx = ((x - g.cx) / g.hw) * g.ax
  const ny = ((y - g.cy) / g.hh) * g.ay
  const [A, B] = factor(1)
  const f = A + B * (nx * nx + ny * ny)
  const [sx, sy] = fringeSpread(g, g.cx + (x - g.cx) * f, g.cy + (y - g.cy) * f, chroma)
  return [(0.5 * sx) / f, (0.5 * sy) / f]
}

/** The barrel for a shader: aspect, K and FIT (see pictures.js). */
export function glassUniforms(g) {
  return { aspect: [g.ax, g.ay], k: K, fit: FIT }
}
