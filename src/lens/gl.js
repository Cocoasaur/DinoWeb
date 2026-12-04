import { EDGE_FRINGE_ALPHA, edgeBytes } from './glass'

// The WebGL plumbing shared by the glass's canvas layers: the section
// surface (surface.js) and the curved pictures (pictures.js) draw into one
// context on one canvas, so the screen holds a single full-screen GL layer.

// One quad, placed in screen px by uQuad (left, top, width, height).
export const VERTEX = `
attribute vec2 a;
uniform vec4 uQuad;
uniform vec2 uView;
varying vec2 vScreen;
void main() {
  vScreen = uQuad.xy + a * uQuad.zw;
  vec2 clip = vScreen / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`

// ntch's aspect: the screen's proportions, scaled to a diagonal of √2.
export function aspectOf(width, height) {
  const a = width / (height || 1)
  const o = Math.hypot(a, 1) / Math.SQRT2
  return [a / o, 1 / o]
}

/**
 * A context on `canvas` with the shared quad, or null (no WebGL, or the GPU
 * took it back). `program(fragment, uniforms)` compiles one program against
 * the shared vertex shader; `use()` makes it current with the quad bound.
 */
export function createGL(canvas) {
  const gl = canvas?.getContext('webgl', { premultipliedAlpha: true, antialias: false, alpha: true })
  if (!gl || gl.isContextLost()) return null
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  const programs = []

  function program(fragment, names) {
    const shader = (type, source) => {
      const s = gl.createShader(type)
      gl.shaderSource(s, source)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && import.meta.env?.DEV) console.warn(gl.getShaderInfoLog(s))
      return s
    }
    const p = gl.createProgram()
    gl.attachShader(p, shader(gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fragment))
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null
    programs.push(p)
    const at = gl.getAttribLocation(p, 'a')
    const u = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(p, name)]))
    return {
      u,
      use() {
        gl.useProgram(p)
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.enableVertexAttribArray(at)
        gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
      },
    }
  }

  // The colour fringe's edge table (glass.js FRINGE_BAND), one texture for
  // every layer, sent again only when the band's edge changes.
  let edge = null
  let edgeFor = null
  /**
   * Sets a program's FRINGE_BAND uniforms (its `u`) for `band` (glass.js
   * edgeBand, viewport px) on a glass starting at (`left`, `top`), with the
   * edge table on texture unit 1. Leaves unit 0 active.
   */
  function band(u, b, left = 0, top = 0) {
    gl.activeTexture(gl.TEXTURE1)
    if (edgeFor !== b.table) {
      edgeFor = b.table
      edge ??= gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, edge)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, b.table.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, edgeBytes(b))
    } else gl.bindTexture(gl.TEXTURE_2D, edge)
    gl.activeTexture(gl.TEXTURE0)
    gl.uniform1i(u.uEdge, 1)
    gl.uniform4f(u.uBand, b.cx - left, b.cy - top, b.depth, b.max)
    gl.uniform3f(u.uBandShape, b.power, b.most, EDGE_FRINGE_ALPHA)
  }

  // A layer drawn at a lower scale than the canvas and stretched over it
  // (the surface, under sharper pictures: warp.js paint).
  let low = null
  const BLIT = `
precision mediump float;
varying vec2 vScreen;
uniform vec2 uView;
uniform sampler2D uLayer;
void main() {
  gl_FragColor = texture2D(uLayer, vec2(vScreen.x / uView.x, 1.0 - vScreen.y / uView.y));
}`
  let blit = null

  return {
    gl,
    canvas,
    program,
    band,
    /**
     * Runs `draw` into a layer `scale` times a `width` × `height` (CSS px)
     * screen, then stretches it over the canvas (sized by frame()). False,
     * having drawn nothing, if the layer can't be made: draw straight on.
     */
    lower(width, height, scale, draw) {
      const w = Math.max(1, Math.round(width * scale))
      const h = Math.max(1, Math.round(height * scale))
      if (!low || low.w !== w || low.h !== h) {
        low ??= { texture: gl.createTexture(), fb: gl.createFramebuffer() }
        low.w = w
        low.h = h
        gl.bindTexture(gl.TEXTURE_2D, low.texture)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, low.fb)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, low.texture, 0)
        low.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      }
      blit ??= program(BLIT, ['uQuad', 'uView', 'uLayer'])
      if (!low.ok || !blit) return false
      gl.bindFramebuffer(gl.FRAMEBUFFER, low.fb)
      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      draw()
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, canvas.width, canvas.height)
      blit.use()
      gl.uniform4f(blit.u.uQuad, 0, 0, width, height)
      gl.uniform2f(blit.u.uView, width, height)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, low.texture)
      gl.uniform1i(blit.u.uLayer, 0)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      return true
    },
    /** Sizes the canvas for a `width` × `height` (CSS px) screen at `scale` and clears it. */
    frame(width, height, scale) {
      const w = Math.max(1, Math.round(width * scale))
      const h = Math.max(1, Math.round(height * scale))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
    },
    destroy() {
      for (const p of programs) gl.deleteProgram(p)
      if (edge) gl.deleteTexture(edge)
      if (low) {
        gl.deleteTexture(low.texture)
        gl.deleteFramebuffer(low.fb)
      }
      gl.deleteBuffer(buffer)
      // (Never loseContext(): React keeps this canvas, and a second mount
      // (StrictMode in development, a remount) would get a dead context.)
    },
  }
}

// CSS colours as 0..1 sRGB triples: hex parsed directly, anything else
// through a 1px canvas once, then cached.
const colours = new Map()
let probe = null
/** Sets data-`key` on `el` only when it changes (an attribute set every frame, even to the same value, is still a DOM change). */
export function mark(el, key, value) {
  const text = String(value)
  if (el.dataset[key] !== text) el.dataset[key] = text
}

export function rgbOf(css) {
  const key = (css || '').trim()
  if (!key) return [1, 1, 1]
  const known = colours.get(key)
  if (known) return known
  let rgb = null
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(key)
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1]
    rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
  } else if (typeof document !== 'undefined') {
    probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    probe.clearRect(0, 0, 1, 1)
    probe.fillStyle = '#fff'
    probe.fillStyle = key
    probe.fillRect(0, 0, 1, 1)
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data
    rgb = [r / 255, g / 255, b / 255]
  }
  rgb ??= [1, 1, 1]
  colours.set(key, rgb)
  return rgb
}
