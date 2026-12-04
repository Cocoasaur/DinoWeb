// The scrolling page's stand-in for the board camera (camera.js), for
// phones and tablets: opening something (a project, a certificate, a
// document) zooms the whole picture in on it until it nearly fills the
// glass, as the board does, and release() zooms back out. Same interface
// as the camera's focusOn/release, so App opens things the same way on
// every screen.
//
// The page is scaled and shifted about its top left corner, and says how
// much in `page.lensScale`, so the lens bends everything on it at its
// zoomed size and place (warp.js: zoomOf).
import { gsap } from '../motion/gsap'
import { flatRect, glassInsets } from '../lens/warp'

// As far as the board's camera zooms in on something opening (camera.js).
const FOCUS_ZOOM = 2.6
// …and how much of the glass the thing fills. On a phone a link or a card
// can already span the screen: it still zooms in at least this much, so
// opening always reads as diving into the screen.
const FILL = 0.92
const MIN_ZOOM = 1.6

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))

/** The page, with the scale the lens reads to bend it at its zoomed size (warp.js: zoomOf). */
export type ZoomedPage = HTMLElement & { lensScale?: number }

export interface PageZoom {
  focusOn(el: Element | null | undefined, options?: { duration?: number }): void
  release(options?: { duration?: number }): void
  destroy(): void
}

export function createPageZoom({ page }: { page: ZoomedPage }): PageZoom {
  const now = { z: 1, x: 0, y: 0 }
  let tween: gsap.core.Tween | null = null

  const apply = () => {
    if (now.z === 1 && !now.x && !now.y) {
      page.style.removeProperty('transform')
      page.style.removeProperty('transform-origin')
      delete page.lensScale
      return
    }
    page.style.transformOrigin = '0 0'
    page.style.transform = `translate(${now.x.toFixed(2)}px, ${now.y.toFixed(2)}px) scale(${now.z.toFixed(4)})`
    page.lensScale = now.z
  }

  function focusOn(el: Element | null | undefined, { duration = 0.75 }: { duration?: number } = {}) {
    if (!el?.isConnected) return
    tween?.kill()
    // (Measured flat and unzoomed.)
    Object.assign(now, { z: 1, x: 0, y: 0 })
    apply()
    // (A link can name the words to zoom in on, `data-zoom-on`: the
    // document links' names, not their whole row with its page count.)
    const spot = el.querySelector('[data-zoom-on]') ?? el
    const box = flatRect(spot) ?? spot.getBoundingClientRect()
    if (!box.width || !box.height) return
    const W = window.innerWidth
    const H = window.innerHeight
    const inset = glassInsets(W, H)
    const z = clamp(Math.min(((W - inset.left - inset.right) * FILL) / box.width, ((H - inset.top - inset.bottom) * FILL) / box.height), MIN_ZOOM, FOCUS_ZOOM)
    const at = page.getBoundingClientRect()
    // Its middle, in the page's own px, lands in the middle of the glass.
    const cx = box.left + box.width / 2 - at.left
    const cy = box.top + box.height / 2 - at.top
    const gx = (inset.left + W - inset.right) / 2
    const gy = (inset.top + H - inset.bottom) / 2
    tween = gsap.to(now, { z, x: gx - at.left - z * cx, y: gy - at.top - z * cy, duration, ease: 'power2.inOut', onUpdate: apply })
  }

  function release({ duration = 0.9 }: { duration?: number } = {}) {
    tween?.kill()
    if (!duration) {
      Object.assign(now, { z: 1, x: 0, y: 0 })
      apply()
      return
    }
    tween = gsap.to(now, { z: 1, x: 0, y: 0, duration, ease: 'power3.out', onUpdate: apply, onComplete: apply })
  }

  return {
    focusOn,
    release,
    destroy() {
      tween?.kill()
      Object.assign(now, { z: 1, x: 0, y: 0 })
      apply()
    },
  }
}
