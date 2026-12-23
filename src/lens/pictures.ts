// The board's pictures, drawn on the CRT's curved glass. Every element
// marked data-bent (a project preview, a certificate, the portrait) is drawn
// on one full-screen WebGL canvas under the page, pixel by pixel through the
// same barrel as the rest of the screen, so a picture near the rim bows
// exactly as the glass does instead of tilting as a flat card. The elements
// themselves stay where they are (for layout, pointer and alt text), unseen
// while the layer is on. Driven by the lens (warp.ts): drawn on the frames
// the board moves, and when a picture changes (it loads, it is hovered).

import { canvasScale, isLite, pictureScale } from './quality'
import { aspectOf, createGL, mark, rgbOf, type Band, type GLContext } from './gl'
import { EDGE_FRINGE_MIN_PX, PICTURE_FRINGE_SCALE, FRINGE_BAND, FRINGE_TAPS, LITE_FRINGE_TAPS, outlineFringe } from './glass'

export { aspectOf }
import type { Pose } from './flight'
import type { PrepareDetail } from '../preload'

/** The glass on screen, as the lens measures it (warp.ts; bend reads the rest). */
export interface GlassView { left: number; top: number; width: number; height: number }
/** A frame's place on screen: where its top left is and how much it is scaled. */
export type Origin = { x: number; y: number; scale: number }
/** The barrel: K and FIT (glass.js). */
type Barrel = { k: number; fit: number }
/** [saturation, brightness, zoom] */
type Look = [number, number, number]
interface Tone { rest: Look; hover: Look; host: string | null; fill?: [number, number, number, number]; sweep?: boolean }
/** A texture on the GPU and its image's size; or `fill`: a flat box (still loading). */
type Texture = { texture?: WebGLTexture; width: number; height: number; fill?: boolean; version?: number }
/** A canvas the page draws (the home's DINOWEB), with the version of its drawing. */
type PageCanvas = HTMLCanvasElement & { lensVersion?: number }
type Layer = { texture: WebGLTexture; fb: WebGLFramebuffer; width?: number; height?: number; ok?: boolean }

interface Picture {
  el: HTMLElement
  frame: Element
  x: number
  y: number
  w: number
  h: number
  radius: number
  tone: Tone
  host: Element | null
  gate: Element | null
  sharp: boolean
  now: number[]
  sweepColor: number[] | null
  sweepAt: number
  pointed: boolean
  since: number
  /** Seen on screen before its picture was ready (a placeholder or nothing): it fades in when it comes. */
  waited: boolean
  // An element it changes channel with (data-bent-channel), and that
  // element's box in the frame: clipped and brightened with it, as told by
  // data-channel on it, or else on the element round it marked
  // data-bent-tuner (the setting for a card not yet told its own).
  channel: HTMLElement | null
  tuner: HTMLElement | null
  channelBox: { x: number; y: number; w: number; h: number } | null
}

interface Job {
  picture: Picture
  texture: Texture
  left: number
  top: number
  w: number
  h: number
  quad: [number, number, number, number]
  radius: number
  opacity: number
  swept: number
  fringe: boolean
  clip: [number, number, number, number] | null
  bright: number
}

/** The pictures' layer on the lens's GL canvas (createPictures). */
export interface Pictures {
  readonly dirty: boolean
  readonly on: boolean
  readonly frames: Element[]
  setOn(next: boolean): void
  measure(): void
  draw(g: GlassView, origins: Map<Element, Origin>, options?: { covered?: boolean; band?: Band | null }): void
  destroy(): void
}

/** One picture of a flight: where it is (flight.ts), its image, how visible, and its tone. */
export type FlightItem = Pose & { img: HTMLImageElement; opacity: number; tone?: number[] }

/** A picture in flight (createFlight). */
export interface Flight {
  draw(list: FlightItem[]): void
  clear(): void
  destroy(): void
}

// For each pixel on the screen, where the glass shows it from (the lens's
// barrel, ntch's: c = s · (1 + K·r²) · FIT, r measured in the screen's own
// proportions, warp.ts); that point's place in the picture's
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
uniform vec4 uClip;    // what may show of it (page px): left, top, right, bottom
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
  // (Changing channel: only the part still open shows, cut flat on the
  // page, so the cut bends with the glass as the picture does.)
  if (c.x < uClip.x || c.y < uClip.y || c.x > uClip.z || c.y > uClip.w) return vec4(0.0);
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
// sits outward), each smeared over a few samples weighted by a triangle, and
// mixed in by EDGE_FRINGE_ALPHA; green stays put. One colour per pass
// (pictures.draw), each blended with its own coverage, so a colour spilling
// past a picture's edge lands over the field instead of darkening it.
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
    vec4 here = at(vScreen);
    sum = mix(vec2(uChannel < 0.5 ? here.r : here.b, here.a), sum, uBandShape.z);
    color = vec4(vec3(sum.x), sum.y);
  }
  if (color.a <= 0.0) discard;
  gl_FragColor = color;
}`

// The look of each kind of picture, at rest and pointed at, matching the
// CSS filters they had: [saturation, brightness, zoom]; and the box it shows
// while its image loads.
const TONES: Record<string, Tone> = {
  work: { rest: [0.85, 0.92, 1], hover: [1, 1, 1.035], host: '.work', fill: [0, 0, 0, 1], sweep: true },
  cert: { rest: [0.6, 0.85, 1], hover: [1, 1, 1], host: '.certs__card' },
  plain: { rest: [1, 1, 1], hover: [1, 1, 1], host: null },
}
const TONE_EASE = 0.25 // seconds
// Held down (data-pressed on its host, motion/text.ts), a picture dims by
// this at once, and comes back at the pace of any other change of tone.
const PRESS_DIM = 0.74
const PRESS_EASE = 0.03 // seconds
// The hover's scanline (was .work__sweep): 0.9 s from above the picture to
// below it, its band 18% of the picture's height.
const SWEEP_MS = 900
const SWEEP_FROM = -0.38
const SWEEP_TO = 1.1
const SWEEP_HEIGHT = 0.18
const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2)

const FADE_IN = 0.4 // seconds: a plain picture fading in as its card is revealed, or as it arrives while seen
// A picture still loading: the faint dark box it had.
const PLACEHOLDER: [number, number, number, number] = [0, 0, 0, 0.1]
const TEXTURE_SCALE = 2 // a texture is at most this many times its box on screen

// The fringe's passes: [channel, colorMask]. Green also writes the coverage.
const CHANNELS: [number, [boolean, boolean, boolean, boolean]][] = [[0, [true, false, false, false]], [1, [false, true, false, true]], [2, [false, false, true, false]]]
// Points along each side of a picture's bent box tested against the band.
const FRINGE_SIDE_SAMPLES = 6

const UNIFORMS = ['uQuad', 'uView', 'uBox', 'uCrop', 'uK', 'uAspect', 'uAmount', 'uSweep', 'uSweepColor', 'uRadius', 'uTone', 'uClip', 'uFill', 'uImage']
const FRINGE_UNIFORMS = ['uQuad', 'uView', 'uChannel', 'uTaps', 'uLayer', 'uEdge', 'uBand', 'uBandShape']

/**
 * The layer for the pictures in `root`, on the lens's shared GL context
 * (`shared`, gl.ts), drawn after the surface. `bend` and the barrel's
 * `glass` ({ k, fit }) come from the lens, as does `offsetIn` (an element's
 * place in its frame, by layout).
 */
interface PicturesOptions {
  root: HTMLElement
  shared: GLContext | null
  /** Where a page point shows through the glass (glass.js bend). */
  bend: (g: GlassView, x: number, y: number) => number[]
  glass: Barrel
  /** An element's place in its frame, by layout (warp.ts). */
  offsetIn: (el: Element, frame: Element) => { x: number; y: number } | null
}

export function createPictures({ root, shared, bend, glass, offsetIn }: PicturesOptions): Pictures | null {
  const made = shared?.program(FRAGMENT, UNIFORMS)
  if (!shared || !made) return null
  // (Non-null bindings, for the functions below.)
  const context: GLContext = shared
  const program = made
  const { gl } = context
  const { u } = program
  const fringeProgram = context.program(FRINGE, FRINGE_UNIFORMS)

  let pictures: Picture[] = []
  let on = false
  let dirty = true
  let lastTick = 0
  const textures = new Map<string, Texture>() // source key -> { texture, width, height }
  const loading = new Set<string>()
  let preparing: (() => void) | null = null // resolves the loading screen's wait (prepare, below)

  // Pictures are decoded and scaled in a worker (textureWorker.js): only the
  // upload to the GPU is left to the main thread. (None where workers can't
  // make bitmaps: the main thread does it, as before.)
  let worker: Worker | null = null
  try {
    worker = 'Worker' in window && 'createImageBitmap' in window ? new Worker(new URL('./textureWorker.js', import.meta.url), { type: 'module' }) : null
  } catch { worker = null }
  let gone = false // destroyed: a bitmap arriving late is dropped
  type Scaled = { id: number; bitmap?: ImageBitmap; width: number; height: number }
  const waiting = new Map<number, (data: Scaled) => void>() // id -> resolve
  let jobId = 0
  if (worker) {
    worker.onmessage = ({ data }: MessageEvent<Scaled>) => {
      waiting.get(data.id)?.(data)
      waiting.delete(data.id)
    }
  }
  const scaled = (url: string, width: number) => new Promise<Scaled>(resolve => {
    const id = ++jobId
    waiting.set(id, resolve)
    worker?.postMessage({ id, url, width })
  })
  const textureWidth = (boxWidth: number): number => Math.max(64, Math.round(boxWidth * TEXTURE_SCALE * pictureScale()))

  // A texture for an image: decoded once, scaled down to about twice its
  // largest box on screen (a board of certificates would otherwise hold
  // every one at full size). `img` is the element, loaded; or, made ahead,
  // only its address (`url`).
  function imageTexture(img: HTMLImageElement | null, boxWidth: number, url: string | null = null): Texture | null {
    const key = url ?? (img ? img.currentSrc || img.src : '')
    if (!key) return null
    // (Made ahead by address: there even before the element has loaded.)
    const known = textures.get(key)
    if (known) return known
    if (!url && (!img?.complete || !img.naturalWidth)) return null
    if (loading.has(key)) return null
    loading.add(key)
    const upload = (source: ImageBitmap | HTMLImageElement, width: number, height: number) => {
      if (gone) {
        if ('close' in source) source.close()
        return
      }
      const texture = gl.createTexture()!
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
      textures.set(key, { texture, width, height })
      loading.delete(key)
      if ('close' in source) source.close()
      dirty = true
      prepared()
    }
    // (Without a worker, or if it failed: from the element on this thread;
    // made ahead, there is none yet, so it waits to be drawn.)
    const here = () => {
      if (!img?.naturalWidth) {
        loading.delete(key)
        prepared()
        return
      }
      const done = (source: ImageBitmap | HTMLImageElement) => upload(source, img.naturalWidth, img.naturalHeight)
      const width = Math.min(img.naturalWidth, textureWidth(boxWidth))
      if ('createImageBitmap' in window) createImageBitmap(img, { resizeWidth: width, resizeQuality: 'high' }).then(done, () => done(img))
      else done(img)
    }
    if (worker) scaled(key, textureWidth(boxWidth)).then(({ bitmap, width, height }) => (bitmap ? upload(bitmap, width, height) : here()))
    else here()
    return null
  }

  // A picture's texture made ahead, as the background loader brings its
  // picture in (preload.ts: picture:loaded), so nothing is decoded and sent
  // as the camera arrives. By address: a Photo's data-first, or an image's
  // src (lazy ones included). Textures are keyed by address, so the element
  // finds it later. (Only with a worker: on this thread it would cost the
  // frames it means to spare.)
  const addressOf = (el: HTMLElement): string | null => {
    const img = el.tagName === 'IMG' ? el : el.querySelector('img')
    const src = img?.getAttribute('src') || el.dataset.first
    return src ? new URL(src, document.baseURI).href : null
  }
  const loaded = new Set<string>() // addresses the loader has brought in
  const warm = (event: Event) => {
    const url = new URL((event as CustomEvent<{ url: string }>).detail.url, document.baseURI).href
    loaded.add(url)
    if (!worker) return
    const picture = pictures.find(one => addressOf(one.el) === url)
    if (picture?.w) imageTexture(null, picture.w, url)
  }
  window.addEventListener('picture:loaded', warm)

  // Behind the loading screen, once every section is in (preload.ts
  // prepareGlass): every picture on the glass whose file has loaded gets its
  // texture now, and the screen lifts once all are made, so none is seen
  // arriving (a card showed black until it was). Some arrived before their
  // section was there to measure them: warm() could not make those.
  function prepared() {
    if (preparing && !loading.size) {
      const done = preparing
      preparing = null
      done()
    }
  }
  const prepare = (event: Event) => {
    if (!worker || !on) return
    measure()
    ;(event as CustomEvent<PrepareDetail>).detail.waits.push(new Promise(resolve => { preparing = resolve }))
    for (const picture of pictures) {
      const url = addressOf(picture.el)
      if (url && picture.w && loaded.has(url)) imageTexture(null, picture.w, url)
    }
    prepared()
  }
  window.addEventListener('lens:prepare', prepare)
  // Textures asked for ahead, for pictures not on the page yet (another page
  // of certificates, opening as a page turns): by address, at a width.
  const warmAhead = (event: Event) => {
    if (!worker || !on) return
    const { urls, width } = (event as CustomEvent<{ urls: string[]; width: number }>).detail
    if (!width) return
    for (const url of urls) imageTexture(null, width, new URL(url, document.baseURI).href)
  }
  window.addEventListener('lens:warm', warmAhead)

  // A canvas drawn by the page (the home's DINOWEB word), sent again only
  // when it has been redrawn (it bumps its lensVersion).
  const canvases = new WeakMap<HTMLCanvasElement, Texture>() // canvas -> { texture, width, height, version }
  function pageCanvasTexture(el: PageCanvas): Texture | null {
    if (!el.width || !el.height || !el.lensVersion) return null
    let known = canvases.get(el)
    if (known?.version === el.lensVersion) return known
    known ??= { texture: gl.createTexture()!, width: 0, height: 0 }
    const texture = known.texture!
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el)
    Object.assign(known, { width: el.width, height: el.height, version: el.lensVersion })
    canvases.set(el, known)
    pageTextures.add(texture)
    return known
  }
  const pageTextures = new Set<WebGLTexture>()

  function measure() {
    // (What each picture had reached, so a re-measure never replays its
    // fade-in or resets its tone.)
    const before = new Map(pictures.map(picture => [picture.el, picture]))
    pictures = []
    if (!on) return
    for (const el of root.querySelectorAll<HTMLElement>('[data-bent]')) {
      const frame = el.parentElement?.closest('[data-lens-frame]')
      const place = frame && offsetIn(el, frame)
      if (!place || !el.offsetWidth) continue
      const style = getComputedStyle(el)
      const tone = TONES[el.dataset.bent ?? ''] ?? TONES.plain
      const channel = el.closest<HTMLElement>('[data-bent-channel]')
      const channelPlace = channel && offsetIn(channel, frame)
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
        waited: before.get(el)?.waited ?? false,
        channel,
        tuner: channel?.closest<HTMLElement>('[data-bent-tuner]') ?? channel,
        channelBox: channel && channelPlace ? { x: channelPlace.x, y: channelPlace.y, w: channel.offsetWidth, h: channel.offsetHeight } : null,
      })
    }
    dirty = true
  }

  const FILL: Texture = { fill: true, width: 1, height: 1 }

  // What to show for a picture now: the image, or nothing yet.
  function source(picture: Picture): Texture | null {
    const { el } = picture
    if (el.classList.contains('pm')) {
      // (Made ahead by address, behind the loading screen: shown at once,
      // before its element has even asked for its file.)
      const ahead = el.dataset.first ? textures.get(new URL(el.dataset.first, document.baseURI).href) : undefined
      if (ahead) return ahead
      if (el.dataset.state !== 'sharp') return FILL
      return imageTexture(el.querySelector('img'), picture.w) ?? FILL
    }
    if (el instanceof HTMLCanvasElement) return pageCanvasTexture(el)
    return el instanceof HTMLImageElement ? imageTexture(el, picture.w) : null
  }

  // Drawn onto the shared canvas the lens has just sized and cleared.
  // `covered`: a full-screen view has arrived over the board (nothing here
  // can be seen).
  function draw(g: GlassView, origins: Map<Element, Origin>, { covered = false, band = null }: { covered?: boolean; band?: Band | null } = {}) {
    if (!on) return
    const now = performance.now()
    const dt = Math.min(0.1, (now - (lastTick || now)) / 1000)
    lastTick = now
    dirty = false
    if (covered) {
      mark(context.canvas, 'drawn', 0)
      return
    }
    // The colour fringe (glass.js: the lens's band, every tier). Pictures
    // reaching the band are drawn plain into the layer, then fringed onto the
    // screen in one pass per colour; the rest (and any marked
    // data-lens-sharp) are drawn straight on.
    const fringeBand = fringeProgram && band ? { ...band, max: band.max * PICTURE_FRINGE_SCALE } : null
    // (How far a colour can spill past a picture: twice the offset, plus a pixel.)
    const grow = fringeBand ? fringeBand.max * 2 + 1 : 0
    const jobs: Job[] = []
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
      const points = ([[left, top], [left + w, top], [left, top + h], [left + w, top + h], [left + w / 2, top], [left + w / 2, top + h], [left, top + h / 2], [left + w, top + h / 2]] as const).map(([x, y]) => bend(g, x, y))
      const pad = 2
      const minX = Math.min(...points.map(([x]) => x)) - pad
      const maxX = Math.max(...points.map(([x]) => x)) + pad
      const minY = Math.min(...points.map(([, y]) => y)) - pad
      const maxY = Math.max(...points.map(([, y]) => y)) + pad
      if (maxX + grow < 0 || maxY + grow < 0 || minX - grow > g.width || minY - grow > g.height) continue
      const texture = source(picture)
      if (!texture || texture.fill) picture.waited = true
      if (!texture) continue
      // Its tone eases towards rest or pointed-at, as the CSS transition did.
      const pointedNow = Boolean(picture.host?.matches(':hover, :focus-within'))
      const pressed = Boolean(picture.host?.hasAttribute('data-pressed'))
      const look = pointedNow || pressed ? picture.tone.hover : picture.tone.rest
      const target: Look = pressed ? [look[0], look[1] * PRESS_DIM, look[2]] : look
      // (The scanline starts each time it is newly pointed at.)
      if (pointedNow && !picture.pointed && picture.sweepColor) picture.sweepAt = now
      picture.pointed = pointedNow
      const k = 1 - Math.exp(-dt / (pressed ? PRESS_EASE : TONE_EASE))
      picture.now = picture.now.map((value, i) => {
        const next = value + (target[i] - value) * k
        if (Math.abs(target[i] - next) > 0.002) dirty = true
        return Math.abs(target[i] - next) > 0.002 ? next : target[i]
      })
      // Changing channel (data-channel on its channel: the insets, as shares
      // of the channel's box, and a brightness): the open part, on screen.
      let clip: Job['clip'] = null
      let bright = 1
      const tuning = picture.channel?.dataset.channel ?? picture.tuner?.dataset.channel
      if (tuning && picture.channelBox) {
        const [t = 0, r = 0, b = 0, l = 0, k = 1] = tuning.split(' ').map(Number)
        const box = picture.channelBox
        const x = origin.x + box.x * origin.scale
        const y = origin.y + box.y * origin.scale
        const bw = box.w * origin.scale
        const bh = box.h * origin.scale
        clip = [x + l * bw, y + t * bh, x + bw - r * bw, y + bh - b * bh]
        bright = k
        // (A picture arriving as the channel opens is there at once: no fade.)
        if (!picture.since) picture.since = now - FADE_IN * 1000
      }
      let opacity = 1
      if (!texture.fill) {
        // (Ready before it was ever in sight, as behind the loading screen:
        // there at once. Only a picture arriving while seen fades in, or
        // one whose card makes an entrance (its gate), with the entrance.)
        if (!picture.since && !picture.waited && !picture.gate) picture.since = now - FADE_IN * 1000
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
        const outline: number[][] = []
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
      jobs.push({ picture, texture, left, top, w, h, quad: [minX, minY, maxX - minX, maxY - minY], radius: picture.radius * origin.scale, opacity, swept, fringe, clip, bright })
    }
    const fringed = jobs.filter(job => job.fringe)
    const into = fringed.length ? layerFor(context.canvas.width, context.canvas.height) : null
    // (Without a layer to draw into, everything is drawn straight on.)
    if (!into) for (const job of fringed) job.fringe = false

    program.use()
    gl.uniform2f(u.uK, glass.k, glass.fit)
    gl.uniform1f(u.uAmount, 1)
    gl.uniform2f(u.uView, g.width, g.height)
    const [aspectX, aspectY] = aspectOf(g.width, g.height)
    gl.uniform2f(u.uAspect, aspectX, aspectY)
    for (const job of jobs) if (!job.fringe) paint(job)
    if (into && fringeProgram && fringeBand) {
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
      context.band(f, fringeBand, g.left, g.top)
      gl.uniform1i(f.uLayer, 0)
      const x0 = Math.max(0, reachX0)
      const y0 = Math.max(0, reachY0)
      gl.uniform4f(f.uQuad, x0, y0, Math.min(g.width, reachX1) - x0, Math.min(g.height, reachY1) - y0)
      gl.bindTexture(gl.TEXTURE_2D, into.texture)
      // One pass per colour, each writing only its own channel (and green
      // the coverage), so each colour blends with its own coverage.
      for (const [channel, mask] of CHANNELS) {
        gl.colorMask(mask[0], mask[1], mask[2], mask[3])
        gl.uniform1f(f.uChannel, channel)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
      gl.colorMask(true, true, true, true)
    }
    mark(context.canvas, 'drawn', jobs.length)
    // (How many were drawn with the fringe, for checks from outside.)
    mark(context.canvas, 'fringed', into ? fringed.length : 0)
  }

  // One picture, plain (the picture program in use).
  function paint({ picture, texture, left, top, w, h, quad, radius, opacity, swept, clip, bright }: Job) {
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
    if (texture.fill) {
      const [r, g, b, a] = picture.tone.fill ?? PLACEHOLDER
      gl.uniform4f(u.uFill, r, g, b, a)
    } else {
      gl.uniform4f(u.uFill, 0, 0, 0, 0)
      gl.bindTexture(gl.TEXTURE_2D, texture.texture ?? null)
    }
    gl.uniform4f(u.uQuad, quad[0], quad[1], quad[2], quad[3])
    gl.uniform4f(u.uBox, left, top, w, h)
    gl.uniform4f(u.uCrop, (1 - cw) / 2, (1 - ch) / 2, cw, ch)
    gl.uniform1f(u.uRadius, Math.min(radius, Math.min(w, h) / 2))
    gl.uniform3f(u.uTone, saturation, brightness * bright, opacity)
    if (clip) gl.uniform4f(u.uClip, clip[0], clip[1], clip[2], clip[3])
    else gl.uniform4f(u.uClip, -1e6, -1e6, 1e6, 1e6)
    if (swept < 1 && picture.sweepColor) {
      gl.uniform3f(u.uSweep, SWEEP_FROM + (SWEEP_TO - SWEEP_FROM) * easeInOut(swept), SWEEP_HEIGHT, 1)
      const [r, g, b] = picture.sweepColor
      gl.uniform3f(u.uSweepColor, r, g, b)
    } else gl.uniform3f(u.uSweep, 0, 1, 0)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  // The layer the fringed pictures are drawn into first: the canvas's size,
  // made (or resized) when needed. Null when this GPU can't draw into one.
  let layer: Layer | null = null
  function layerFor(width: number, height: number): Layer | null {
    if (layer?.width === width && layer.height === height) return layer.ok ? layer : null
    layer ??= { texture: gl.createTexture()!, fb: gl.createFramebuffer()! }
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
  // A page canvas drawn again at the same size (the contributions calendar
  // outlining a day): drawn on the glass again, without a fresh measure.
  document.addEventListener('lens:repaint', poke)
  const states = new MutationObserver(poke)
  states.observe(root, { subtree: true, attributes: true, attributeFilter: ['data-state', 'data-shown', 'data-lifted', 'data-channel'] })

  return {
    get dirty() { return dirty },
    get on() { return on },
    get frames() { return [...new Set(pictures.map(picture => picture.frame))] },
    setOn(next: boolean) {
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
      gone = true
      worker?.terminate()
      window.removeEventListener('picture:loaded', warm)
      window.removeEventListener('lens:warm', warmAhead)
      window.removeEventListener('lens:prepare', prepare)
      root.removeEventListener('pointerover', poke)
      root.removeEventListener('pointerout', poke)
      root.removeEventListener('focusin', poke)
      root.removeEventListener('focusout', poke)
      document.removeEventListener('lens:repaint', poke)
      states.disconnect()
      root.removeAttribute('data-pictures')
      for (const { texture } of textures.values()) if (texture) gl.deleteTexture(texture)
      for (const texture of pageTextures) gl.deleteTexture(texture)
      if (layer) {
        gl.deleteTexture(layer.texture)
        gl.deleteFramebuffer(layer.fb)
      }
      // (The program and context belong to the shared GL: gl.ts.)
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
export function createFlight(canvas: HTMLCanvasElement | null, glass: Barrel): Flight | null {
  const shared = createGL(canvas)
  const program = shared?.program(FRAGMENT, UNIFORMS)
  if (!shared || !program) return null
  const { gl } = shared
  const { u } = program
  program.use()
  gl.uniform2f(u.uK, glass.k, glass.fit)
  gl.uniform4f(u.uFill, 0, 0, 0, 0)
  gl.uniform3f(u.uSweep, 0, 1, 0)
  const textures = new Map<string, WebGLTexture>()
  const texture = (img: HTMLImageElement): WebGLTexture | null => {
    const key = img.currentSrc || img.src
    const known = textures.get(key)
    if (known) return known
    if (!img.complete || !img.naturalWidth) return null
    const t = gl.createTexture()!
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
    draw(list: FlightItem[]) {
      const W = window.innerWidth
      const H = window.innerHeight
      shared.frame(W, H, canvasScale())
      program.use()
      gl.uniform2f(u.uView, W, H)
      const [aspectX, aspectY] = aspectOf(W, H)
      gl.uniform2f(u.uAspect, aspectX, aspectY)
      // (The whole screen as the quad: one picture, so the fragments outside
      // it are cheap discards.)
      gl.uniform4f(u.uQuad, 0, 0, W, H)
      gl.uniform4f(u.uClip, -1e6, -1e6, 1e6, 1e6)
      for (const item of list) {
        const t = texture(item.img)
        if (!t || item.opacity <= 0) continue
        gl.bindTexture(gl.TEXTURE_2D, t)
        const { left, top, width: w, height: h } = item.box
        gl.uniform4f(u.uBox, left, top, w, h)
        gl.uniform4f(u.uCrop, item.crop[0], item.crop[1], item.crop[2], item.crop[3])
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
export function coverCrop(ratio: number, boxRatio: number): number[] {
  let w = 1
  let h = 1
  if (ratio > boxRatio) w = boxRatio / ratio
  else h = ratio / boxRatio
  return [(1 - w) / 2, (1 - h) / 2, w, h]
}
