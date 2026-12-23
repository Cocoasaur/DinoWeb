import { useSyncExternalStore } from 'react'

// How much the screen does: 'full', or 'lite' on a device that can't keep
// up. Lite is the same design, drawn cheaper: the dino stands still once it
// has assembled, and canvases draw at 1 device pixel per CSS pixel. The
// curve itself (pictures, hairlines, the views' pictures) is the design, so
// every tier keeps it. Written to <html data-quality>. A device that proves
// slow drops to lite; one that then runs fast for long enough comes back
// (frameWindows below), each time needing longer, so it never flip-flops.

export type Quality = 'full' | 'lite'

const KEY = 'lens-quality'
const DROPS_KEY = 'lens-quality-drops'

// ---- Frame-time windows (shared by the lite watcher and the GL steps) ----

// Nothing is judged for this long (ms) after the page starts, after the tab
// comes back into view, or after a dev hot update: those first frames are
// slow for reasons that say nothing about the device.
export const WARMUP_MS = 2500
// A frame gap longer than this (ms) means the page wasn't running (a hidden
// tab, a debugger pause, a reload): the window it falls in is thrown away.
export const GAP_MS = 250
// Fast windows in a row needed to step back up after the first drop...
export const RECOVER_WINDOWS = 6
// ...multiplied by this for every drop so far, so a device that keeps
// falling back waits longer each time.
export const RECOVER_BACKOFF = 2

// The screen's own frame time (ms): the limits below are written for 60 Hz,
// and a screen that only refreshes 30 times a second (a battery saver, a
// phone's low-power mode, a remote desktop) shows every frame at 33 ms
// however fast the device draws it. Judged against 60 Hz it dropped to lite,
// and to the coarsest surface, for nothing, and could never come back. It is
// read from the frames in which the board rests, when there is next to
// nothing to draw: the least median of the last REST_KEPT windows of
// REST_WINDOW such frames (the least: a device busy with something else
// rests slowly now and then, never faster than its screen).
const REST_WINDOW = 24
const REST_KEPT = 8
const ASSUMED_MS = 1000 / 60
// No screen is taken to be slower than this (30 Hz, and a little jitter):
// slower at rest than that is the device, not its screen.
const SLOWEST_SCREEN_MS = 36
// A frame this many times the screen's own is slow, however slow the screen...
const SLOW_OF_SCREEN = 1.4
// ...and one within this of it is as fast as it can be.
const FAST_OF_SCREEN = 1.08
let rests: number[] = []
/** The screen's frame time (ms), as far as it is known (60 Hz until it is). */
export function screenFrame(): number {
  const least = Math.min(...rests)
  return least <= SLOWEST_SCREEN_MS ? least : ASSUMED_MS
}
function noteRest(median: number): void {
  rests = [...rests, median].slice(-REST_KEPT)
}

const readNumber = (key: string): number => {
  try { return Number(sessionStorage.getItem(key)) || 0 } catch { return 0 }
}
const writeNumber = (key: string, value: number): void => {
  try { sessionStorage.setItem(key, String(value)) } catch { /* private mode */ }
}
export { readNumber as readSessionNumber, writeNumber as writeSessionNumber }

/**
 * Judges frame times in windows of `size` frames, counting only frames for
 * which `sample(now, active)` is told `active` (the board moving). A window
 * whose median is over `slowMs` is slow, under `fastMs` fast (both eased on a
 * screen slower than 60 Hz: screenFrame); `slowWindows` slow ones in a row
 * call `onSlow()`, and `recoverWindows × RECOVER_BACKOFF^drops()`
 * fast ones in a row call `onFast()`. Warm-ups (WARMUP_MS) and gaps
 * (GAP_MS) are never judged. Returns { sample, warm, stop }.
 */
interface WindowOptions {
  /** Frames a window. */
  size: number
  /** A window whose median frame is over this (ms) is slow… */
  slowMs: number
  /** …and this many slow ones in a row call onSlow. */
  slowWindows: number
  /** A window under this (ms) is fast. */
  fastMs?: number
  recoverWindows?: number
  /** Drops so far (each lengthens the wait before onFast). */
  drops?: () => number
  onSlow?: () => void
  onFast?: () => void
}

export interface FrameWindows {
  /** One frame at `now`; `active`: the board is moving (only those count). */
  sample(now: number, active: boolean): void
  /** Start a warm-up: nothing is judged for a moment. */
  warm(): void
  stop(): void
}

export function frameWindows({ size, slowMs, slowWindows, fastMs, recoverWindows = RECOVER_WINDOWS, drops = () => 0, onSlow, onFast }: WindowOptions): FrameWindows {
  let times: number[] = []
  let resting: number[] = []
  let last = 0
  let slow = 0
  let fast = 0
  let warmUntil = 0
  const warm = () => {
    warmUntil = performance.now() + WARMUP_MS
    times = []
    resting = []
    last = 0
    slow = 0
    fast = 0
  }
  const medianOf = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1]
  warm()
  const onVisibility = () => { if (!document.hidden) warm() }
  document.addEventListener('visibilitychange', onVisibility)
  // (Vite's hot updates stall a frame or two; never judge those.)
  const hot = import.meta.hot
  hot?.on('vite:afterUpdate', warm)
  return {
    warm,
    sample(now, active) {
      const gap = last ? now - last : 0
      last = now
      if (document.hidden || now < warmUntil) return
      if (gap > GAP_MS) {
        times = []
        resting = []
        return
      }
      if (!gap) return
      if (!active) {
        resting.push(gap)
        if (resting.length >= REST_WINDOW) {
          noteRest(medianOf(resting))
          resting = []
        }
        return
      }
      times.push(gap)
      if (times.length < size) return
      const median = medianOf(times)
      times = []
      const screen = screenFrame()
      if (median > Math.max(slowMs, screen * SLOW_OF_SCREEN)) {
        slow++
        fast = 0
      } else if (fastMs !== undefined && median < Math.max(fastMs, screen * FAST_OF_SCREEN)) {
        fast++
        slow = 0
      } else {
        slow = 0
        fast = 0
      }
      if (slow >= slowWindows) {
        slow = 0
        onSlow?.()
      } else if (onFast && fast >= recoverWindows * RECOVER_BACKOFF ** drops()) {
        fast = 0
        onFast()
      }
    },
    stop() {
      document.removeEventListener('visibilitychange', onVisibility)
      hot?.off?.('vite:afterUpdate', warm)
    },
  }
}

// ---- The tier ----

// Whether the browser draws in software (no GPU).
export function softwareRendering(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl')
    if (!gl) return true
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(renderer))
  } catch {
    return false
  }
}

// (Asked once: it makes and drops a WebGL context.)
let software: boolean | null = null
export const isSoftware = (): boolean => (software ??= softwareRendering())

// What the device says about itself: little memory, few cores, data saver.
function modest(): boolean {
  if (typeof navigator === 'undefined') return false
  // (Not in every browser, nor in TypeScript's DOM types.)
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  const memory = device.deviceMemory
  const cores = navigator.hardwareConcurrency
  return (memory !== undefined && memory < 4) || (cores !== undefined && cores <= 2) || Boolean(device.connection?.saveData)
}

// A touch-only device (a phone or tablet): the lighter tier keeps its board
// smooth under a finger (the curve stays on every tier).
export function touchOnly(): boolean {
  return Boolean(window.matchMedia?.('(pointer: coarse)').matches && !window.matchMedia('(hover: hover)').matches)
}

// Lite because of what the device is, not how it ran: it never steps up.
const born = typeof window === 'undefined' ? false : modest() || touchOnly() || isSoftware()

function initial(): Quality {
  if (typeof window === 'undefined') return 'full'
  try {
    const kept = sessionStorage.getItem(KEY)
    if (kept === 'lite' || kept === 'full') return kept
  } catch { /* private mode */ }
  return born ? 'lite' : 'full'
}

let quality: Quality = initial()
// A tier set by hand for the session (sessionStorage 'lens-quality' = 'full'
// with no drops recorded, for checking the full tier on a software
// renderer) stays put. ('full' written back by a recovery is not a pin.)
const pinned = (() => { try { return sessionStorage.getItem(KEY) === 'full' && !sessionStorage.getItem(DROPS_KEY) } catch { return false } })()
const listeners = new Set<() => void>()
if (typeof document !== 'undefined') document.documentElement.dataset.quality = quality

export function getQuality(): Quality {
  return quality
}

export const isLite = (): boolean => quality === 'lite'

/** How many times this session has dropped to lite. */
export const liteDrops = (): number => readNumber(DROPS_KEY)

/** Whether this device's lite can step back up (not a modest or software one, nor a pinned tier). */
export const canRecover = (): boolean => !born && !pinned

function set(next: Quality): void {
  quality = next
  document.documentElement.dataset.quality = quality
  try { sessionStorage.setItem(KEY, quality) } catch { /* private mode */ }
  for (const listener of listeners) listener()
}

/** Drop to lite (the frame-rate watcher: slow while moving). */
export function goLite(): void {
  if (quality === 'lite' || pinned) return
  writeNumber(DROPS_KEY, liteDrops() + 1)
  set('lite')
}

/** Back to full (the frame-rate watcher: fast for long enough). */
export function goFull(): void {
  if (quality === 'full' || !canRecover()) return
  set('full')
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useQuality(): Quality {
  return useSyncExternalStore(subscribe, getQuality, (): Quality => 'full')
}

/** The device-pixel ratio a canvas should draw at, capped (1 on lite). */
export function canvasScale(cap = 1.5): number {
  return quality === 'lite' ? 1 : Math.min(window.devicePixelRatio || 1, cap)
}

// The pictures (screenshots, certificates, the portrait) are drawn at the
// screen's own density up to this, on every tier: at canvasScale a phone
// (2.6 device px a CSS px, lite: 1) showed every picture blown up 2.6
// times, blurred. Only the pictures pay for it; the surface under them
// keeps its cheaper scale (warp.ts paint).
export const PICTURE_DPR_CAP = 2

/** The device-pixel ratio the pictures draw at (no GPU: as cheap as the rest). */
export function pictureScale(): number {
  return isSoftware() ? canvasScale() : Math.max(canvasScale(), Math.min(window.devicePixelRatio || 1, PICTURE_DPR_CAP))
}

// The surface's share of the pictures' density, at the least. On a phone the
// lite tier's 1 stretched over a 2x canvas blurred the screen's small marks
// (the triangles, the leaves); at three quarters they read as sharp, for a
// little over half the shading of the full density.
const SURFACE_SHARE = 0.75

/** The device-pixel ratio the surface (the screen's colours and marks) draws at. */
export function surfaceScale(): number {
  return isSoftware() ? canvasScale() : Math.max(canvasScale(), pictureScale() * SURFACE_SHARE)
}
