import { useEffect, useRef, useState } from 'react'
import { K, FIT } from '../lens/warp'
import { aspectOf } from '../lens/pictures'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { canvasScale } from '../lens/quality'

// How far past its own box the canvas reaches on each side (a share of the
// box): the glass magnifies its middle and bows its edges, carrying a picture
// past its flat box.
const REACH = 0.16

// Where `el` sits on the screen without the pointer parallax (the CSS
// `translate` on it and its ancestors, up to the view): the bend is worked
// out for that resting place, so the parallax only moves the drawn picture
// (a compositor move) instead of re-drawing it every frame. The parallax is
// a few pixels; the curve's change over that is invisible.
function restingRect(el) {
  const rect = el.getBoundingClientRect()
  let x = 0
  let y = 0
  for (let node = el; node && !node.hasAttribute?.('data-lens-frame'); node = node.parentElement) {
    const t = getComputedStyle(node).translate
    if (!t || t === 'none') continue
    const [tx = 0, ty = 0] = t.split(' ').map(value => parseFloat(value) || 0)
    x += tx
    y += ty
  }
  return { left: rect.left - x, top: rect.top - y, width: rect.width, height: rect.height }
}

// A picture's width / height, from the cache when it is already loaded.
function known(src) {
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
const FRAGMENT = `
precision highp float;
varying vec2 vScreen;
uniform vec2 uView;   // the screen: width, height (px)
uniform vec4 uBox;    // the picture's flat box: left, top, width, height (px)
uniform vec2 uK;      // K, FIT
uniform vec2 uAspect; // the screen's proportions, scaled to a diagonal of √2
uniform float uAmount;
uniform sampler2D uImage;
void main() {
  vec2 half_ = uView * 0.5;
  vec2 n = (vScreen - half_) / half_ * uAspect;
  float r2 = dot(n, n);
  float f = 1.0 + uAmount * ((1.0 + uK.x * r2) * uK.y - 1.0);
  vec2 c = half_ + (vScreen - half_) * f;
  vec2 uv = (c - uBox.xy) / uBox.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0); return; }
  gl_FragColor = texture2D(uImage, uv);
}`

function program(gl) {
  const shader = (type, source) => {
    const s = gl.createShader(type)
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
let renderer
function sharedRenderer() {
  if (renderer !== undefined) return renderer
  renderer = null
  const el = document.createElement('canvas')
  const gl = el.getContext('webgl2', { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: true })
    || el.getContext('webgl', { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: true })
  const p = gl && program(gl)
  if (!p) return renderer
  const two = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
  gl.useProgram(p)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(p, 'a')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  const u = name => gl.getUniformLocation(p, name)
  gl.uniform2f(u('uK'), K, FIT)
  const textures = new Map()
  const texture = img => {
    const key = img.currentSrc
    if (textures.has(key)) return textures.get(key)
    // Keep a few: a view holds one to three pictures at a time.
    if (textures.size > 8) {
      const [oldest, t] = textures.entries().next().value
      gl.deleteTexture(t)
      textures.delete(oldest)
    }
    const t = gl.createTexture()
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
    draw({ img, box, canvas, view, amount, width, height }) {
      // (Resized only when the size changes: resizing reallocates it.)
      if (el.width !== width || el.height !== height) {
        el.width = width
        el.height = height
      }
      gl.viewport(0, 0, width, height)
      gl.bindTexture(gl.TEXTURE_2D, texture(img))
      gl.uniform1f(u('uAmount'), amount)
      gl.uniform2f(u('uAspect'), ...aspectOf(view[0], view[1]))
      gl.uniform4f(u('uCanvas'), canvas.left, canvas.top, canvas.width, canvas.height)
      gl.uniform4f(u('uBox'), box.left, box.top, box.width, box.height)
      gl.uniform2f(u('uView'), view[0], view[1])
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
export function BentImage({ src, alt, ratio: fallback = 1.6, className = '', style, ref, ...rest }) {
  const [measured, setMeasured] = useState(() => ({ src, ratio: known(src) }))
  const ratio = (measured.src === src ? measured.ratio : known(src)) ?? fallback
  const reducedMotion = useReducedMotion()
  const flat = reducedMotion
  const box = useRef(null)
  const canvas = useRef(null)
  const image = useRef(null)
  const [drawn, setDrawn] = useState(false)

  useEffect(() => {
    const el = canvas.current
    const wrapper = box.current
    const renderer = flat ? null : sharedRenderer()
    if (!renderer || !el) return undefined
    const context = el.getContext('2d')
    const amount = Number(wrapper.closest('[data-lens-frame]')?.dataset.lensAmount ?? 1)
    let last = ''
    let pending = 0
    // Drawn when something that changes the bend happens: the picture loads
    // or changes, the element is laid out anew, or the screen is resized.
    // Nothing is read per frame (the pointer parallax only moves the drawn
    // bitmap, and reading layout every frame would stall some browsers).
    let seen = true
    const draw = () => {
      pending = 0
      const img = image.current
      // (A picture scrolled out of sight waits until it comes back.)
      if (!seen || !img?.complete || !img.naturalWidth) return
      const b = restingRect(wrapper)
      const reach = b.width * REACH
      const reachY = b.height * REACH
      const c = { left: b.left - reach, top: b.top - reachY, width: b.width + reach * 2, height: b.height + reachY * 2 }
      const W = window.innerWidth
      const H = window.innerHeight
      const key = `${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.width)},${Math.round(b.height)},${W},${H},${img.currentSrc}`
      if (key === last) return
      last = key
      // (Capped at about 12 MP: a page zoomed far in stays light to draw.)
      const scale = Math.min(canvasScale(2), Math.sqrt(12e6 / Math.max(1, c.width * c.height)))
      const width = Math.max(1, Math.round(c.width * scale))
      const height = Math.max(1, Math.round(c.height * scale))
      if (el.width !== width || el.height !== height) {
        el.width = width
        el.height = height
      }
      const source = renderer.draw({ img, box: b, canvas: c, view: [W, H], amount: Number.isFinite(amount) ? amount : 1, width, height })
      context.clearRect(0, 0, width, height)
      context.drawImage(source, 0, 0)
      // (Where it was drawn for: lets a check see the bend is current.)
      el.dataset.drawnTop = Math.round(b.top)
      el.dataset.drawnSrc = img.currentSrc || img.src
      setDrawn(true)
      // (For a view waiting to hand over to it: CertView's flight.)
      wrapper.dispatchEvent(new CustomEvent('bent:drawn', { detail: { src: img.currentSrc || img.src } }))
    }
    const soon = () => { if (!pending) pending = requestAnimationFrame(draw) }
    const img = image.current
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
        else if (ref) ref.current = el
      }}
      className={`bent${drawn && !flat ? ' is-bent' : ''} ${className}`}
      style={{ ...style, '--ratio': ratio, '--reach': REACH }}
      {...rest}
    >
      <img
        ref={image}
        className="bent__source"
        src={src}
        alt={alt}
        draggable={false}
        onLoad={event => setMeasured({ src, ratio: event.currentTarget.naturalWidth / event.currentTarget.naturalHeight })}
      />
      {!flat && <canvas ref={canvas} className="bent__canvas" aria-hidden="true" />}
    </span>
  )
}
