// The board's pictures, drawn on the CRT's curved glass. Every element
// marked data-bent (a project preview, a certificate, the portrait) is drawn
// on one full-screen WebGL canvas under the page, pixel by pixel through the
// same barrel as the rest of the screen, so a picture near the rim bows
// exactly as the glass does instead of tilting as a flat card. The elements
// themselves stay where they are (for layout, pointer and alt text), unseen
// while the layer is on. Driven by the lens (warp.js): drawn on the frames
// the board moves, and when a picture changes (it loads, its pixel reveal
// steps, it is hovered).

import { canvasScale, isLite } from './quality'
import { aspectOf, createGL, rgbOf } from './gl'
import { EDGE_STEPS, EDGE_FRINGE_MIN_PX, PICTURE_FRINGE_SCALE, outlineFringe } from './glass'

export { aspectOf }

// For each pixel on the screen, where the glass shows it from (the lens's
// barrel, ntch's: c = s · (1 + K·r²) · FIT, r measured in the screen's own
// proportions, warp.js); that point's place in the picture's
// flat box; the picture's own crop, rounded corners and tone.
const FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vScreen;
uniform vec2 uView;
uniform vec4 uBox;     // the picture's flat box on screen (px)
uniform vec4 uCrop;    // the part of the image shown: offset, size (0..1)
uniform vec2 uK;       // the barrel: K, FIT
uniform vec2 uAspect;  // the screen's proportions, scaled to a diagonal of √2
uniform float uAmount; // how strongly it bends (the views: a little less)
uniform float uRadius; // corner radius (px)
uniform vec3 uTone;    // saturation, brightness, opacity
uniform vec4 uFill;    // a flat colour instead of the image (a picture still loading)
uniform vec3 uSweep;   // the hover's scanline: its top (0..1 of the box), height, strength
uniform vec3 uSweepColor;
uniform sampler2D uImage;

// The page point a screen point shows: the barrel.
vec2 warped(vec2 s) {
  vec2 half_ = uView * 0.5;
  vec2 n = (s - half_) / half_ * uAspect;
  float r2 = dot(n, n);
  float f = 1.0 + uAmount * ((1.0 + uK.x * r2) * uK.y - 1.0);
  return half_ + (s - half_) * f;
}

// The picture at page point c (premultiplied).
vec4 look(vec2 c) {
  vec2 local = c - uBox.xy;
  if (local.x < -1.0 || local.y < -1.0 || local.x > uBox.z + 1.0 || local.y > uBox.w + 1.0) return vec4(0.0);
  // The rounded box's signed distance (negative inside), for a soft 1px edge.
  vec2 q = abs(local - uBox.zw * 0.5) - (uBox.zw * 0.5 - uRadius);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
  float edge = clamp(0.5 - d, 0.0, 1.0);
  vec4 color = uFill.a > 0.0 ? uFill : texture2D(uImage, uCrop.xy + clamp(local / uBox.zw, 0.0, 1.0) * uCrop.zw);
  float grey = dot(color.rgb, vec3(0.299, 0.587, 0.114));
  vec3 rgb = mix(vec3(grey), color.rgb, uTone.x) * uTone.y;
  // A bright scanline sweeping down the picture (pointed at), in the
  // picture itself, so it bends with it: the section's accent, white at its
  // leading edge, screened over the image.
  if (uSweep.z > 0.0) {
    float t = (local.y / uBox.w - uSweep.x) / uSweep.y;
    if (t > 0.0 && t < 1.0) {
      float glow = t < 0.8 ? t / 0.8 * 0.35 : (t < 0.96 ? mix(0.35, 0.55, (t - 0.8) / 0.16) : mix(0.55, 0.0, (t - 0.96) / 0.04));
      vec3 g = mix(uSweepColor, vec3(1.0), smoothstep(0.8, 0.96, t)) * glow * uSweep.z;
      rgb = 1.0 - (1.0 - rgb) * (1.0 - g);
    }
  }
  float alpha = color.a * edge * uTone.z;
  return vec4(rgb * alpha, alpha);
}

void main() {
  vec4 color = look(warped(vScreen));
  if (color.a <= 0.0) discard;
  gl_FragColor = color;
}`

// The colour fringe (glass.js: edgeFringe, the same band as the DOM's),
// over the pictures once they are drawn (plain, into a layer the screen's
// size): in the thin band along the glass's edge, red is taken from a little
// further out (so it sits inward) and blue from a little further in (so it
// sits outward), each smeared over a few samples weighted by a triangle;
// green stays put. One colour per pass (pictures.draw), each blended with
// its own coverage, so a colour spilling past a picture's edge lands over
// the field instead of darkening it. FRINGE_BAND is shared with BentImage.
export const FRINGE_BAND = /* glsl */ `
uniform sampler2D uEdge; // the visible edge: distance from the middle per angle (glass.js: edgeTable)
uniform vec4 uBand;      // the band: middle x, y, depth, offset at the edge (px)
uniform vec2 uBandShape; // the fade's power, the edge table's scale (px)
const float EDGE_STEPS = ${EDGE_STEPS.toFixed(1)};

float edgeAt(float i) {
  vec4 t = texture2D(uEdge, vec2((i + 0.5) / (EDGE_STEPS + 1.0), 0.5));
  return (t.r * 65280.0 + t.g * 255.0) / 65535.0 * uBandShape.y;
}

// How far the blue moves at screen point p (px, outward; red the opposite).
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

// Samples each side of a colour's centre, at most (FRINGE_TAPS on the full
// tier, LITE_FRINGE_TAPS on lite; fewer where the offset is short).
export const FRINGE_TAPS = 3
export const LITE_FRINGE_TAPS = 2

const FRINGE = /* glsl */ `
precision highp float;
varying vec2 vScreen;
uniform vec2 uView;
uniform float uChannel; // 0, 1, 2: red, green or blue
uniform float uTaps;
uniform sampler2D uLayer;
${FRINGE_BAND}
const float FRINGE_TAPS = ${FRINGE_TAPS.toFixed(1)};
const float FRINGE_MIN_PX = ${EDGE_FRINGE_MIN_PX.toFixed(4)};

vec4 at(vec2 s) {
  return texture2D(uLayer, vec2(s.x / uView.x, 1.0 - s.y / uView.y));
}

void main() {
  vec2 o = fringeAt(vScreen);
  float reach = length(o);
  vec4 color;
  if (reach < FRINGE_MIN_PX || abs(uChannel - 1.0) < 0.5) color = at(vScreen);
  else {
    float taps = clamp(ceil(reach), 1.0, uTaps);
    float centre = 1.0 - uChannel; // red +1 (from further out), blue -1
    vec2 sum = vec2(0.0); // the colour, its coverage
    float weight = 0.0;
    for (int k = 0; k <= int(4.0 * FRINGE_TAPS); k++) {
      float t = (float(k) - 2.0 * FRINGE_TAPS) / taps;
      float w = abs(t) > 2.0 ? 0.0 : max(0.0, 1.0 - abs(t - centre));
      if (w <= 0.0) continue;
      vec4 c = at(vScreen + o * t);
      sum += vec2(uChannel < 0.5 ? c.r : c.b, c.a) * w;
      weight += w;
    }
    sum /= max(weight, 1e-4);
    color = vec4(vec3(sum.x), sum.y);
  }
  if (color.a <= 0.0) discard;
  gl_FragColor = color;
}`

// The look of each kind of picture, at rest and pointed at, matching the
// CSS filters they had: [saturation, brightness, zoom]; and the box it shows
// while its image loads.
const TONES = {
  work: { rest: [0.85, 0.92, 1], hover: [1, 1, 1.035], host: '.work', fill: [0, 0, 0, 1], sweep: true },
  cert: { rest: [0.6, 0.85, 1], hover: [1, 1, 1], host: '.certs__card' },
  plain: { rest: [1, 1, 1], hover: [1, 1, 1], host: null },
}
const TONE_EASE = 0.25 // seconds
// The hover's scanline (was .work__sweep): 0.9 s from above the picture to
// below it, its band 18% of the picture's height.
const SWEEP_MS = 900
const SWEEP_FROM = -0.38
const SWEEP_TO = 1.1
const SWEEP_HEIGHT = 0.18
const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2)

const FADE_IN = 0.4 // seconds: a plain picture fading in as its card is revealed
// A picture still loading: the faint dark box it had.
const PLACEHOLDER = [0, 0, 0, 0.1]
const TEXTURE_SCALE = 2 // a texture is at most this many times its box on screen

// The fringe's passes: [channel, colorMask]. Green also writes the coverage.
const CHANNELS = [[0, [true, false, false, false]], [1, [false, true, false, true]], [2, [false, false, true, false]]]
// Points along each side of a picture's bent box tested against the band.
const FRINGE_SIDE_SAMPLES = 6

const UNIFORMS = ['uQuad', 'uView', 'uBox', 'uCrop', 'uK', 'uAspect', 'uAmount', 'uSweep', 'uSweepColor', 'uRadius', 'uTone', 'uFill', 'uImage']
const FRINGE_UNIFORMS = ['uQuad', 'uView', 'uChannel', 'uTaps', 'uLayer', 'uEdge', 'uBand', 'uBandShape']

/**
 * The layer for the pictures in `root`, on the lens's shared GL context
 * (`shared`, gl.js), drawn after the surface. `bend` and the barrel's
 * `glass` ({ k, fit }) come from the lens, as does `offsetIn` (an element's
 * place in its frame, by layout).
 */
export function createPictures({ root, shared, bend, glass, offsetIn }) {
  const program = shared?.program(FRAGMENT, UNIFORMS)
  if (!program) return null
  const { gl } = shared
  const { u } = program
  const fringeProgram = shared.program(FRINGE, FRINGE_UNIFORMS)

  let pictures = []
  let on = false
  let dirty = true
  let lastTick = 0
  const textures = new Map() // source key -> { texture, width, height }
  const loading = new Set()

  // A texture for an image: decoded once, scaled down to about twice its
  // largest box on screen (a board of certificates would otherwise hold
  // every one at full size).
  function imageTexture(img, boxWidth) {
    const key = img.currentSrc || img.src
    if (!key || !img.complete || !img.naturalWidth) return null
    const known = textures.get(key)
    if (known) return known
    if (loading.has(key)) return null
    loading.add(key)
    const width = Math.min(img.naturalWidth, Math.max(64, Math.round(boxWidth * TEXTURE_SCALE * canvasScale())))
    const done = source => {
      const texture = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
      textures.set(key, { texture, width: img.naturalWidth, height: img.naturalHeight })
      loading.delete(key)
      source.close?.()
      dirty = true
    }
    const fallback = () => done(img)
    if (window.createImageBitmap) {
      createImageBitmap(img, { resizeWidth: width, resizeQuality: 'high' }).then(done, fallback)
    } else fallback()
    return null
  }

  // The pixel reveal's own little canvas (PixelMedia), re-sent while it steps.
  let pixelTexture = null
  function canvasTexture(source) {
    pixelTexture ??= gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, pixelTexture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    return { texture: pixelTexture, width: source.width, height: source.height }
  }

  // A canvas drawn by the page (the home's DINOWEB word), sent again only
  // when it has been redrawn (it bumps its lensVersion).
  const canvases = new WeakMap() // canvas -> { texture, width, height, version }
  function pageCanvasTexture(el) {
    if (!el.width || !el.height || !el.lensVersion) return null
    let known = canvases.get(el)
    if (known?.version === el.lensVersion) return known
    known ??= { texture: gl.createTexture() }
    gl.bindTexture(gl.TEXTURE_2D, known.texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el)
    Object.assign(known, { width: el.width, height: el.height, version: el.lensVersion })
    canvases.set(el, known)
    pageTextures.add(known.texture)
    return known
  }
  const pageTextures = new Set()

  // The visible edge's table as a one-row texture, made again when the
  // band's edge changes.
  let edgeTexture = null
  let edgeFor = null
  function edgeTable(band) {
    if (edgeFor === band.table) return edgeTexture
    edgeFor = band.table
    edgeTexture ??= gl.createTexture()
    const bytes = edgeBytes(band)
    gl.bindTexture(gl.TEXTURE_2D, edgeTexture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, EDGE_STEPS + 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    return edgeTexture
  }

  function measure() {
    // (What each picture had reached, so a re-measure never replays its
    // fade-in or resets its tone.)
    const before = new Map(pictures.map(picture => [picture.el, picture]))
    pictures = []
    if (!on) return
    for (const el of root.querySelectorAll('[data-bent]')) {
      const frame = el.parentElement?.closest('[data-lens-frame]')
      const place = frame && offsetIn(el, frame)
      if (!place || !el.offsetWidth) continue
      const style = getComputedStyle(el)
      const tone = TONES[el.dataset.bent] ?? TONES.plain
      // (data-bent-translate: a picture placed with a still CSS translate,
      // which layout doesn't count: the home's DINOWEB word.)
      const [tx = 0, ty = 0] = el.hasAttribute('data-bent-translate') && style.translate !== 'none' ? style.translate.split(' ').map(v => parseFloat(v) || 0) : []
      pictures.push({
        el,
        frame,
        x: place.x + tx,
        y: place.y + ty,
        w: el.offsetWidth,
        h: el.offsetHeight,
        radius: parseFloat(style.borderTopLeftRadius) || 0,
        tone,
        host: tone.host ? el.closest(tone.host) : null,
        gate: el.closest('[data-r]'),
        // (Opted out of the colour fringe: data-lens-sharp on it or around it.)
        sharp: Boolean(el.closest('[data-lens-sharp]')),
        now: before.get(el)?.now ?? [...tone.rest],
        sweepColor: tone.sweep ? rgbOf(style.getPropertyValue('--accent').trim()) : null,
        sweepAt: before.get(el)?.sweepAt ?? 0,
        pointed: before.get(el)?.pointed ?? false,
        since: before.get(el)?.since ?? 0, // when it was first drawn (plain pictures fade in)
      })
    }
    dirty = true
  }

  const FILL = { fill: true, width: 1, height: 1 }

  // What to show for a picture now: the pixel reveal's canvas, the image, or nothing yet.
  function source(picture) {
    const { el } = picture
    if (el.classList.contains('pm')) {
      const state = el.dataset.state
      if (state === 'pixel') {
        dirty = true // stepping: send it again next frame
        const small = el.querySelector('canvas')
        return small?.width ? canvasTexture(small) : null
      }
      if (state !== 'sharp') return FILL
      return imageTexture(el.querySelector('img'), picture.w) ?? FILL
    }
    if (el.tagName === 'CANVAS') return pageCanvasTexture(el)
    return el.tagName === 'IMG' ? imageTexture(el, picture.w) : null
  }

  // Drawn onto the shared canvas the lens has just sized and cleared.
  // `covered`: a full-screen view has arrived over the board (nothing here
  // can be seen).
  function draw(g, origins, { covered = false, band = null } = {}) {
    if (!on) return
    const now = performance.now()
    const dt = Math.min(0.1, (now - (lastTick || now)) / 1000)
    lastTick = now
    dirty = false
    if (covered) {
      shared.canvas.dataset.drawn = 0
      return
    }
    // The colour fringe (glass.js: the lens's band, every tier). Pictures
    // reaching the band are drawn plain into the layer, then fringed onto the
    // screen in one pass per colour; the rest (and any marked
    // data-lens-sharp) are drawn straight on.
    const fringeBand = fringeProgram && band ? { ...band, max: band.max * PICTURE_FRINGE_SCALE } : null
    // (How far a colour can spill past a picture: twice the offset, plus a pixel.)
    const grow = fringeBand ? fringeBand.max * 2 + 1 : 0
    const jobs = []
    let reachX0 = Infinity
    let reachY0 = Infinity
    let reachX1 = -Infinity
    let reachY1 = -Infinity
    for (const picture of pictures) {
      if (picture.gate && !picture.gate.hasAttribute('data-shown')) continue
      // (Lifted off the board: a certificate flying to or from its view.)
      if (picture.el.hasAttribute('data-lifted')) continue
      const origin = origins.get(picture.frame)
      if (!origin) continue
      const left = origin.x + picture.x * origin.scale
      const top = origin.y + picture.y * origin.scale
      const w = picture.w * origin.scale
      const h = picture.h * origin.scale
      // Where it lands: its corners and edge middles, bent; skip what is off the glass.
      const points = [[left, top], [left + w, top], [left, top + h], [left + w, top + h], [left + w / 2, top], [left + w / 2, top + h], [left, top + h / 2], [left + w, top + h / 2]].map(([x, y]) => bend(g, x, y))
      const pad = 2
      const minX = Math.min(...points.map(([x]) => x)) - pad
      const maxX = Math.max(...points.map(([x]) => x)) + pad
      const minY = Math.min(...points.map(([, y]) => y)) - pad
      const maxY = Math.max(...points.map(([, y]) => y)) + pad
      if (maxX + grow < 0 || maxY + grow < 0 || minX - grow > g.width || minY - grow > g.height) continue
      const texture = source(picture)
      if (!texture) continue
      // Its tone eases towards rest or pointed-at, as the CSS transition did.
      const pointedNow = Boolean(picture.host?.matches(':hover, :focus-within'))
      const target = pointedNow ? picture.tone.hover : picture.tone.rest
      // (The scanline starts each time it is newly pointed at.)
      if (pointedNow && !picture.pointed && picture.sweepColor) picture.sweepAt = now
      picture.pointed = pointedNow
      const k = 1 - Math.exp(-dt / TONE_EASE)
      picture.now = picture.now.map((value, i) => {
        const next = value + (target[i] - value) * k
        if (Math.abs(target[i] - next) > 0.002) dirty = true
        return Math.abs(target[i] - next) > 0.002 ? next : target[i]
      })
      let opacity = 1
      if (!texture.fill && !picture.el.classList.contains('pm')) {
        picture.since ||= now
        opacity = Math.min(1, (now - picture.since) / 1000 / FADE_IN)
        if (opacity < 1) dirty = true
      }
      const swept = picture.sweepAt ? (now - picture.sweepAt) / SWEEP_MS : 1
      if (swept < 1) dirty = true
      // Whether any of it reaches the band: its whole bent outline is
      // tested (FRINGE_SIDE_SAMPLES along each side), not only its corners.
      let fringe = false
      if (fringeBand && !picture.sharp) {
        const outline = []
        for (let i = 0; i < FRINGE_SIDE_SAMPLES; i++) {
          const t = i / FRINGE_SIDE_SAMPLES
          outline.push(bend(g, left + w * t, top), bend(g, left + w, top + h * t), bend(g, left + w * (1 - t), top + h), bend(g, left, top + h * (1 - t)))
        }
        const most = outlineFringe(fringeBand, outline)
        fringe = Math.hypot(most.dx, most.dy) >= EDGE_FRINGE_MIN_PX
      }
      if (fringe) {
        reachX0 = Math.min(reachX0, minX - grow)
        reachY0 = Math.min(reachY0, minY - grow)
        reachX1 = Math.max(reachX1, maxX + grow)
        reachY1 = Math.max(reachY1, maxY + grow)
      }
      jobs.push({ picture, texture, left, top, w, h, quad: [minX, minY, maxX - minX, maxY - minY], radius: picture.radius * origin.scale, opacity, swept, fringe })
    }
    const fringed = jobs.filter(job => job.fringe)
    const into = fringed.length ? layerFor(shared.canvas.width, shared.canvas.height) : null
    // (Without a layer to draw into, everything is drawn straight on.)
    if (!into) for (const job of fringed) job.fringe = false

    program.use()
    gl.uniform2f(u.uK, glass.k, glass.fit)
    gl.uniform1f(u.uAmount, 1)
    gl.uniform2f(u.uView, g.width, g.height)
    gl.uniform2f(u.uAspect, ...aspectOf(g.width, g.height))
    for (const job of jobs) if (!job.fringe) paint(job)
    if (into) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, into.fb)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      for (const job of fringed) paint(job)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      fringeProgram.use()
      const f = fringeProgram.u
      gl.uniform2f(f.uView, g.width, g.height)
      gl.uniform1f(f.uTaps, isLite() ? LITE_FRINGE_TAPS : FRINGE_TAPS)
      // (The band in the canvas's own px: the glass starts at g.left, g.top.)
      gl.uniform4f(f.uBand, fringeBand.cx - g.left, fringeBand.cy - g.top, fringeBand.depth, fringeBand.max)
      gl.uniform2f(f.uBandShape, fringeBand.power, fringeBand.most)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, edgeTable(fringeBand))
      gl.uniform1i(f.uEdge, 1)
      gl.activeTexture(gl.TEXTURE0)
      gl.uniform1i(f.uLayer, 0)
      const x0 = Math.max(0, reachX0)
      const y0 = Math.max(0, reachY0)
      gl.uniform4f(f.uQuad, x0, y0, Math.min(g.width, reachX1) - x0, Math.min(g.height, reachY1) - y0)
      gl.bindTexture(gl.TEXTURE_2D, into.texture)
      // One pass per colour, each writing only its own channel (and green
      // the coverage), so each colour blends with its own coverage.
      for (const [channel, mask] of CHANNELS) {
        gl.colorMask(...mask)
        gl.uniform1f(f.uChannel, channel)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
      gl.colorMask(true, true, true, true)
    }
    shared.canvas.dataset.drawn = jobs.length
    // (How many were drawn with the fringe, for checks from outside.)
    shared.canvas.dataset.fringed = into ? fringed.length : 0
  }

  // One picture, plain (the picture program in use).
  function paint({ picture, texture, left, top, w, h, quad, radius, opacity, swept }) {
    const [saturation, brightness, zoom] = picture.now
    // object-fit: cover, then the hover zoom from the middle.
    const boxRatio = w / h
    const imageRatio = texture.width / texture.height
    let cw = 1
    let ch = 1
    if (imageRatio > boxRatio) cw = boxRatio / imageRatio
    else ch = imageRatio / boxRatio
    cw /= zoom
    ch /= zoom
    if (texture.fill) gl.uniform4f(u.uFill, ...(picture.tone.fill ?? PLACEHOLDER))
    else {
      gl.uniform4f(u.uFill, 0, 0, 0, 0)
      gl.bindTexture(gl.TEXTURE_2D, texture.texture)
    }
    gl.uniform4f(u.uQuad, ...quad)
    gl.uniform4f(u.uBox, left, top, w, h)
    gl.uniform4f(u.uCrop, (1 - cw) / 2, (1 - ch) / 2, cw, ch)
    gl.uniform1f(u.uRadius, Math.min(radius, Math.min(w, h) / 2))
    gl.uniform3f(u.uTone, saturation, brightness, opacity)
    if (swept < 1) {
      gl.uniform3f(u.uSweep, SWEEP_FROM + (SWEEP_TO - SWEEP_FROM) * easeInOut(swept), SWEEP_HEIGHT, 1)
      gl.uniform3f(u.uSweepColor, ...picture.sweepColor)
    } else gl.uniform3f(u.uSweep, 0, 1, 0)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  // The layer the fringed pictures are drawn into first: the canvas's size,
  // made (or resized) when needed. Null when this GPU can't draw into one.
  let layer = null
  function layerFor(width, height) {
    if (layer?.width === width && layer.height === height) return layer.ok ? layer : null
    layer ??= { texture: gl.createTexture(), fb: gl.createFramebuffer() }
    layer.width = width
    layer.height = height
    gl.bindTexture(gl.TEXTURE_2D, layer.texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, layer.texture, 0)
    layer.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return layer.ok ? layer : null
  }

  const poke = () => { dirty = true }
  root.addEventListener('pointerover', poke, { passive: true })
  root.addEventListener('pointerout', poke, { passive: true })
  root.addEventListener('focusin', poke)
  root.addEventListener('focusout', poke)
  const states = new MutationObserver(poke)
  states.observe(root, { subtree: true, attributes: true, attributeFilter: ['data-state', 'data-shown', 'data-lifted'] })

  return {
    get dirty() { return dirty },
    get on() { return on },
    get frames() { return [...new Set(pictures.map(picture => picture.frame))] },
    setOn(next) {
      if (next === on) return
      on = next
      root.toggleAttribute('data-pictures', on)
      if (!on) pictures = []
      dirty = true
      measure()
    },
    measure,
    draw,
    destroy() {
      root.removeEventListener('pointerover', poke)
      root.removeEventListener('pointerout', poke)
      root.removeEventListener('focusin', poke)
      root.removeEventListener('focusout', poke)
      states.disconnect()
      root.removeAttribute('data-pictures')
      for (const { texture } of textures.values()) gl.deleteTexture(texture)
      if (pixelTexture) gl.deleteTexture(pixelTexture)
      for (const texture of pageTextures) gl.deleteTexture(texture)
      if (edgeTexture) gl.deleteTexture(edgeTexture)
      if (layer) {
        gl.deleteTexture(layer.texture)
        gl.deleteFramebuffer(layer.fb)
      }
      // (The program and context belong to the shared GL: gl.js.)
    },
  }
}

/**
 * One picture in flight, on its own full-screen `canvas`: a certificate
 * travelling between its card on the board and its full-screen view
 * (CertView). Drawn through the same barrel as everything else, so at every
 * step it bows exactly as the glass would show it where it is.
 *
 * draw(list): each item { img, box: { left, top, width, height } (flat, screen
 * px), crop: [x, y, w, h] (0..1), radius (px), amount (0..1), opacity }.
 */
export function createFlight(canvas, glass) {
  const shared = createGL(canvas)
  const program = shared?.program(FRAGMENT, UNIFORMS)
  if (!program) return null
  const { gl } = shared
  const { u } = program
  program.use()
  gl.uniform2f(u.uK, glass.k, glass.fit)
  gl.uniform4f(u.uFill, 0, 0, 0, 0)
  gl.uniform3f(u.uSweep, 0, 1, 0)
  const textures = new Map()
  const texture = img => {
    const key = img.currentSrc || img.src
    if (textures.has(key)) return textures.get(key)
    if (!img.complete || !img.naturalWidth) return null
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    textures.set(key, t)
    return t
  }
  return {
    draw(list) {
      const W = window.innerWidth
      const H = window.innerHeight
      shared.frame(W, H, canvasScale())
      program.use()
      gl.uniform2f(u.uView, W, H)
      gl.uniform2f(u.uAspect, ...aspectOf(W, H))
      // (The whole screen as the quad: one picture, so the fragments outside
      // it are cheap discards.)
      gl.uniform4f(u.uQuad, 0, 0, W, H)
      for (const item of list) {
        const t = texture(item.img)
        if (!t || item.opacity <= 0) continue
        gl.bindTexture(gl.TEXTURE_2D, t)
        const { left, top, width: w, height: h } = item.box
        gl.uniform4f(u.uBox, left, top, w, h)
        gl.uniform4f(u.uCrop, ...item.crop)
        gl.uniform1f(u.uAmount, item.amount)
        gl.uniform1f(u.uRadius, Math.min(item.radius, Math.min(w, h) / 2))
        gl.uniform3f(u.uTone, item.tone?.[0] ?? 1, item.tone?.[1] ?? 1, item.opacity)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
    },
    clear() {
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
    },
    destroy() {
      for (const t of textures.values()) gl.deleteTexture(t)
      shared.destroy()
    },
  }
}

/** The crop that shows an image of `ratio` (w / h) covering a box of `boxRatio`. */
export function coverCrop(ratio, boxRatio) {
  let w = 1
  let h = 1
  if (ratio > boxRatio) w = boxRatio / ratio
  else h = ratio / boxRatio
  return [(1 - w) / 2, (1 - h) / 2, w, h]
}
