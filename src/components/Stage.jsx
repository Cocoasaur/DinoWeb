import { useRef } from 'react'
import { gsap, useGSAP } from '../motion/gsap'
import { useReducedMotion } from '../hooks/useReducedMotion'
import './stage.css'

const FINE_POINTER = '(hover: hover) and (pointer: fine)'

/**
 * A 2.5D stage. Children wrapped in <Layer depth> shift by `depth` pixels as
 * the pointer crosses the stage, so nearer planes travel further than distant
 * ones. Pointer updates write two CSS variables and never re-render React.
 * Touch devices and reduced-motion visitors get the flat composition.
 */
export function Stage({ children, className = '', ...rest }) {
  const ref = useRef(null)
  const reducedMotion = useReducedMotion()

  useGSAP(() => {
    const stage = ref.current
    if (reducedMotion || !window.matchMedia(FINE_POINTER).matches) return undefined

    const pointer = { x: 0, y: 0 }
    const apply = () => {
      stage.style.setProperty('--px', pointer.x.toFixed(4))
      stage.style.setProperty('--py', pointer.y.toFixed(4))
    }
    const toX = gsap.quickTo(pointer, 'x', { duration: 0.9, ease: 'power3.out', onUpdate: apply })
    const toY = gsap.quickTo(pointer, 'y', { duration: 0.9, ease: 'power3.out', onUpdate: apply })

    const move = (event) => {
      const rect = stage.getBoundingClientRect()
      toX(gsap.utils.clamp(-1, 1, ((event.clientX - rect.left) / rect.width) * 2 - 1))
      toY(gsap.utils.clamp(-1, 1, ((event.clientY - rect.top) / rect.height) * 2 - 1))
    }
    const leave = () => { toX(0); toY(0) }

    stage.addEventListener('pointermove', move, { passive: true })
    stage.addEventListener('pointerleave', leave)
    return () => {
      stage.removeEventListener('pointermove', move)
      stage.removeEventListener('pointerleave', leave)
      stage.style.removeProperty('--px')
      stage.style.removeProperty('--py')
    }
  }, { dependencies: [reducedMotion] })

  return <div ref={ref} className={`stage ${className}`} {...rest}>{children}</div>
}

/** One plane of a stage. Positive depth sits nearer the viewer. */
export function Layer({ depth = 0, tilt = false, className = '', style, children, ...rest }) {
  return (
    <div
      className={`stage-layer${tilt ? ' stage-layer--tilt' : ''} ${className}`}
      style={{ '--depth': depth, ...style }}
      {...rest}
    >
      {children}
    </div>
  )
}
