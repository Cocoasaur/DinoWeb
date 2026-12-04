import { useImperativeHandle, useRef, type Ref } from 'react'
import { gsap } from '../motion/gsap'

const W = 192
const H = 120

/**
 * A layer of CRT static (snow). Idle it draws nothing; burst(seconds, peak)
 * flashes it up and lets it fade, animating the noise only meanwhile.
 */
/** What a Static layer can be asked to do (its ref). */
export interface StaticHandle {
  /** A flash of static that fades over `duration` seconds from `peak`. */
  burst(duration?: number, peak?: number): gsap.core.Tween
  /** A cut between two screens: `middle()` swaps what is behind the static. */
  cut(middle?: () => void, timing?: { rise?: number; hold?: number; fall?: number }): gsap.core.Timeline
}

export function Static({ ref, className = '' }: { ref?: Ref<StaticHandle>; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useImperativeHandle(ref, () => {
    const state = { level: 0, frame: 0 }
    const draw = () => {
      const el = canvas.current
      if (!el) return
      const context = el.getContext('2d')
      if (!context) return
      const image = context.createImageData(W, H)
      for (let i = 0; i < image.data.length; i += 4) {
        const v = Math.random() * 255
        image.data[i] = image.data[i + 1] = image.data[i + 2] = v
        image.data[i + 3] = 255
      }
      // A rolling band, brighter, like a lost vertical hold.
      context.putImageData(image, 0, 0)
      context.fillStyle = 'rgba(255,255,255,0.18)'
      context.fillRect(0, (performance.now() / 4) % H, W, H * 0.12)
      el.style.opacity = String(state.level)
      state.frame = state.level > 0.01 ? requestAnimationFrame(draw) : 0
      if (!state.frame) el.style.opacity = '0'
    }
    return {
      burst(duration = 0.3, peak = 1) {
        gsap.killTweensOf(state)
        state.level = peak
        if (!state.frame) state.frame = requestAnimationFrame(draw)
        return gsap.to(state, { level: 0, duration, ease: 'power2.in' })
      },
      // A cut between two screens: static rises to full, `middle()` swaps
      // what is behind it, and the static falls away on the new screen.
      cut(middle, { rise = 0.16, hold = 0.1, fall = 0.42 } = {}) {
        gsap.killTweensOf(state)
        if (!state.frame) state.frame = requestAnimationFrame(draw)
        return gsap.timeline()
          .to(state, { level: 1, duration: rise, ease: 'power2.out' })
          .call(() => middle?.())
          .to(state, { level: 0, duration: fall, ease: 'power2.in' }, `+=${hold}`)
      },
    }
  }, [])

  // (data-lens-fringe: the glass gives it the colour fringe at its edge, unbent.)
  return <canvas ref={canvas} className={`static ${className}`} width={W} height={H} aria-hidden="true" data-lens-fringe="" />
}
