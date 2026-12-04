import { useSyncExternalStore } from 'react'

// How much the screen does: 'full', or 'lite' on a device that can't keep
// up. Lite is the same design, drawn cheaper: the dino stands still once it
// has assembled, and canvases draw at 1 device pixel per CSS pixel. The
// curve itself (pictures, hairlines, the views' pictures) is the design, so
// every tier keeps it. Written to <html data-quality>. A device that proves
// slow drops to lite; one that then runs fast for long enough comes back
// (frameWindows below), each time needing longer, so it never flip-flops.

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

const readNumber = key => {
  try { return Number(sessionStorage.getItem(key)) || 0 } catch { return 0 }
}
const writeNumber = (key, value) => {
  try { sessionStorage.setItem(key, String(value)) } catch { /* private mode */ }
}
export { readNumber as readSessionNumber, writeNumber as writeSessionNumber }

/**
 * Judges frame times in windows of `size` frames, counting only frames for
 * which `sample(now, active)` is told `active` (the board moving). A window
 * whose median is over `slowMs` is slow, under `fastMs` fast; `slowWindows`
 * slow ones in a row call `onSlow()`, and `recoverWindows × RECOVER_BACKOFF^drops()`
 * fast ones in a row call `onFast()`. Warm-ups (WARMUP_MS) and gaps
 * (GAP_MS) are never judged. Returns { sample, warm, stop }.
 */
export function frameWindows({ size, slowMs, slowWindows, fastMs, recoverWindows = RECOVER_WINDOWS, drops = () => 0, onSlow, onFast }) {
  let times = []
  let last = 0
  let slow = 0
  let fast = 0
  let warmUntil = 0
  const warm = () => {
    warmUntil = performance.now() + WARMUP_MS
    times = []
    last = 0
    slow = 0
    fast = 0
  }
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
        return
      }
      if (!active || !gap) return
      times.push(gap)
      if (times.length < size) return
      const sorted = times.sort((a, b) => a - b)
      const median = sorted[sorted.length >> 1]
      times = []
      if (median > slowMs) {
        slow++
        fast = 0
      } else if (fastMs !== undefined && median < fastMs) {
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
export function softwareRendering() {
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
let software = null
export const isSoftware = () => (software ??= softwareRendering())

// What the device says about itself: little memory, few cores, data saver.
function modest() {
  if (typeof navigator === 'undefined') return false
  const memory = navigator.deviceMemory
  const cores = navigator.hardwareConcurrency
  return (memory !== undefined && memory < 4) || (cores !== undefined && cores <= 2) || Boolean(navigator.connection?.saveData)
}

// A touch-only device (a phone or tablet): it scrolls the page, where the
// lighter tier keeps the scroll smooth (the curve stays on every tier).
function touchOnly() {
  return Boolean(window.matchMedia?.('(pointer: coarse)').matches && !window.matchMedia('(hover: hover)').matches)
}

// Lite because of what the device is, not how it ran: it never steps up.
const born = typeof window === 'undefined' ? false : modest() || touchOnly() || isSoftware()

function initial() {
  if (typeof window === 'undefined') return 'full'
  try {
    const kept = sessionStorage.getItem(KEY)
    if (kept === 'lite' || kept === 'full') return kept
  } catch { /* private mode */ }
  return born ? 'lite' : 'full'
}

let quality = initial()
// A tier set by hand for the session (sessionStorage 'lens-quality' = 'full'
// with no drops recorded, for checking the full tier on a software
// renderer) stays put. ('full' written back by a recovery is not a pin.)
const pinned = (() => { try { return sessionStorage.getItem(KEY) === 'full' && !sessionStorage.getItem(DROPS_KEY) } catch { return false } })()
const listeners = new Set()
if (typeof document !== 'undefined') document.documentElement.dataset.quality = quality

export function getQuality() {
  return quality
}

export const isLite = () => quality === 'lite'

/** How many times this session has dropped to lite. */
export const liteDrops = () => readNumber(DROPS_KEY)

/** Whether this device's lite can step back up (not a modest or software one, nor a pinned tier). */
export const canRecover = () => !born && !pinned

function set(next) {
  quality = next
  document.documentElement.dataset.quality = quality
  try { sessionStorage.setItem(KEY, quality) } catch { /* private mode */ }
  for (const listener of listeners) listener()
}

/** Drop to lite (the frame-rate watcher: slow while moving). */
export function goLite() {
  if (quality === 'lite' || pinned) return
  writeNumber(DROPS_KEY, liteDrops() + 1)
  set('lite')
}

/** Back to full (the frame-rate watcher: fast for long enough). */
export function goFull() {
  if (quality === 'full' || !canRecover()) return
  set('full')
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useQuality() {
  return useSyncExternalStore(subscribe, getQuality, () => 'full')
}

/** The device-pixel ratio a canvas should draw at, capped (1 on lite). */
export function canvasScale(cap = 1.5) {
  return quality === 'lite' ? 1 : Math.min(window.devicePixelRatio || 1, cap)
}

// The pictures (screenshots, certificates, the portrait) are drawn at the
// screen's own density up to this, on every tier: at canvasScale a phone
// (2.6 device px a CSS px, lite: 1) showed every picture blown up 2.6
// times, blurred. Only the pictures pay for it; the surface under them
// keeps its cheaper scale (warp.js paint).
export const PICTURE_DPR_CAP = 2

/** The device-pixel ratio the pictures draw at (no GPU: as cheap as the rest). */
export function pictureScale() {
  return isSoftware() ? canvasScale() : Math.max(canvasScale(), Math.min(window.devicePixelRatio || 1, PICTURE_DPR_CAP))
}
