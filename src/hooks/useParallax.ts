import { useEffect, type RefObject } from 'react'
import { gsap } from '../motion/gsap'

/**
 * Depth from the pointer: every element inside `ref` marked
 * data-depth="x y" drifts against the pointer by up to x and y px (smoothed),
 * written straight to its own `translate`. (Not as inherited custom
 * properties on the view: those restyle the whole view every frame the
 * pointer moves.) Off with reduced motion, on touch screens and below 768px.
 */
export function useParallax(ref: RefObject<HTMLElement | null>, { disabled = false }: { disabled?: boolean } = {}): void {
  useEffect(() => {
    const root = ref.current
    if (!root || disabled || !window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 768px)').matches) return undefined
    let layers: { el: HTMLElement; x: number; y: number }[] = []
    const collect = () => {
      layers = [...root.querySelectorAll<HTMLElement>('[data-depth]')].map(el => {
        const [x = 0, y = 0] = (el.dataset.depth ?? '').split(/\s+/).map(Number)
        return { el, x, y }
      })
    }
    collect()
    const lean = { x: 0, y: 0 }
    let written = ''
    const write = () => {
      const key = `${lean.x.toFixed(3)},${lean.y.toFixed(3)}`
      if (key === written) return
      written = key
      for (const { el, x, y } of layers) el.style.translate = `${(-lean.x * x).toFixed(2)}px ${(-lean.y * y).toFixed(2)}px`
    }
    const toX = gsap.quickTo(lean, 'x', { duration: 0.7, ease: 'power3.out', onUpdate: write })
    const toY = gsap.quickTo(lean, 'y', { duration: 0.7, ease: 'power3.out', onUpdate: write })
    const move = (event: PointerEvent) => {
      toX((event.clientX / window.innerWidth) * 2 - 1)
      toY((event.clientY / window.innerHeight) * 2 - 1)
    }
    // Layers that arrive later (a lightbox, a page loading in) join in.
    const arrivals = new MutationObserver(() => {
      collect()
      written = ''
      write()
    })
    arrivals.observe(root, { childList: true, subtree: true })
    window.addEventListener('pointermove', move, { passive: true })
    return () => {
      window.removeEventListener('pointermove', move)
      arrivals.disconnect()
      gsap.killTweensOf(lean)
      for (const { el } of layers) el.style.translate = ''
    }
  }, [ref, disabled])
}
