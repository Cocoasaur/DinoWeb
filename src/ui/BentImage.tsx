import { useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type Ref } from 'react'
import { barrelFor, bandFor } from '../lens/warp'
import { aspectOf } from '../lens/pictures'
import { EDGE_FRINGE_ALPHA, EDGE_FRINGE_MIN_PX, PICTURE_FRINGE_SCALE, FRINGE_BAND, FRINGE_TAPS, LITE_FRINGE_TAPS, edgeBytes } from '../lens/glass'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { isLite } from '../lens/quality'
import { useFull } from '../content/full'

// How far past its own box the canvas reaches on each side (a share of the
// box): the glass magnifies its middle and bows its edges, carrying a picture
// past its flat box.
const REACH = 0.16

/** The colour fringe's band along the glass's edge (warp.ts: bandFor). */
type Band = NonNullable<ReturnType<typeof bandFor>['band']>
type Rect = { left: number; top: number; width: number; height: number }
type GL = WebGLRenderingContext | WebGL2RenderingContext

// Where `el` sits on the screen without the pointer parallax (the CSS
// `translate` on it and its ancestors, up to the view): the bend is worked
// out for that resting place, so the parallax only moves the drawn picture
// (a compositor move) instead of re-drawing it every frame. The parallax is
// a few pixels; the curve's change over that is invisible.
function restingRect(el: HTMLElement): Rect {
  const rect = el.getBoundingClientRect()
  let x = 0
  let y = 0
  for (let node: HTMLElement | null = el; node && !node.hasAttribute('data-lens-frame'); node = node.parentElement) {
    const t = getComputedStyle(node).translate
    if (!t || t === 'none') continue
    const [tx = 0, ty = 0] = t.split(' ').map(value => parseFloat(value) || 0)
    x += tx
    y += ty
  }
  return { left: rect.left - x, top: rect.top - y, width: rect.width, height: rect.height }
}

// A picture's width / height, from the cache when it is already loaded.
function known(src: string | null | undefined): number | null {
  if (!src) return null
  if (typeof Image === 'undefined') return null
  const probe = new Image()
  probe.src = src
  return probe.naturalWidth ? probe.naturalWidth / probe.naturalHeight : null
}

const VERTEX = `
attribute vec2 a;
varying vec2 vScreen;
uniform vec4 uCanvas; // the canvas on screen: left, top, width, height (px)
void main() {
  vec2 unit = a * 0.5 + 0.5;
  vScreen = uCanvas.xy + vec2(unit.x, 1.0 - unit.y) * uCanvas.zw;
  gl_Position = vec4(a, 0.0, 1.0);
}`

// For each pixel on the screen, where the CRT's glass shows it from: the
// lens's barrel (src/lens/warp.js, ntch's), c = s · (1 + a·((1 + K·r²)·FIT − 1)), measured
// on the whole screen. Then that point's place in the picture's flat box.
// In the thin band along the glass's edge, the colour fringe (the same band
// as everything else, glass.js: FRINGE_BAND): red taken from a little
// further out, blue from a little further in, each smeared over a few
// samples; green stays put. (Straight alpha: each colour carries its own
// coverage, and the brightest coverage is the pixel's.)
const FRAGMENT = `
precision highp float;
varying vec2 vScreen;
uniform vec2 uView;   // the screen: width, height (px)
uniform vec4 uBox;    // the picture's flat box: left, top, width, height (px)
uniform vec2 uK;      // K, FIT
uniform vec2 uAspect; // the screen's proportions, scaled to a diagonal of √2
uniform float uAmount;
uniform float uRadius; // its corners' radius (px), as its stylesheet rounds it
uniform float uTaps;  // the fringe's samples each side (0: no fringe)
uniform sampler2D uImage;
${FRINGE_BAND}
const float FRINGE_TAPS = ${FRINGE_TAPS.toFixed(1)};
const float FRINGE_MIN_PX = ${EDGE_FRINGE_MIN_PX.toFixed(4)};

vec4 look(vec2 s) {
  vec2 half_ = uView * 0.5;
  vec2 n = (s - half_) / half_ * uAspect;
  float r2 = dot(n, n);
  float f = 1.0 + uAmount * ((1.0 + uK.x * r2) * uK.y - 1.0);
  vec2 c = half_ + (s - half_) * f;
  vec2 uv = (c - uBox.xy) / uBox.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);
  vec4 color = texture2D(uImage, uv);
  if (uRadius <= 0.0) return color;
  // Rounded on the flat page, so the corners bow with the glass: the
  // rounded box's signed distance (negative inside), with a soft 1px edge.
  vec2 q = abs(c - uBox.xy - uBox.zw * 0.5) - (uBox.zw * 0.5 - uRadius);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
  color.a *= clamp(0.5 - d, 0.0, 1.0);
  return color;
}

void main() {
  vec4 here = look(vScreen);
  vec2 o = uTaps > 0.0 ? fringeAt(vScreen) : vec2(0.0);
  float reach = length(o);
  if (reach < FRINGE_MIN_PX) { gl_FragColor = here; return; }
  float taps = clamp(ceil(reach), 1.0, uTaps);
  vec2 red = vec2(0.0);  // colour × coverage, coverage
  vec2 blue = vec2(0.0);
  float wr = 0.0;
  float wb = 0.0;
  for (int k = 0; k <= int(4.0 * FRINGE_TAPS); k++) {
    float t = (float(k) - 2.0 * FRINGE_TAPS) / taps;
    if (abs(t) > 2.0) continue;
    vec4 c = look(vScreen + o * t);
    float r = max(0.0, 1.0 - abs(t - 1.0)); // red: from further out
    float b = max(0.0, 1.0 - abs(t + 1.0)); // blue: from further in
    red += vec2(c.r * c.a, c.a) * r;
    blue += vec2(c.b * c.a, c.a) * b;
    wr += r;
    wb += b;
  }
  red /= max(wr, 1e-4);
  blue /= max(wb, 1e-4);
  // (Mixed in by EDGE_FRINGE_ALPHA, from the plain picture.)
  red = mix(vec2(here.r * here.a, here.a), red, uBandShape.z);
  blue = mix(vec2(here.b * here.a, here.a), blue, uBandShape.z);
  float a = max(here.a, max(red.y, blue.y));
  if (a <= 0.0) { gl_FragColor = vec4(0.0); return; }
  gl_FragColor = vec4(vec3(red.x, here.g * here.a, blue.x) / a, a);
}`

function program(gl: GL): WebGLProgram | null {
  const shader = (type: number, source: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, source)
    gl.compileShader(s)
    return s
  }
  const p = gl.createProgram()
  gl.attachShader(p, shader(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(p)
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null
}

// One WebGL renderer, off the page, shared by every bent picture: it draws a
// picture through the barrel, and each picture copies the result onto its
// own plain 2D canvas. So the page only ever shows ordinary bitmaps (which
// every browser composites cheaply, under the screen's colour split too),
// and one WebGL context serves them all. Textures are kept per picture.
interface Renderer {
  /** Draws `img` through the barrel at `width` × `height`; returns the canvas it drew on. */
  draw(job: { img: HTMLImageElement; box: Rect; canvas: Rect; view: [number, number]; amount: number; radius: number; width: number; height: number; band: Band | null }): HTMLCanvasElement
}

let renderer: Renderer | null | undefined
function sharedRenderer(): Renderer | null {
  if (renderer !== undefined) return renderer
  renderer = null
  const el = document.createElement('canvas')
  const gl: GL | null = el.getContext('webgl2', { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: true })
    || el.getContext('webgl', { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: true })
  const p = gl && program(gl)
  if (!gl || !p) return renderer
  const two = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
  gl.useProgram(p)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(p, 'a')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  const u = (name: string) => gl.getUniformLocation(p, name)
  gl.uniform1i(u('uImage'), 0)
  gl.uniform1i(u('uEdge'), 1)
  // The visible edge's table (glass.js: edgeBytes), sent when it changes.
  const edge = gl.createTexture()
  let edgeFor: unknown = null
  const textures = new Map<string, WebGLTexture>()
  const texture = (img: HTMLImageElement): WebGLTexture => {
    const key = img.currentSrc
    const kept = textures.get(key)
    if (kept) return kept
    // Keep a few: a view holds one to three pictures at a time.
    if (textures.size > 8) {
      const [oldest, t] = textures.entries().next().value!
      gl.deleteTexture(t)
      textures.delete(oldest)
    }
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, two ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    if (two) gl.generateMipmap(gl.TEXTURE_2D)
    textures.set(key, t)
    return t
  }
  renderer = {
    draw({ img, box, canvas, view, amount, radius, width, height, band }) {
      // (Resized only when the size changes: resizing reallocates it.)
      if (el.width !== width || el.height !== height) {
        el.width = width
        el.height = height
      }
      gl.viewport(0, 0, width, height)
      gl.bindTexture(gl.TEXTURE_2D, texture(img))
      gl.uniform1f(u('uAmount'), amount)
      const [aspectX, aspectY] = aspectOf(view[0], view[1])
      gl.uniform2f(u('uAspect'), aspectX, aspectY)
      const { k, fit } = barrelFor(view[0])
      gl.uniform2f(u('uK'), k, fit)
      gl.uniform4f(u('uCanvas'), canvas.left, canvas.top, canvas.width, canvas.height)
      gl.uniform4f(u('uBox'), box.left, box.top, box.width, box.height)
      gl.uniform1f(u('uRadius'), Math.min(radius, Math.min(box.width, box.height) / 2))
      gl.uniform2f(u('uView'), view[0], view[1])
      gl.uniform1f(u('uTaps'), band ? (isLite() ? LITE_FRINGE_TAPS : FRINGE_TAPS) : 0)
      if (band) {
        if (edgeFor !== band.table) {
          edgeFor = band.table
          gl.activeTexture(gl.TEXTURE1)
          gl.bindTexture(gl.TEXTURE_2D, edge)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, band.table.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, edgeBytes(band))
          gl.activeTexture(gl.TEXTURE0)
        }
        gl.uniform4f(u('uBand'), band.cx, band.cy, band.depth, band.max)
        gl.uniform3f(u('uBandShape'), band.power, band.most, EDGE_FRINGE_ALPHA)
      }
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      return el
    },
  }
  return renderer
}

/**
 * A picture on the CRT's curved glass. It is drawn on a canvas, pixel by
 * pixel through the same barrel as the rest of the screen, so a picture near
 * the rim bows exactly as the glass does: no tiles, no seams. The strength
 * follows its frame's data-lens-amount. An unseen <img> carries the alt
 * text, and shows the picture flat where WebGL isn't available or motion is
 * reduced. The wrapper gets --ratio (width / height) for its stylesheet to
 * size it by, so the picture is never stretched.
 *
 * `ratio`: a fallback until the picture loads.
 */
type BentImageProps = {
  src: string
  /** A full-screen view's picture: sharpened to its full copy once that is in. */
  full?: boolean
  alt: string
  /** Width / height until the picture has loaded. */
  ratio?: number
  className?: string
  style?: CSSProperties
  ref?: Ref<HTMLElement>
} & Omit<HTMLAttributes<HTMLSpanElement>, 'style'> & { [attribute: `data-${string}`]: string | undefined }

export function BentImage({ src: given, full = false, alt, ratio: fallback = 1.6, className = '', style, ref, ...rest }: BentImageProps) {
  // (A full-screen view's picture: sharpened to its full copy once that is in.)
  const sharp = useFull(full ? given : null)
  const src = full ? sharp : given
  const [measured, setMeasured] = useState(() => ({ src, ratio: known(src) }))
  const ratio = (measured.src === src ? measured.ratio : known(src)) ?? fallback
  const reducedMotion = useReducedMotion()
  const flat = reducedMotion
  const box = useRef<HTMLSpanElement | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const [drawn, setDrawn] = useState(false)

  useEffect(() => {
    const el = canvas.current
    const wrapper = box.current
    const renderer = flat ? null : sharedRenderer()
    const img = image.current
    if (!renderer || !el || !wrapper || !img) return undefined
    const context = el.getContext('2d')
    if (!context) return undefined
    const amount = Number(wrapper.closest<HTMLElement>('[data-lens-frame]')?.dataset.lensAmount ?? 1)
    let last = ''
    let pending = 0
    // Drawn when something that changes the bend happens: the picture loads
    // or changes, the element is laid out anew, or the screen is resized.
    // Nothing is read per frame (the pointer parallax only moves the drawn
    // bitmap, and reading layout every frame would stall some browsers).
    let seen = true
    const draw = () => {
      pending = 0
      // (A picture scrolled out of sight waits until it comes back.)
      if (!seen || !img.complete || !img.naturalWidth) return
      const b = restingRect(wrapper)
      const reach = b.width * REACH
      const reachY = b.height * REACH
      const c = { left: b.left - reach, top: b.top - reachY, width: b.width + reach * 2, height: b.height + reachY * 2 }
      const W = window.innerWidth
      const H = window.innerHeight
      // The colour fringe's band (the lens's, warp.ts: bandFor), unless
      // data-lens-sharp is set on it or around it.
      const mode = wrapper.closest<HTMLElement>('[data-mode]')?.dataset.mode ?? 'board'
      const fringe = wrapper.closest('[data-lens-sharp]') ? { band: null, key: 'sharp' } : bandFor({ left: 0, top: 0, width: W, height: H }, mode, PICTURE_FRINGE_SCALE)
      // (Its corners: the wrapper's border-radius, drawn in the bend.)
      const radius = parseFloat(getComputedStyle(wrapper).borderTopLeftRadius) || 0
      const key = `${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.width)},${Math.round(b.height)},${W},${H},${img.currentSrc},${fringe.key},${radius}`
      if (key === last) return
      last = key
      // At the screen's own sharpness (up to 2x), on every quality tier: a
      // view's picture is drawn again only when it moves, never per scroll
      // frame of the page, and at 1x (the lite tier's) a document's small
      // print smeared on a phone. (Capped at about 12 MP: a page zoomed far
      // in stays light to draw.)
      const scale = Math.min(Math.min(window.devicePixelRatio || 1, 2), Math.sqrt(12e6 / Math.max(1, c.width * c.height)))
      const width = Math.max(1, Math.round(c.width * scale))
      const height = Math.max(1, Math.round(c.height * scale))
      if (el.width !== width || el.height !== height) {
        el.width = width
        el.height = height
      }
      const source = renderer.draw({ img, box: b, canvas: c, view: [W, H], amount: Number.isFinite(amount) ? amount : 1, radius, width, height, band: fringe.band })
      context.clearRect(0, 0, width, height)
      context.drawImage(source, 0, 0)
      // (Where it was drawn for: lets a check see the bend is current.)
      el.dataset.drawnTop = String(Math.round(b.top))
      el.dataset.drawnSrc = img.currentSrc || img.src
      setDrawn(true)
      // (For a view waiting to hand over to it: CertView's flight.)
      wrapper.dispatchEvent(new CustomEvent('bent:drawn', { detail: { src: img.currentSrc || img.src } }))
    }
    const soon = () => { if (!pending) pending = requestAnimationFrame(draw) }
    img.addEventListener('load', soon)
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting
      if (seen) soon()
    })
    sight.observe(wrapper)
    const sizes = new ResizeObserver(soon)
    sizes.observe(wrapper)
    window.addEventListener('resize', soon)
    // Layout around it can move it without resizing it (the view building in).
    document.addEventListener('lens:measure', soon)
    // Scrolling (a document's pages) moves it under the curve: bend it anew.
    document.addEventListener('scroll', soon, { capture: true, passive: true })
    const settle = window.setTimeout(() => { last = ''; soon() }, 900)
    soon()
    return () => {
      cancelAnimationFrame(pending)
      window.clearTimeout(settle)
      img.removeEventListener('load', soon)
      sizes.disconnect()
      sight.disconnect()
      window.removeEventListener('resize', soon)
      document.removeEventListener('lens:measure', soon)
      document.removeEventListener('scroll', soon, { capture: true })
    }
  }, [flat])

  return (
    <span
      ref={el => {
        box.current = el
        if (typeof ref === 'function') ref(el)
        else if (ref) (ref as { current: HTMLElement | null }).current = el
      }}
      className={`bent${drawn && !flat ? ' is-bent' : ''} ${className}`}
      style={{ ...style, '--ratio': ratio, '--reach': REACH }}
      {...rest}
    >
      <img
        ref={image}
        className="bent__source"
        src={src ?? undefined}
        alt={alt}
        draggable={false}
        onLoad={event => setMeasured({ src, ratio: event.currentTarget.naturalWidth / event.currentTarget.naturalHeight })}
      />
      {!flat && <canvas ref={canvas} className="bent__canvas" aria-hidden="true" />}
    </span>
  )
}
