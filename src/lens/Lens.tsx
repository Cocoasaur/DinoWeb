import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { createPageZoom, type ZoomedPage } from '../board/pageZoom'
import { createWarp, lensGeometry, bend, glassInsets, VIGNETTE, CURVATURE, type Frame, type Warp } from './warp'
import { rimOutline, RIM_BULGE, EDGE_FRINGE, EDGE_FRINGE_MAX_PX, EDGE_FRINGE_ALPHA } from './glass'
import { canRecover, frameWindows, goFull, goLite, liteDrops, useQuality } from './quality'
import { gsap } from '../motion/gsap'
import { createBoardCamera, type BoardCamera } from '../board/camera'
import type { Mode } from '../board/useMode'
import { Cursor } from '../ui/Cursor'
import { Signposts, type SignpostsHandle } from '../ui/Signposts'
import '../board/board.css'
import './lens.css'

// ntch's vignette curve (darkness = strength · smoothstep(edge, 2, r²), r² = 2
// at the corners) as [share of the half-diagonal, darkness] stops, at a share
// of its strength: a light page darkens much more visibly than ntch's
// near-black one. (0.32 darkened the text near the sides enough to read as
// soft; 0.24 keeps the falloff.)
const SHARE = 0.24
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
// and enough fast ones in a row (quality.ts: RECOVER_WINDOWS, backed off per
// drop) bring the full tier back.
const LITE_WINDOW = 45
const LITE_SLOW_MS = 28
const LITE_SLOW_WINDOWS = 2
const LITE_FAST_MS = 18

// CRT scanlines: a faint dark line every few px, bowed with the glass, over
// everything (text included: at 0.11 they made every line of text read
// soft at a 1.67 pixel ratio). SCAN_STEP is the pitch in CSS px; it is drawn
// at SCAN_STEP_DEVICE whole device pixels (3 at 1×, 5 at 1.67×), so every
// line lands the same way and no moiré beats through; each line is
// SCAN_WIDTH_DEVICE device pixels thick. SCAN_BOW: how much they bow with
// the glass (RIM_BULGE, as the rim; 0: straight, each line on one pixel row).
const SCAN_STEP = 3
const SCAN_WIDTH_DEVICE = 1
const SCAN_ALPHA = 0.06
const SCAN_BOW = RIM_BULGE
const SCAN_POINTS = 14 // per line: enough for a smooth bow
/** The scanlines' pitch in whole device pixels at pixel ratio `scale`. */
const SCAN_STEP_DEVICE = (scale: number): number => Math.max(1, Math.round(SCAN_STEP * scale))

/**
 * The glass window inside the rim, as an SVG path for a `width` × `height`
 * screen (glass.js: rimOutline, the bowed CRT outline the colour fringe's
 * band is measured from too).
 */
function rimPath(width: number, height: number): string {
  return `M${rimOutline(width, height).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}Z`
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
const RIM_BANDS: [number, number[][]][] = [
  // [share of the most blur, weight stops as [d, weight]]
  [0, [[0, 1], [0.56, 1], [0.74, 0], [1, 0]]],
  [0.5, [[0, 0], [0.56, 0], [0.74, 1], [0.84, 1], [0.97, 0], [1, 0]]],
  [1, [[0, 0], [0.84, 0], [0.97, 1], [1, 1]]],
]
// The colour split itself: faint near the middle, full in the corners.
const HALO_STOPS: number[][] = [[0, 0.2], [0.5, 0.2], [0.92, 1], [1, 1]]
// Its two strokes sit EDGE_FRINGE_MAX_PX either side of the edge (glass.js),
// as the band's own fringe does there, each at this share of
// EDGE_FRINGE_ALPHA: blue out over the black, red in over the page.
const HALO_BLUE = 0.6
const HALO_RED = 0.4
// Off for now, with the colour fringe (glass.js EDGE_FRINGE).
const RIM_HALO = EDGE_FRINGE

// Whether this browser blurs on a canvas (older Safari doesn't).
let canvasBlur: boolean | null = null
function hasCanvasBlur(): boolean {
  if (canvasBlur === null) {
    const context = document.createElement('canvas').getContext('2d')!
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
function paintRim(canvas: HTMLCanvasElement, width: number, height: number, d: string): (() => void)[] {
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

  const size = (target: HTMLCanvasElement, at: number): CanvasRenderingContext2D => {
    target.width = Math.max(1, Math.round(width * at))
    target.height = Math.max(1, Math.round(height * at))
    const context = target.getContext('2d')!
    context.setTransform(at, 0, 0, at, 0, 0)
    return context
  }
  const sheet = (at = rimScale): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const layer = document.createElement('canvas')
    return [layer, size(layer, at)]
  }
  // Keep only `stops` of what is on `context`, by distance from the middle.
  const weigh = (context: CanvasRenderingContext2D, stops: number[][]) => {
    const gradient = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, reach)
    for (const [at, weight] of stops) gradient.addColorStop(at, `rgba(0,0,0,${weight})`)
    context.filter = 'none'
    context.globalCompositeOperation = 'destination-in'
    context.fillStyle = gradient
    context.fillRect(-pad, -pad, width + pad * 2, height + pad * 2)
  }
  const blurred = (context: CanvasRenderingContext2D, amount: number) => { if (blurs) context.filter = amount > 0.3 ? `blur(${amount.toFixed(2)}px)` : 'none' }

  // Painted in two steps, each its own short task, so neither holds up a
  // frame for long: the texture first, then the rim (which also puts the
  // texture under it on the canvas).
  let under: HTMLCanvasElement | null = null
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
    const pitch = SCAN_STEP_DEVICE(scale) / scale
    const thick = SCAN_WIDTH_DEVICE / scale
    glass.lineWidth = thick
    glass.beginPath()
    const first = Math.round(height / 2 / pitch) * pitch - Math.ceil((height * 0.8) / pitch) * pitch + thick / 2
    for (let y = first; y < height * 1.3; y += pitch) {
      for (let step = 0; step <= SCAN_POINTS; step++) {
        const [x, bentY] = SCAN_BOW ? bend(g, -width * 0.6 + (width * 2.2 * step) / SCAN_POINTS, y, SCAN_BOW) : [-width * 0.6 + (width * 2.2 * step) / SCAN_POINTS, y]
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
    // The colour split along the edge, the same way round as the colour
    // fringe on everything inside (glass.js): blue out into the black, red
    // in over the page.
    if (RIM_HALO) {
      const [halo, context] = sheet(soft)
      blurred(context, most * soft)
      context.lineWidth = stroke
      const kx = EDGE_FRINGE_MAX_PX / (width / 2)
      const ky = EDGE_FRINGE_MAX_PX / (height / 2)
      for (const [k, colour] of [[1, `rgba(0,150,255,${(EDGE_FRINGE_ALPHA * HALO_BLUE).toFixed(3)})`], [-1, `rgba(255,40,70,${(EDGE_FRINGE_ALPHA * HALO_RED).toFixed(3)})`]] as [number, string][]) {
        context.save()
        context.translate(width / 2, height / 2)
        context.scale(1 + k * kx, 1 + k * ky)
        context.translate(-width / 2, -height / 2)
        context.strokeStyle = colour
        context.stroke(window_)
        context.restore()
      }
      weigh(context, HALO_STOPS)
      rim.globalCompositeOperation = 'source-over'
      rim.drawImage(halo, 0, 0, width, height)
    }

    rim.globalCompositeOperation = 'destination-over'
    if (under) rim.drawImage(under, 0, 0, width, height)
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
interface LensProps {
  children?: ReactNode
  hud?: ReactNode
  overlay?: ReactNode
  viewOpen?: boolean
  mode?: Mode
  layout?: Mode
  cameraRef?: RefObject<LensCamera | null>
  onNearest?: (index: number, cluster: HTMLElement) => void
}

/** What `cameraRef` receives: the board's camera, or the page's zoom (phones). */
export interface LensCamera {
  /** Zoom in on `el` and hold still until release(). */
  focusOn(el: Element, options?: { duration?: number }): void
  release(options?: { duration?: number }): void
  /** Focus back to `el` once the camera has come back to it (the board's only). */
  handBack?(el: Element | null): void
}

export function Lens({ children, hud, overlay, viewOpen = false, mode = 'page', layout = mode, cameraRef, onNearest }: LensProps) {
  const root = useRef<HTMLDivElement>(null)
  const glass = useRef<HTMLDivElement>(null)
  const warp = useRef<Warp | null>(null)
  const [screen, setScreen] = useState('grey')
  const rim = useRef<HTMLCanvasElement>(null)
  const rimView = useRef<HTMLImageElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const fields = useRef<SVGSVGElement>(null)
  const pictures = useRef<HTMLCanvasElement>(null)
  const view = useRef<HTMLDivElement>(null)
  // The board's camera, and the signposts it tells where it rests.
  const board = useRef<BoardCamera | null>(null)
  const signposts = useRef<SignpostsHandle>(null)
  // On the board the glass never scrolls: it is a fixed window with its
  // overflow clipped, and a browser bringing something into view (a focus,
  // a find-in-page) would otherwise slide everything, overlays included,
  // off its place. The camera does the moving. (On the page the view is
  // what scrolls, instead of the document: lens.css.)
  useEffect(() => {
    const el = view.current
    if (mode !== 'board') {
      const html = document.documentElement
      html.setAttribute('data-page', '')
      return () => html.removeAttribute('data-page')
    }
    if (!el) return undefined
    const pin = () => {
      if (el.scrollTop || el.scrollLeft) {
        el.scrollTop = 0
        el.scrollLeft = 0
      }
    }
    pin()
    el.addEventListener('scroll', pin, { passive: true })
    return () => el.removeEventListener('scroll', pin)
  }, [mode])
  const [outline, setOutline] = useState('')
  const nearestRef = useRef(onNearest)
  useEffect(() => { nearestRef.current = onNearest })
  const reducedMotion = useReducedMotion()
  const quality = useQuality()
  // The curved pictures and hairlines (warp.ts, pictures.ts): the curve is
  // the design, so every tier and both modes have it (not reduced motion).
  const curves = !reducedMotion

  // A view open: the board's camera stops leaning (camera.ts reads this
  // instead of looking for the view every frame).
  useEffect(() => {
    document.documentElement.toggleAttribute('data-view', viewOpen)
    return () => document.documentElement.removeAttribute('data-view')
  }, [viewOpen])

  // Keep timing frames while the board moves (quality.ts: frameWindows). On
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

  // The glass is as tall as what is on screen (lens.css: --view-h): on a
  // phone that changes whenever the address bar slides in or out, and the
  // glass follows within the frame.
  useLayoutEffect(() => {
    // (Written at once, a write only: the lens reads the glass's new size
    // on its next frame.)
    const html = document.documentElement
    const apply = () => {
      const height = `${window.innerHeight}px`
      if (html.style.getPropertyValue('--view-h') !== height) html.style.setProperty('--view-h', height)
    }
    apply()
    window.addEventListener('resize', apply)
    window.visualViewport?.addEventListener('resize', apply)
    return () => {
      window.removeEventListener('resize', apply)
      window.visualViewport?.removeEventListener('resize', apply)
    }
  }, [])

  // The rim's outline follows the screen size.
  useEffect(() => {
    // Each step of the paint runs at a quiet moment of its own, so the first
    // paint never holds up the page's first frames.
    const idle = (callback: () => void): number => (window.requestIdleCallback ? window.requestIdleCallback(callback, { timeout: 300 }) : window.setTimeout(callback, 30))
    let pending = 0
    // Each size's painted rim, kept: a phone's address bar switches between
    // two heights all the time, and each is painted once (a few full-screen
    // blurs), then only swapped in.
    const painted = new Map<string, string>()
    // The size the insets were last written for.
    let insetFor: { width: number; height: number } | null = null
    const draw = () => {
      const width = window.innerWidth
      const height = window.innerHeight
      const d = rimPath(width, height)
      // What the glass hides of the flat page along each side, for layouts
      // that fill the screen (the full-screen views): --glass-top/right/bottom/left.
      // (Not again for the address bar's few dozen pixels: they move the
      // insets by a pixel or two, and writing them lays the whole page out
      // again, in the middle of a scroll.)
      if (!insetFor || insetFor.width !== width || Math.abs(height - insetFor.height) > insetFor.height * 0.25) {
        insetFor = { width, height }
        const inset = glassInsets(width, height)
        for (const side of ['top', 'right', 'bottom', 'left'] as const) document.documentElement.style.setProperty(`--glass-${side}`, `${inset[side].toFixed(1)}px`)
      }
      if (window.cancelIdleCallback) window.cancelIdleCallback(pending)
      window.clearTimeout(pending)
      const key = `${width}x${height}`
      const known = painted.get(key)
      if (known) {
        swapIn(known, d)
        return
      }
      if (!rim.current) return
      const steps = paintRim(rim.current, width, height, d)
      const run = () => {
        steps.shift()?.()
        if (steps.length) pending = idle(run)
        else show(d, key)
      }
      pending = idle(run)
    }
    // The painted rim is shown as a still image, not as the canvas itself:
    // a canvas this size was produced again for every frame the page
    // scrolled (half the main thread's work on a tablet), an image never
    // is. (The canvas stays, hidden, as the paint's source.)
    let shown = 0
    const done = (d: string) => {
      setOutline(d)
      // (The boot screen's stand-in rim can step aside now.)
      window.dispatchEvent(new Event('rim:painted'))
    }
    const swapIn = (url: string, d: string) => {
      const img = rimView.current
      const ticket = ++shown
      if (!img) return done(d)
      img.src = url
      const swap = () => {
        if (ticket !== shown) return
        rim.current?.setAttribute('data-imaged', '')
        done(d)
      }
      img.decode().then(swap, swap)
    }
    const show = (d: string, key: string) => {
      const canvas = rim.current
      if (!canvas || !rimView.current || !canvas.toBlob) {
        done(d)
        return
      }
      const ticket = shown
      canvas.toBlob(blob => {
        if (ticket !== shown || !blob) return
        const url = URL.createObjectURL(blob)
        painted.set(key, url)
        // (Kept either way; shown only if the screen is still this size.)
        if (key === `${window.innerWidth}x${window.innerHeight}`) swapIn(url, d)
      })
    }
    draw()
    // Painting the rim takes a few full-screen blurs; wait for the resize to
    // settle. (A size painted before is swapped in at once.)
    let timer = 0
    const later = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(draw, painted.has(`${window.innerWidth}x${window.innerHeight}`) ? 0 : 150)
    }
    window.addEventListener('resize', later)
    return () => {
      window.clearTimeout(timer)
      if (window.cancelIdleCallback) window.cancelIdleCallback(pending)
      window.clearTimeout(pending)
      window.removeEventListener('resize', later)
      shown++
      for (const url of painted.values()) URL.revokeObjectURL(url)
    }
  }, [])

  useEffect(() => {
    warp.current = createWarp({ root: root.current!, glass: glass.current!, fields: fields.current, pictures: pictures.current })
    return () => warp.current?.destroy()
  }, [])
  useEffect(() => { warp.current?.setEnabled(!reducedMotion) }, [reducedMotion])
  useEffect(() => { warp.current?.setCurves(curves) }, [curves])

  // Board mode: the camera, and the cluster in the middle sets the screen
  // colour. Zoomed out (or in the overview) the glass goes dark between the
  // colour fields.
  useEffect(() => {
    if (mode !== 'board') return undefined
    let overview = false
    let far = false
    let current: HTMLElement | null = null
    const paint = () => setScreen(overview || far ? 'night' : current?.dataset.screen ?? 'grey')
    const camera = createBoardCamera({
      world: page.current as Frame,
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
      // Moving or at rest, breathed out or not: the signposts learn what lies
      // beyond the screen's sides.
      onAround(around, still, out) {
        signposts.current?.show(around, still, out)
      },
    })
    board.current = camera
    if (cameraRef) cameraRef.current = camera
    warp.current?.invalidate()
    return () => {
      camera.destroy()
      board.current = null
      if (cameraRef) cameraRef.current = null
      warp.current?.invalidate()
    }
  }, [mode, cameraRef])

  // Page mode: no camera to fly, but opening something still zooms the
  // picture in on it and back out (pageZoom.ts), as on the board.
  useEffect(() => {
    if (mode !== 'page' || !cameraRef) return undefined
    const zoom = createPageZoom({ page: page.current as ZoomedPage })
    cameraRef.current = zoom
    return () => {
      zoom.destroy()
      if (cameraRef.current === zoom) cameraRef.current = null
    }
  }, [mode, cameraRef])

  // Page mode: the section crossing the middle of the glass sets the screen
  // colour. The sections arrive one by one after the first render (App.tsx),
  // so each is watched as it arrives; only the page's own (a view opening
  // carries a data-screen too, and would leave its colour behind it).
  useEffect(() => {
    if (mode !== 'page') return undefined
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setScreen((entry.target as HTMLElement).dataset.screen!)
    }, { rootMargin: '-50% 0px -50% 0px' })
    const host = page.current!
    const watched = new WeakSet<Element>()
    const watch = () => {
      for (const section of host.querySelectorAll('[data-screen]')) {
        if (watched.has(section)) continue
        watched.add(section)
        observer.observe(section)
      }
    }
    watch()
    // (Only for a section arriving, not for text splitting into pieces.)
    const arrives = (node: Node) => node instanceof Element && (node.hasAttribute('data-screen') || Boolean(node.querySelector('[data-screen]')))
    const arrivals = new MutationObserver(records => {
      if (records.some(record => [...record.addedNodes].some(arrives))) watch()
    })
    arrivals.observe(host, { childList: true, subtree: true })
    return () => {
      arrivals.disconnect()
      observer.disconnect()
    }
  }, [mode])

  return (
    <div ref={root} className="lens" data-screen={screen} data-mode={mode} data-layout={layout}>
      {/* Everything behind the glass. */}
      <div ref={view} className="lens__view">
        {/* The open screen's flat colour: only where the GL surface can't draw. */}
        <div className="lens__screen" aria-hidden="true" />
        {/* The glass's GL layer: the open screen, the sections' colour fields
            and their textures (surface.ts), then the board's pictures
            (pictures.ts), all curved with the glass. */}
        <canvas ref={pictures} className="lens__pictures" aria-hidden="true" />
        {/* The curved hairlines (warp.ts). */}
        <svg ref={fields} className="lens__fields" aria-hidden="true" />
        <div ref={page} className="page" data-lens-frame="">{children}</div>
        {/* On the board: what lies beyond the screen's sides, on demand
            (Signposts.tsx). Under the views, the rim and the scanlines. */}
        {mode === 'board' && <Signposts ref={signposts} hidden={viewOpen} onGo={(el, at) => board.current?.flyToElement(el, { busy: true, at })} />}
        {overlay}
        <Cursor />
      </div>
      <canvas ref={rim} className="lens__rim" aria-hidden="true" data-window={outline} />
      <img ref={rimView} className="lens__rim-view" alt="" aria-hidden="true" decoding="async" />
      <div ref={glass} className="lens__glass" aria-hidden="true" />
      {hud}
    </div>
  )
}
