// The screen behind the page, drawn on the glass's GL canvas: the open
// screen, each section's colour field, and their textures, pixel by pixel
// through the same barrel as everything else, so the fields' edges and every
// mark of their textures bow with the glass.
//
// Each section's texture is ntch.design's dot grid (an even grid of small
// marks a few percent off the field's colour), but in the section's own
// mark: a dot, a plus, a triangle, paired dots, a ring, a dash, a square. The
// marks are anchored to the board, so they travel and zoom with it; zoomed
// out, every other row and column fades away (and again, and again), so the
// grid never shrinks into a shimmer. Their colour comes from the field's: a
// little lighter on a dark field, a little darker on a light one.
//
// The open screen takes the colour of the section in the middle, and that
// section's grid with it, so the texture runs on past the field. Zoomed out
// (night) it has a texture of its own: a fine, still phosphor grain over
// soft, uneven patches of brightness, as on an old tube.

import { aspectOf, rgbOf, type Band, type GLContext } from './gl'
import { EDGE_FRINGE_MIN_PX, FRINGE_BAND } from './glass'

// A field's edge fades over this many of the canvas's own pixels (measured
// through the barrel), so its bowed outline is smooth instead of stepped.
export const FIELD_EDGE_AA = 1
// The colour fringe in the screen itself (glass.js: the same band as
// everything else): in the band, red is taken from a little further out
// and blue from a little further in, each over this many samples, so field
// edges and every mark of the grids split into colour at the glass's edge.
// Only band pixels pay for it (the screen is shaded again per sample).
export const SURFACE_FRINGE_TAPS = 2
export const LITE_SURFACE_FRINGE_TAPS = 1

const FRAGMENT = `
precision highp float;
varying vec2 vScreen;
uniform vec2 uView;
uniform vec2 uAspect;
uniform vec2 uK;        // the barrel: K, FIT
uniform float uAmount;  // how strongly it bends
uniform float uDpr;
uniform int uCount;
uniform vec4 uRects[8]; // each field's flat box on screen (px)
uniform vec3 uFills[8];
uniform float uMarks[8];
uniform vec3 uOrigin;   // the board: where its origin is on screen, and its scale
uniform vec3 uScreenA;  // the open screen, easing from A to B
uniform vec3 uScreenB;
uniform float uMarkA;   // its texture (−1: night)
uniform float uMarkB;
uniform float uMix;
uniform float uTaps;    // the fringe's samples per colour (0: no fringe)
${FRINGE_BAND}
const float FRINGE_MIN_PX = ${EDGE_FRINGE_MIN_PX.toFixed(4)};

const float PITCH = 20.0;   // board px between marks
const float FIELD_EDGE_AA = ${FIELD_EDGE_AA.toFixed(4)};
const float MIN_CELL = 12.0; // screen px: closer than this, the grid thins out

float box(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

// A mark's signed distance in its cell (units: one cell), at least w thick.
float mark(float id, vec2 q, float w) {
  if (id < 0.5) return length(q) - max(0.06, w * 1.2);
  if (id < 1.5) { float t = max(0.026, w); return min(box(q, vec2(0.15, t)), box(q, vec2(t, 0.15))); }
  if (id < 2.5) {
    // A triangle's outline, pointing up.
    float t = max(0.024, w);
    float r = 0.12;
    const float k = 1.7320508;
    vec2 p = vec2(abs(q.x) - r, -q.y + 0.02 + r / k);
    if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
    p.x -= clamp(p.x, -2.0 * r, 0.0);
    return abs(-length(p) * sign(p.y)) - t;
  }
  if (id < 3.5) return min(length(q + vec2(0.085)) - max(0.055, w * 1.2), length(q - vec2(0.085)) - max(0.036, w));
  if (id < 4.5) return abs(length(q) - 0.11) - max(0.024, w);
  if (id < 5.5) return box(q, vec2(0.15, max(0.026, w)));
  if (id < 6.5) return abs(box(q, vec2(0.1))) - max(0.024, w);
  return box(q, vec2(max(0.05, w)));
}

// One grid of marks, cell board px apart; px: board px per screen px.
float grid(float id, vec2 p, float cell, float px) {
  vec2 q = fract(p / cell + 0.5) - 0.5;
  float aa = px / cell;
  return clamp(0.5 - mark(id, q, 0.5 * aa) / aa, 0.0, 1.0);
}

// The grid, thinned out by octaves as it gets small on screen.
float marks(float id, vec2 p, float px) {
  float level = max(0.0, log2(MIN_CELL * px / PITCH));
  float base = floor(level);
  float k = level - base;
  float cell = PITCH * exp2(base);
  float a = grid(id, p, cell, px);
  if (k > 0.002) a = mix(a, grid(id, p, cell * 2.0, px), k);
  return a;
}

// The marks' colour, from the field's.
vec3 ink(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return l > 0.42 ? c * 0.84 : mix(c, vec3(1.0), 0.15);
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

// The night screen: uneven phosphor and a fine, still grain.
vec3 night(vec3 base, vec2 c) {
  float patches = noise(c / 520.0) * 0.6 + noise(c / 170.0 + 7.3) * 0.4;
  float grain = hash(floor(c * uDpr)) - 0.5;
  return base * (0.62 + 0.8 * patches) + vec3(0.010, 0.013, 0.020) * (patches - 0.35) + grain * 0.034;
}

vec3 screenOf(vec3 colour, float id, vec2 c, vec2 board, float px) {
  if (id < -0.5) return night(colour, c);
  return mix(colour, ink(colour), marks(id, board, px));
}

// What the glass shows at screen point s.
vec3 shade(vec2 s) {
  vec2 half_ = uView * 0.5;
  vec2 n = (s - half_) / half_ * uAspect;
  float f = 1.0 + uAmount * ((1.0 + uK.x * dot(n, n)) * uK.y - 1.0);
  vec2 c = half_ + (s - half_) * f;
  vec2 board = (c - uOrigin.xy) / uOrigin.z;
  float px = f / uOrigin.z;
  // Each field covers the pixel by how far inside its box the pixel's middle
  // is, over an edge FIELD_EDGE_AA canvas pixels wide (one canvas pixel is
  // f / uDpr screen px through the barrel). Inside one, that's all; at an
  // edge, the field over the screen behind it. (Fields never overlap.)
  float aa = FIELD_EDGE_AA * f / uDpr;
  vec3 field = vec3(0.0);
  float cover = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uCount) break;
    vec4 r = uRects[i];
    vec2 hr = r.zw * 0.5;
    float k = clamp(0.5 - box(c - r.xy - hr, hr) / aa, 0.0, 1.0);
    if (k <= 0.0) continue;
    vec3 colour = mix(uFills[i], ink(uFills[i]), marks(uMarks[i], board, px));
    if (k >= 1.0) return colour;
    field += colour * k;
    cover += k;
  }
  vec3 a = uMix < 0.999 ? screenOf(uScreenA, uMarkA, c, board, px) : vec3(0.0);
  vec3 b = uMix > 0.001 ? screenOf(uScreenB, uMarkB, c, board, px) : vec3(0.0);
  return field + mix(a, b, uMix) * (1.0 - min(cover, 1.0));
}

void main() {
  vec3 here = shade(vScreen);
  vec2 o = uTaps > 0.0 ? fringeAt(vScreen) : vec2(0.0);
  if (length(o) < FRINGE_MIN_PX) {
    gl_FragColor = vec4(here, 1.0);
    return;
  }
  // Red from further out, blue from further in: samples at t = k / taps
  // (0 < t < 2) of the offset, weighted by a triangle around t = 1.
  float red = 0.0;
  float blue = 0.0;
  float weight = 0.0;
  for (int k = 1; k < 8; k++) {
    float t = float(k) / uTaps;
    if (t >= 2.0) break;
    float w = 1.0 - abs(t - 1.0);
    red += shade(vScreen + o * t).r * w;
    blue += shade(vScreen - o * t).b * w;
    weight += w;
  }
  red /= weight;
  blue /= weight;
  gl_FragColor = vec4(mix(here.r, red, uBandShape.z), here.g, mix(here.b, blue, uBandShape.z), 1.0);
}`

const UNIFORMS = ['uQuad', 'uView', 'uAspect', 'uK', 'uAmount', 'uDpr', 'uCount', 'uRects', 'uFills', 'uMarks', 'uOrigin', 'uScreenA', 'uScreenB', 'uMarkA', 'uMarkB', 'uMix', 'uTaps', 'uEdge', 'uBand', 'uBandShape']

// Each tone's mark (index.css [data-screen]): home's dot (ntch's own), works'
// plus, craft's triangle, about's paired dots, certificates' ring,
// experience's dash, contact's square, contributions' filled cell (a day on
// the calendar). Night has its own texture (−1).
export const MARKS: Record<string, number> = { grey: 0, blue: 1, green: 2, graphite: 3, butter: 4, rose: 5, paper: 6, git: 7, night: -1 }
export const MAX_FIELDS = 8
const EASE = 0.6 // seconds: the open screen changing colour (was the CSS transition)

// The screen colour of a tone, from index.css (--screen-*), darkened towards
// black by `share` (a view's backdrop: color-mix(surface k%, #000)).
const screenColours = new Map<string, number[]>()
function screenColour(tone: string): number[] {
  let rgb = screenColours.get(tone)
  if (!rgb) {
    rgb = rgbOf(getComputedStyle(document.documentElement).getPropertyValue(`--screen-${tone}`))
    screenColours.set(tone, rgb)
  }
  return rgb
}

const smooth = (t: number): number => t * t * (3 - 2 * t)

/**
 * The surface on the shared GL context `shared` (gl.ts), for the barrel
 * `glass` ({ k, fit }). Driven by the lens (warp.ts): `draw` each frame the
 * board moves or while the screen is changing colour (`dirty`).
 */
/** A section's colour field: its flat box on screen, colour and mark. */
export interface Field { left: number; top: number; width: number; height: number; rgb: number[]; mark: number }
/** The glass on screen. */
type Glass = { left: number; top: number; width: number; height: number }
type Screen = { key: string; rgb: number[]; mark: number }

export interface Surface {
  readonly dirty: boolean
  /** The open screen's tone, darkened by `share` (a view's backdrop). */
  setScreen(tone: string, share?: number): void
  draw(g: Glass, options: { fields: Field[]; origin: { x: number; y: number; scale?: number }; amount?: number; dpr?: number; band?: Band | null; taps?: number }): void
}

export function createSurface(shared: GLContext, glass: { k: number; fit: number }): Surface | null {
  const program = shared.program(FRAGMENT, UNIFORMS)
  if (!program) return null
  const { gl } = shared
  const { u } = program
  const rects = new Float32Array(MAX_FIELDS * 4)
  const fills = new Float32Array(MAX_FIELDS * 3)
  const marks = new Float32Array(MAX_FIELDS)
  // The open screen: easing from `from` to `to` (each { rgb, mark }).
  let from: Screen | null = null
  let to: Screen | null = null
  let since = 0
  let dirty = true

  const rgb3 = (at: WebGLUniformLocation | null, c: number[]) => gl.uniform3f(at, c[0], c[1], c[2])

  function setScreen(tone: string, share = 1) {
    const base = screenColour(tone)
    const rgb = share === 1 ? base : base.map(v => v * share)
    const next = { key: `${tone}:${share}`, rgb, mark: MARKS[tone] ?? -1 }
    if (to?.key === next.key) return
    if (!to) {
      from = to = next
      since = 0
    } else {
      // From wherever the last change had got to.
      from = { ...current(), key: '' }
      to = next
      since = performance.now()
    }
    dirty = true
  }

  // The screen now: the two ends and how far between them.
  function current(): { rgb: number[]; mark: number; k: number; done: boolean; fromRgb?: number[]; fromMark?: number } {
    // (Only once a screen has been set: setScreen, and draw's guard.)
    const end = to!
    const start = from ?? end
    const t = since ? Math.min(1, (performance.now() - since) / 1000 / EASE) : 1
    const k = smooth(t)
    if (t >= 1) return { rgb: end.rgb, mark: end.mark, k: 1, done: true }
    // (A mid-way colour, keeping the newer mark.)
    return { rgb: start.rgb.map((v, i) => v + (end.rgb[i] - v) * k), mark: end.mark, k, done: false, fromRgb: start.rgb, fromMark: start.mark }
  }

  return {
    get dirty() { return dirty },
    setScreen,
    /**
     * Draws the screen: `fields` ({ left, top, width, height, rgb, mark },
     * flat screen px), the board at `origin` ({ x, y, scale }), on the glass
     * `g`; the colour fringe in `band` (glass.js edgeBand, or null) with
     * `taps` samples per colour.
     */
    draw(g, { fields, origin, amount = 1, dpr = 1, band = null, taps = SURFACE_FRINGE_TAPS }) {
      dirty = false
      if (!to) return
      program.use()
      gl.uniform4f(u.uQuad, 0, 0, g.width, g.height)
      gl.uniform2f(u.uView, g.width, g.height)
      const [aspectX, aspectY] = aspectOf(g.width, g.height)
      gl.uniform2f(u.uAspect, aspectX, aspectY)
      gl.uniform2f(u.uK, glass.k, glass.fit)
      gl.uniform1f(u.uAmount, amount)
      gl.uniform1f(u.uDpr, dpr)
      gl.uniform1f(u.uTaps, band ? taps : 0)
      if (band) shared.band(u, band, g.left, g.top)
      const count = Math.min(MAX_FIELDS, fields.length)
      for (let i = 0; i < count; i++) {
        const field = fields[i]
        rects.set([field.left, field.top, field.width, field.height], i * 4)
        fills.set(field.rgb, i * 3)
        marks[i] = field.mark
      }
      gl.uniform1i(u.uCount, count)
      gl.uniform4fv(u.uRects, rects)
      gl.uniform3fv(u.uFills, fills)
      gl.uniform1fv(u.uMarks, marks)
      gl.uniform3f(u.uOrigin, origin.x, origin.y, origin.scale || 1)
      const now = current()
      if (now.done) {
        rgb3(u.uScreenA, now.rgb)
        rgb3(u.uScreenB, now.rgb)
        gl.uniform1f(u.uMarkA, now.mark)
        gl.uniform1f(u.uMarkB, now.mark)
        gl.uniform1f(u.uMix, 1)
      } else {
        // The colour eases; the old texture fades out under the new one.
        rgb3(u.uScreenA, now.rgb)
        rgb3(u.uScreenB, now.rgb)
        gl.uniform1f(u.uMarkA, now.fromMark ?? now.mark)
        gl.uniform1f(u.uMarkB, now.mark)
        gl.uniform1f(u.uMix, now.k)
        dirty = true
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
  }
}
