import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { createWarp, lensGeometry, bend, glassInsets, rimThickness, VIGNETTE, CURVATURE } from './warp'
import { canRecover, frameWindows, goFull, goLite, liteDrops, useQuality } from './quality'
import { gsap } from '../motion/gsap'
import { createBoardCamera } from '../board/camera'
import { Cursor } from '../ui/Cursor'
import '../board/board.css'
import './lens.css'

// ntch's vignette curve (darkness = strength · smoothstep(edge, 2, r²), r² = 2
// at the corners) as [share of the half-diagonal, darkness] stops, at a share
// of its strength: a light page darkens much more visibly than ntch's
// near-black one.
const SHARE = 0.32
function vignetteStops() {
  const strength = 3 * VIGNETTE * VIGNETTE * (0.35 + 0.65 * VIGNETTE) * SHARE
  const spread = Math.min(1, VIGNETTE * VIGNETTE * (0.6 + 0.4 * CURVATURE))
  const edge = 1.4 - 1.4 * spread
  const start = Math.sqrt(edge / 2)
  const stops = [[0, 0]]
  for (let i = 0; i <= 12; i++) {
    const t = start + ((1 - start) * i) / 12
    const x = Math.min(1, Math.max(0, (2 * t * t - edge) / (2 - edge)))
    stops.push([t, strength * x * x * (3 - 2 * x)])
  }
  return stops
}
const VIGNETTE_STOPS = vignetteStops()

// The lite watcher (see the effect in Lens): frames per judged window; a
// window's median over LITE_SLOW_MS (ms) is slow, and LITE_SLOW_WINDOWS slow
// ones in a row drop to lite; on lite, a median under LITE_FAST_MS is fast,
// and enough fast ones in a row (quality.js: RECOVER_WINDOWS, backed off per
// drop) bring the full tier back.
const LITE_WINDOW = 45
const LITE_SLOW_MS = 28
const LITE_SLOW_WINDOWS = 2
const LITE_FAST_MS = 18

// CRT scanlines: a faint dark line every few px, bowed with the glass.
// SCAN_STEP is the pitch in CSS px, snapped to whole device pixels (so at a
// fractional pixel ratio every line lands the same way and no moiré beats
// through); each line is SCAN_WIDTH_DEVICE device pixels thick.
const SCAN_STEP = 3
const SCAN_WIDTH_DEVICE = 1
const SCAN_ALPHA = 0.11
const SCAN_POINTS = 14 // per line: enough for a smooth bow

// The rim's outline is the screen's rounded rectangle seen through the same
// barrel at this share of the lens's strength: the corners draw in further
// than the middle of each side, so the sides bow out like a curved CRT.
const RIM_BULGE = 0.4

/**
 * The glass window inside the rim, as an SVG path for a `width` × `height`
 * screen. Scaled back so the middle of each side sits at the rim's thickness
 * from the edge: thicker at the top and bottom than at the sides.
 */
function rimPath(width, height) {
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
  return `M${bent.map(([x, y]) => `${(g.cx + (x - g.cx) * kx).toFixed(1)},${(g.cy + (y - g.cy) * ky).toFixed(1)}`).join('L')}Z`
}

// The rim is painted on a canvas with the 2D canvas API, once per screen
// size, never with an SVG filter: an SVG filter inside an image doesn't draw
// in some Firefox setups, and a live CSS blur on a full-screen layer makes
// Firefox redo it every frame. The black reaches past the screen so the blur
// never lightens its outer edge.
//
// As in ntch's shader, where the frame is softened by the colour split and
// the split grows as d² + d⁴ from the middle, the rim is not blurred evenly:
// crisp where it comes closest to the middle (the top and bottom centre on a
// wide screen), softer down the sides, softest in the corners. Three copies
// at rising blur are weighted by distance from the middle (d, as a share of
// the half-diagonal) with weights that add up to one, and summed exactly.
const RIM_BLUR = 0.0042 // the most blur, in the corners, as a share of the screen width
const RIM_BANDS = [
  // [share of the most blur, weight stops as [d, weight]]
  [0, [[0, 1], [0.56, 1], [0.74, 0], [1, 0]]],
  [0.5, [[0, 0], [0.56, 0], [0.74, 1], [0.84, 1], [0.97, 0], [1, 0]]],
  [1, [[0, 0], [0.84, 0], [0.97, 1], [1, 1]]],
]
// The colour split itself: faint near the middle, full in the corners.
const HALO_STOPS = [[0, 0.2], [0.5, 0.2], [0.92, 1], [1, 1]]

// Whether this browser blurs on a canvas (older Safari doesn't).
let canvasBlur = null
function hasCanvasBlur() {
  if (canvasBlur === null) {
    const context = document.createElement('canvas').getContext('2d')
    context.filter = 'blur(2px)'
    canvasBlur = context.filter === 'blur(2px)'
  }
  return canvasBlur
}

/**
 * The steps that paint the rim for a `width` × `height` screen and window
 * outline `d` onto `canvas`, to run one after another. Without canvas blur
 * the rim is painted at an eighth of the size instead, and the browser's
 * smooth upscale softens the edge.
 */
function paintRim(canvas, width, height, d) {
  const phone = width < 768
  const blurs = hasCanvasBlur()
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  // The rim's own layers: full size where the canvas can blur, an eighth
  // otherwise (the smooth upscale softens them instead).
  const rimScale = blurs ? scale : 1 / 8
  const most = phone ? 3.5 : width * RIM_BLUR
  const stroke = phone ? 4 : width * 0.0045
  const pad = most * 4 + 4
  const reach = Math.hypot(width, height) / 2
  const window_ = new Path2D(d)
  const black = new Path2D(`M${-pad},${-pad}H${width + pad}V${height + pad}H${-pad}Z${d}`)

  const size = (target, at) => {
    target.width = Math.max(1, Math.round(width * at))
    target.height = Math.max(1, Math.round(height * at))
    const context = target.getContext('2d')
    context.setTransform(at, 0, 0, at, 0, 0)
    return context
  }
  const sheet = (at = rimScale) => {
    const layer = document.createElement('canvas')
    return [layer, size(layer, at)]
  }
  // Keep only `stops` of what is on `context`, by distance from the middle.
  const weigh = (context, stops) => {
    const gradient = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, reach)
    for (const [at, weight] of stops) gradient.addColorStop(at, `rgba(0,0,0,${weight})`)
    context.filter = 'none'
    context.globalCompositeOperation = 'destination-in'
    context.fillStyle = gradient
    context.fillRect(-pad, -pad, width + pad * 2, height + pad * 2)
  }
  const blurred = (context, amount) => { if (blurs) context.filter = amount > 0.3 ? `blur(${amount.toFixed(2)}px)` : 'none' }

  // Painted in two steps, each its own short task, so neither holds up a
  // frame for long: the texture first, then the rim (which also puts the
  // texture under it on the canvas).
  let under = null
  const paintTexture = () => {
    // The glass's texture, which goes under the rim on the same canvas (one
    // full-screen layer instead of two): the vignette and the scanlines. No
    // film grain: the glass stays clean.
    const [texture, glass] = sheet(scale)
    under = texture
    const vignette = glass.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, reach)
    for (const [at, dark] of VIGNETTE_STOPS) vignette.addColorStop(at, `rgba(0,0,0,${dark.toFixed(3)})`)
    glass.fillStyle = vignette
    glass.fillRect(0, 0, width, height)

    // Each line is bent through the same barrel as the rim, so they bow with
    // the glass; they run well past the screen so the bend never shortens them.
    const g = lensGeometry({ left: 0, top: 0, width, height })
    glass.strokeStyle = `rgba(0,0,0,${SCAN_ALPHA})`
    // (In device pixels: a whole number of them per line and per pitch, each
    // line centred on a pixel row where the glass is flat, at its middle.)
    const pitch = Math.max(1, Math.round(SCAN_STEP * scale)) / scale
    const thick = SCAN_WIDTH_DEVICE / scale
    glass.lineWidth = thick
    glass.beginPath()
    const first = Math.round(height / 2 / pitch) * pitch - Math.ceil((height * 0.8) / pitch) * pitch + thick / 2
    for (let y = first; y < height * 1.3; y += pitch) {
      for (let step = 0; step <= SCAN_POINTS; step++) {
        const [x, bentY] = bend(g, -width * 0.6 + (width * 2.2 * step) / SCAN_POINTS, y, RIM_BULGE)
        if (step) glass.lineTo(x, bentY)
        else glass.moveTo(x, bentY)
      }
    }
    glass.stroke()
  }
  const paintRimLayer = () => {
    const rim = size(canvas, scale)
    // The black, band by band, added together ('lighter' sums exactly).
    // Only the crisp band needs the screen's full sharpness; the blurred bands
    // and the halo are soft anyway, so they are painted at half size (a quarter
    // of the pixels to blur) and smoothed back up.
    const soft = Math.min(rimScale, 0.5)
    for (const [share, stops] of RIM_BANDS) {
      const [layer, context] = sheet(share ? soft : rimScale)
      // (Canvas blur radii are in the sheet's own px, so scaled with it.)
      blurred(context, most * share * soft)
      context.fillStyle = '#000'
      context.fill(black, 'evenodd')
      weigh(context, stops)
      rim.globalCompositeOperation = 'lighter'
      rim.drawImage(layer, 0, 0, width, height)
    }
    // The colour split along the edge: red out into the black, blue in over the page.
    const [halo, context] = sheet(soft)
    blurred(context, most * soft)
    context.lineWidth = stroke
    for (const [k, colour] of [[1.004, 'rgba(255,40,70,0.32)'], [0.994, 'rgba(0,150,255,0.5)']]) {
      context.save()
      context.translate(width / 2, height / 2)
      context.scale(k, k)
      context.translate(-width / 2, -height / 2)
      context.strokeStyle = colour
      context.stroke(window_)
      context.restore()
    }
    weigh(context, HALO_STOPS)
    rim.globalCompositeOperation = 'source-over'
    rim.drawImage(halo, 0, 0, width, height)

    rim.globalCompositeOperation = 'destination-over'
    rim.drawImage(under, 0, 0, width, height)
    rim.globalCompositeOperation = 'source-over'
  }
  return [paintTexture, paintRimLayer]
}

/**
 * The camera: the page scrolls under a glass that fills the screen. Blocks
 * bend towards its rim, soften and split into colour there, and a black rim
 * whose sides bow out like a curved CRT rings the screen, crisp nearest the
 * middle and softer towards the corners. The screen behind the page takes
 * the colour of the section in the middle. `hud` sits on top, `overlay` (a
 * panel over the page) under the same glass.
 *
 * In `mode` 'board' the page is a plane of clusters ([data-cluster-key]) that
 * a free-roam camera moves (src/board); `cameraRef` receives its controls and
 * `onNearest(index, cluster)` hears which cluster is in the middle.
 */
export function Lens({ children, hud, overlay, viewOpen = false, mode = 'page', cameraRef, onNearest }) {
  const root = useRef(null)
  const glass = useRef(null)
  const warp = useRef(null)
  const [screen, setScreen] = useState('grey')
  const rim = useRef(null)
  const page = useRef(null)
  const fields = useRef(null)
  const pictures = useRef(null)
  const view = useRef(null)
  // The glass never scrolls: on the board it is a fixed window with its
  // overflow clipped, and a browser bringing something into view (a focus,
  // a find-in-page) would otherwise slide everything, overlays included,
  // off its place. The camera does the moving.
  useEffect(() => {
    const el = view.current
    const pin = () => {
      if (el.scrollTop || el.scrollLeft) {
        el.scrollTop = 0
        el.scrollLeft = 0
      }
    }
    el.addEventListener('scroll', pin, { passive: true })
    return () => el.removeEventListener('scroll', pin)
  }, [])
  const [outline, setOutline] = useState('')
  const nearestRef = useRef(onNearest)
  useEffect(() => { nearestRef.current = onNearest })
  const reducedMotion = useReducedMotion()
  const quality = useQuality()
  // The curved pictures and hairlines (warp.js, pictures.js): the curve is
  // the design, so every tier and both modes have it (not reduced motion).
  const curves = !reducedMotion

  // A view open: the board's camera stops leaning (camera.js reads this
  // instead of looking for the view every frame).
  useEffect(() => {
    document.documentElement.toggleAttribute('data-view', viewOpen)
    return () => document.documentElement.removeAttribute('data-view')
  }, [viewOpen])

  // Keep timing frames while the board moves (quality.js: frameWindows). On
  // the full tier, clearly slow windows in a row drop the device to lite (no
  // idle animation, canvases at 1 device pixel per CSS pixel); on lite, a
  // long enough run of fast windows brings it back (longer after each drop).
  useEffect(() => {
    if (mode !== 'board' || reducedMotion) return undefined
    const full = quality === 'full'
    if (!full && !canRecover()) return undefined
    const windows = frameWindows({
      size: LITE_WINDOW,
      slowMs: LITE_SLOW_MS,
      slowWindows: LITE_SLOW_WINDOWS,
      fastMs: full ? undefined : LITE_FAST_MS,
      drops: liteDrops,
      onSlow: full ? goLite : undefined,
      onFast: full ? undefined : goFull,
    })
    const tick = () => windows.sample(performance.now(), Boolean(warp.current?.moving))
    gsap.ticker.add(tick)
    return () => {
      gsap.ticker.remove(tick)
      windows.stop()
    }
  }, [quality, mode, reducedMotion])

  // The rim's outline follows the screen size.
  useEffect(() => {
    // Each step of the paint runs at a quiet moment of its own, so the first
    // paint never holds up the page's first frames.
    const idle = callback => (window.requestIdleCallback ? window.requestIdleCallback(callback, { timeout: 300 }) : window.setTimeout(callback, 30))
    let pending = 0
    const draw = () => {
      const width = window.innerWidth
      const height = window.innerHeight
      const d = rimPath(width, height)
      // What the glass hides of the flat page along each side, for layouts
      // that fill the screen (the full-screen views): --glass-top/right/bottom/left.
      const inset = glassInsets(width, height)
      for (const side of ['top', 'right', 'bottom', 'left']) document.documentElement.style.setProperty(`--glass-${side}`, `${inset[side].toFixed(1)}px`)
      const steps = paintRim(rim.current, width, height, d)
      const run = () => {
        steps.shift()()
        if (steps.length) pending = idle(run)
        else {
          setOutline(d)
          // (The boot screen's stand-in rim can step aside now.)
          window.dispatchEvent(new Event('rim:painted'))
        }
      }
      pending = idle(run)
    }
    draw()
    // Painting the rim takes a few full-screen blurs; wait for the resize to settle.
    let timer = 0
    const later = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(draw, 150)
    }
    window.addEventListener('resize', later)
    return () => {
      window.clearTimeout(timer)
      if (window.cancelIdleCallback) window.cancelIdleCallback(pending)
      window.clearTimeout(pending)
      window.removeEventListener('resize', later)
    }
  }, [])

  useEffect(() => {
    warp.current = createWarp({ root: root.current, glass: glass.current, fields: fields.current, pictures: pictures.current })
    return () => warp.current.destroy()
  }, [])
  useEffect(() => { warp.current.setEnabled(!reducedMotion) }, [reducedMotion])
  useEffect(() => { warp.current.setCurves(curves) }, [curves])

  // Board mode: the camera, and the cluster in the middle sets the screen
  // colour. Zoomed out (or in the overview) the glass goes dark between the
  // colour fields.
  useEffect(() => {
    if (mode !== 'board') return undefined
    let overview = false
    let far = false
    let current = null
    const paint = () => setScreen(overview || far ? 'night' : current?.dataset.screen ?? 'grey')
    const camera = createBoardCamera({
      world: page.current,
      onNearest(index, cluster) {
        current = cluster
        paint()
        nearestRef.current?.(index, cluster)
      },
      onOverview(open) {
        overview = open
        paint()
      },
      onZoom(isFar) {
        far = isFar
        paint()
      },
      // The clusters moved: the lens measures its blocks again.
      onLayout() {
        warp.current?.invalidate()
      },
    })
    if (cameraRef) cameraRef.current = camera
    warp.current.invalidate()
    return () => {
      camera.destroy()
      if (cameraRef) cameraRef.current = null
      warp.current?.invalidate()
    }
  }, [mode, cameraRef])

  // Page mode: the section crossing the middle of the glass sets the screen colour.
  useEffect(() => {
    if (mode !== 'page') return undefined
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setScreen(entry.target.dataset.screen)
    }, { rootMargin: '-50% 0px -50% 0px' })
    for (const section of root.current.querySelectorAll('[data-screen]')) observer.observe(section)
    return () => observer.disconnect()
  }, [mode])

  return (
    <div ref={root} className="lens" data-screen={screen} data-mode={mode}>
      {/* Everything behind the glass. */}
      <div ref={view} className="lens__view">
        {/* The open screen's flat colour: only where the GL surface can't draw. */}
        <div className="lens__screen" aria-hidden="true" />
        {/* The glass's GL layer: the open screen, the sections' colour fields
            and their textures (surface.js), then the board's pictures
            (pictures.js), all curved with the glass. */}
        <canvas ref={pictures} className="lens__pictures" aria-hidden="true" />
        {/* The curved hairlines (warp.js). */}
        <svg ref={fields} className="lens__fields" aria-hidden="true" />
        <div ref={page} className="page" data-lens-frame="">{children}</div>
        {overlay}
        <Cursor />
      </div>
      <canvas ref={rim} className="lens__rim" aria-hidden="true" data-window={outline} />
      <div ref={glass} className="lens__glass" aria-hidden="true" />
      {hud}
    </div>
  )
}
