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

// That is the glass of a desktop screen. On a narrow one the same strength
// is a smaller bow in px (a line near the top of a phone rose 7 px where a
// laptop's rises 32), and read as flat: a phone's glass is rounder, a
// tablet's in between, blended by width so no size jumps. (index.html draws
// the loading screen through a copy of this: change both.)
export const CURVES = [[480, 0.45], [820, 0.35], [1180, CURVATURE]]
/** How curved the glass of a screen `width` px wide is. */
export function curvatureFor(width) {
  if (width <= CURVES[0][0]) return CURVES[0][1]
  for (let i = 1; i < CURVES.length; i++) {
    const [from, a] = CURVES[i - 1]
    const [to, b] = CURVES[i]
    if (width < to) return a + ((b - a) * (width - from)) / (to - from)
  }
  return CURVATURE
}
/** Its barrel, as K and FIT above. */
export function barrelFor(width) {
  const curvature = curvatureFor(width)
  return { k: 0.35 * curvature, fit: 1 / (1 + 0.7 * curvature) }
}

// The colour fringe: a thin band along the glass's visible edge (the rim's
// bowed outline), where each colour is pulled a little apart along the line
// from the middle, as ntch's glass does: red sits inward, blue outward, a
// soft smear rather than copies. Strongest at the edge, nothing a short way
// in, the middle untouched. One model (edgeFringe) for everything: the DOM's
// text, icons and hairlines (warp.ts) and the GL pictures (pictures.ts,
// BentImage.tsx), so they match where they meet.
// Off for now (2026-11-30): the type reads cleaner and the glass runs lighter
// without it. Everything below stays, so turning it on again is this line.
export const EDGE_FRINGE = false
// The band's depth, as a share of the glass's short side: narrow, so it
// never reaches the reading area.
export const EDGE_FRINGE_DEPTH = 0.05
// How far each colour moves right at the edge (CSS px).
export const EDGE_FRINGE_MAX_PX = 4
// The fade across the band: over 1 hugs the edge, under 1 reaches further in.
export const EDGE_FRINGE_POWER = 1.4
// Each colour's strength right at the edge (0–1); it fades with the offset.
// (In the GL layers: how far each colour moves from the plain picture
// towards the split one.)
export const EDGE_FRINGE_ALPHA = 0.85
// Under this offset (CSS px) nothing is written or drawn.
export const EDGE_FRINGE_MIN_PX = 0.25
// Each colour is blurred by this share of its offset: coloured edges, not a haze.
export const EDGE_FRINGE_SMEAR = 0.3
// The lite tier: the same band, its offsets scaled by this (and drawn the
// cheapest way: fewer GL taps, no blur on the DOM's drop-shadows).
export const EDGE_FRINGE_LITE = 0.6
// The pictures' offsets relative to the DOM's (over 1: pictures smear more).
export const PICTURE_FRINGE_SCALE = 1
// The scrolling page (phones, touch screens: page mode): a weaker band.
export const MOBILE_EDGE_FRINGE = false
export const MOBILE_EDGE_FRINGE_SCALE = 0.6
export const MOBILE_EDGE_FRINGE_DEPTH = 0.05
// The colours, per screen tone: 'paper' (light screens) and 'ink' (dark
// ones, where the same red and blue would sink into the black).
export const FRINGE_COLOURS = {
  paper: { red: '255,0,40', blue: '0,90,255' },
  ink: { red: '255,70,90', blue: '70,150,255' },
}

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
    ...barrelFor(width),
  }
}

// The barrel's factor at r², eased by `amount` (0 flat … 1 full): A + B·r².
const factor = (g, amount) => [1 + amount * (g.fit - 1), amount * g.k * g.fit]

/** The page point a screen point shows (viewport px): the glass's warp. */
export function warpPoint(g, x, y, amount = 1) {
  const nx = ((x - g.cx) / g.hw) * g.ax
  const ny = ((y - g.cy) / g.hh) * g.ay
  const [A, B] = factor(g, amount)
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
  const [A, B] = factor(g, amount)
  if (sigma < 1e-6) return [g.cx + (x - g.cx) / A, g.cy + (y - g.cy) / A]
  let rho = sigma / A
  for (let i = 0; i < 6; i++) {
    const r2 = rho * rho
    rho -= (rho * (A + B * r2) - sigma) / (A + 3 * B * r2)
  }
  const k = rho / sigma
  return [g.cx + (x - g.cx) * k, g.cy + (y - g.cy) * k]
}

/** The black rim's thickness at the middle of each side (px), as Lens.tsx paints it. */
export function rimThickness(width) {
  const phone = width < 768
  return { x: phone ? 5 : width * 0.007, y: phone ? 9 : width * 0.0125 }
}

// The rim's outline is the screen's rounded rectangle seen through the
// barrel at this share of its strength: the corners draw in further than the
// middle of each side, so the sides bow out like a curved CRT.
export const RIM_BULGE = 0.4

/**
 * The glass window inside the rim (the bowed CRT outline) as points, for a
 * `width` × `height` screen: scaled back so the middle of each side sits at
 * the rim's thickness from the edge. Lens.tsx paints the rim along it; the
 * colour fringe's band is measured in from it.
 */
export function rimOutline(width, height) {
  const phone = width < 768
  const { x: rimX, y: rimY } = rimThickness(width)
  const radius = phone ? 22 : width * 0.03
  const g = lensGeometry({ left: 0, top: 0, width, height })
  const corners = [
    [width - radius, radius, -90],
    [width - radius, height - radius, 0],
    [radius, height - radius, 90],
    [radius, radius, 180],
  ]
  const points = []
  corners.forEach(([x, y, start], index) => {
    for (let step = 0; step <= 10; step++) {
      const angle = ((start + step * 9) * Math.PI) / 180
      points.push([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius])
    }
    // The straight run to the next corner gets points too, so it bends.
    const [nx, ny] = corners[(index + 1) % 4]
    const angle = ((start + 90) * Math.PI) / 180
    const [ex, ey] = [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius]
    const [tx, ty] = [nx + Math.cos(angle) * radius, ny + Math.sin(angle) * radius]
    for (let run = 1; run < 24; run++) points.push([ex + ((tx - ex) * run) / 24, ey + ((ty - ey) * run) / 24])
  })
  const bent = points.map(([x, y]) => bend(g, x, y, RIM_BULGE))
  const kx = (g.hw - rimX) / Math.max(...bent.map(([x]) => Math.abs(x - g.cx)))
  const ky = (g.hh - rimY) / Math.max(...bent.map(([, y]) => Math.abs(y - g.cy)))
  return bent.map(([x, y]) => [g.cx + (x - g.cx) * kx, g.cy + (y - g.cy) * ky])
}

// The visible edge as a table: its distance from the middle (px) at
// EDGE_STEPS + 1 even angles across a quarter turn (the outline is mirrored
// across both axes), read between entries by straight interpolation. Exact
// to the rim's own outline (a fitted curve missed it by up to 18 px on a wide
// screen), and small enough to hand a shader as a one-row texture.
export const EDGE_STEPS = 256

// Where a ray from the middle at angle `theta` (0 … π/2) leaves the outline.
function rayExit(points, theta) {
  const ux = Math.cos(theta)
  const uy = Math.sin(theta)
  let far = 0
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i]
    const [bx, by] = points[(i + 1) % points.length]
    const ex = bx - ax
    const ey = by - ay
    const det = ex * uy - ey * ux
    if (Math.abs(det) < 1e-9) continue
    // ray: t·u; segment: a + s·e. Solve t·u = a + s·e.
    const t = (ex * ay - ey * ax) / det
    const k = (ux * ay - uy * ax) / det
    if (t > 0 && k >= 0 && k <= 1) far = Math.max(far, t)
  }
  return far
}

const tables = new Map()
/**
 * The visible edge for a `width` × `height` screen, moved in by `safe`
 * (safe-area insets, px): { table (Float32Array of EDGE_STEPS + 1 distances
 * from the middle, px), most (the largest), shift: [x, y] (the middle's move,
 * px) }.
 */
export function edgeTable(width, height, safe = null) {
  const s = safe ?? { top: 0, right: 0, bottom: 0, left: 0 }
  const key = `${width}x${height}:${s.top},${s.right},${s.bottom},${s.left}`
  if (tables.has(key)) return tables.get(key)
  const cx = width / 2
  const cy = height / 2
  // (Squeezed into the safe area: each axis by what it loses.)
  const outline = rimOutline(width, height)
  const hx = Math.max(...outline.map(([x]) => Math.abs(x - cx)))
  const hy = Math.max(...outline.map(([, y]) => Math.abs(y - cy)))
  const sx = Math.max(0.05, (hx - (s.left + s.right) / 2) / hx)
  const sy = Math.max(0.05, (hy - (s.top + s.bottom) / 2) / hy)
  const points = outline.map(([x, y]) => [(x - cx) * sx, (y - cy) * sy])
  const table = new Float32Array(EDGE_STEPS + 1)
  for (let i = 0; i <= EDGE_STEPS; i++) table[i] = rayExit(points, ((i / EDGE_STEPS) * Math.PI) / 2)
  const edge = { table, most: Math.max(...table), shift: [(s.left - s.right) / 2, (s.top - s.bottom) / 2] }
  if (tables.size > 16) tables.clear()
  tables.set(key, edge)
  return edge
}

// The edge's distance from the middle towards (|vx|, |vy|), from the table.
function edgeRadius(table, ax, ay) {
  const u = (Math.atan2(ay, ax) / (Math.PI / 2)) * EDGE_STEPS
  const i = Math.min(EDGE_STEPS - 1, Math.floor(u))
  const f = u - i
  return table[i] + (table[i + 1] - table[i]) * f
}

/**
 * The colour fringe's band for a glass rectangle ({ left, top, width,
 * height }, viewport px): its middle, its edge (edgeTable), the band's depth
 * and the offset at the edge. `scale` weakens it (the lite tier, the
 * scrolling page), `depth` sets the band's share of the short side, `safe`
 * moves the edge in by the screen's safe-area insets. Null when it is off.
 *
 * @param {{ left: number, top: number, width: number, height: number }} rect
 * @param {{ scale?: number, depth?: number, safe?: { top: number, right: number, bottom: number, left: number } | null }} [options]
 */
export function edgeBand({ left, top, width, height }, { scale = 1, depth = EDGE_FRINGE_DEPTH, safe = null } = {}) {
  if (!EDGE_FRINGE || scale <= 0 || !width || !height) return null
  const edge = edgeTable(Math.round(width), Math.round(height), safe)
  return {
    cx: left + width / 2 + edge.shift[0],
    cy: top + height / 2 + edge.shift[1],
    table: edge.table,
    most: edge.most,
    depth: depth * Math.min(width, height),
    max: EDGE_FRINGE_MAX_PX * scale,
    power: EDGE_FRINGE_POWER,
  }
}

const NONE = Object.freeze({ dx: 0, dy: 0, amount: 0, past: false })

/**
 * The fringe at a screen point (viewport px) for a band (edgeBand): how
 * far the blue moves (dx, dy: outward, away from the glass's middle; the red
 * moves the same inward) and how strong it is (amount, 0–1). amount is 1 at
 * the visible edge (and past it), falls as (1 − inward / depth)^POWER and is
 * exactly 0 from the band's inner side inward, and at the middle.
 */
export function edgeFringe(band, x, y) {
  if (!band) return NONE
  const vx = x - band.cx
  const vy = y - band.cy
  const r = Math.hypot(vx, vy)
  if (r < 1e-6) return NONE
  const inward = edgeRadius(band.table, Math.abs(vx), Math.abs(vy)) - r
  const t = 1 - inward / band.depth
  if (t <= 0) return NONE
  const amount = Math.min(1, t) ** band.power
  const off = band.max * amount
  // (past: beyond the visible edge, under the rim, where nothing shows.)
  return { dx: (vx / r) * off, dy: (vy / r) * off, amount, past: inward < 0 }
}

// ---- The band in the GL layers (pictures.ts, surface.ts, BentImage.tsx) ----

// Samples each side of a colour's centre in the picture layers, at most
// (fewer where the offset is short): FRINGE_TAPS on the full tier,
// LITE_FRINGE_TAPS on lite.
export const FRINGE_TAPS = 3
export const LITE_FRINGE_TAPS = 2

/**
 * The band for a fragment shader: uniforms uEdge (the edge table as a
 * texture, edgeBytes), uBand (middle x, y, depth, offset at the edge, px)
 * and uBandShape (the fade's power, the table's scale, EDGE_FRINGE_ALPHA),
 * and fringeAt(p): how far the blue moves at screen point p (px, outward;
 * red the opposite), exactly edgeFringe.
 */
export const FRINGE_BAND = /* glsl */ `
uniform sampler2D uEdge;
uniform vec4 uBand;
uniform vec3 uBandShape;
const float EDGE_STEPS = ${EDGE_STEPS.toFixed(1)};

float edgeAt(float i) {
  vec4 t = texture2D(uEdge, vec2((i + 0.5) / (EDGE_STEPS + 1.0), 0.5));
  return (t.r * 65280.0 + t.g * 255.0) / 65535.0 * uBandShape.y;
}

vec2 fringeAt(vec2 p) {
  vec2 v = p - uBand.xy;
  float r = length(v);
  if (r < 0.001) return vec2(0.0);
  float u = atan(abs(v.y), max(abs(v.x), 1e-6)) / 1.5707963 * EDGE_STEPS;
  float i = min(floor(u), EDGE_STEPS - 1.0);
  float edge = mix(edgeAt(i), edgeAt(i + 1.0), u - i);
  float t = 1.0 - (edge - r) / uBand.z;
  if (t <= 0.0) return vec2(0.0);
  return v / r * uBand.w * pow(min(t, 1.0), uBandShape.x);
}`

/** The band's edge table as texture bytes (RGBA, one row): each distance in two bytes (FRINGE_BAND's edgeAt). */
export function edgeBytes(band) {
  const bytes = new Uint8Array((EDGE_STEPS + 1) * 4)
  band.table.forEach((r, i) => {
    const v = Math.round((r / band.most) * 65535)
    bytes[i * 4] = v >> 8
    bytes[i * 4 + 1] = v & 255
    bytes[i * 4 + 3] = 255
  })
  return bytes
}

/**
 * The strongest fringe anywhere on an outline (screen points: a box's bent
 * sides, sampled closely). The band hugs the glass's edge, so the part of a
 * box nearest the edge, the part that reaches into the band, is on its
 * outline: the whole box is tested, not just its corners.
 */
export function outlineFringe(band, points) {
  let most = NONE
  for (const [x, y] of points) {
    const here = edgeFringe(band, x, y)
    if (here.amount > most.amount) most = here
  }
  return most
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

/** The barrel for a shader: aspect, K and FIT (see pictures.ts). */
export function glassUniforms(g) {
  return { aspect: [g.ax, g.ay], k: g.k, fit: g.fit }
}
