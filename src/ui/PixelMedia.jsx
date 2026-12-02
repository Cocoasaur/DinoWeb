import { useEffect, useRef, useState } from 'react'
import { gsap } from '../motion/gsap'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useEnter } from '../hooks/useEnter'
import './pixel-media.css'

const STEPS = [5, 8, 13, 21, 34, 55, 89] // columns of pixels, coarse to fine

// Paints `image` onto `canvas` as `columns` pixels across, cropped to cover.
function paint(canvas, image, columns) {
  const ratio = canvas.offsetWidth / canvas.offsetHeight || 1.6
  const rows = Math.max(1, Math.round(columns / ratio))
  canvas.width = columns
  canvas.height = rows
  const source = image.naturalWidth / image.naturalHeight
  const width = source > ratio ? image.naturalHeight * ratio : image.naturalWidth
  const height = source > ratio ? image.naturalHeight : image.naturalWidth / ratio
  // (Kept in memory, not on the GPU: the lens sends this canvas to WebGL as
  // a texture (pictures.js), and a GPU canvas would have to be read back
  // from the GPU for that, stalling the frame.)
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2, width, height, 0, 0, columns, rows)
  // (So the lens sends it again only when it has changed.)
  canvas.lensVersion = (canvas.lensVersion || 0) + 1
}

/**
 * An image that arrives as a handful of pixels and resolves in steps. With
 * several `sources` and `cycle` seconds it steps back down, swaps, and
 * resolves again. `index` (controlled) switches the picture the same way.
 */
export function PixelMedia({ sources, alt = '', className = '', cycle = 0, index: controlled, delay = 0.25, ...rest }) {
  const root = useRef(null)
  const [own, setOwn] = useState(0)
  const [entered, setEntered] = useState(false)
  const index = controlled ?? own
  // (Keyed by the picture itself, not the array: a parent re-rendering with
  // an equal, new `sources` array must not replay the pixel step.)
  const src = sources[index]
  const shown = useRef(-1)
  const reducedMotion = useReducedMotion()

  useEnter(root, () => setEntered(true))

  // Resolve the first picture, then step through the pixels for each change.
  useEffect(() => {
    if (!entered) return undefined
    const figure = root.current
    const image = figure.querySelector('img')
    const canvas = figure.querySelector('canvas')
    if (reducedMotion) {
      image.src = src
      figure.dataset.state = 'sharp'
      return undefined
    }
    let alive = true
    const timeline = gsap.timeline()
    const first = shown.current < 0
    shown.current = index
    const proxy = { step: STEPS.length - 1 }
    const draw = () => paint(canvas, image, STEPS[Math.round(proxy.step)])

    if (!first && image.complete && image.naturalWidth) {
      timeline.call(() => { draw(); figure.dataset.state = 'pixel' })
      timeline.to(proxy, { step: 1, duration: 0.3, ease: `steps(${STEPS.length - 2})`, onUpdate: draw })
    }
    timeline.call(() => {
      timeline.pause()
      const next = new Image()
      next.src = src
      next.decode().catch(() => {}).then(() => {
        if (!alive) return
        image.src = src
        image.decode().catch(() => {}).then(() => {
          if (!alive) return
          proxy.step = first ? 0 : 1
          draw()
          figure.dataset.state = 'pixel'
          timeline.resume()
        })
      })
    })
    timeline.to(proxy, { step: STEPS.length - 1, duration: first ? 1.1 : 0.55, ease: `steps(${STEPS.length - 1})`, onUpdate: draw, delay: first ? delay : 0 })
    timeline.call(() => { figure.dataset.state = 'sharp' })
    return () => {
      alive = false
      timeline.kill()
    }
  }, [entered, index, src, reducedMotion, delay])

  useEffect(() => {
    if (!entered || !cycle || reducedMotion || sources.length < 2 || controlled !== undefined) return undefined
    const timer = window.setInterval(() => setOwn(current => (current + 1) % sources.length), cycle * 1000)
    return () => window.clearInterval(timer)
  }, [entered, cycle, reducedMotion, sources.length, controlled])

  return (
    <figure ref={root} className={`pm ${className}`} data-state="blank" data-first={sources[0]} {...rest}>
      <img alt={alt} decoding="async" draggable={false} />
      <canvas aria-hidden="true" width="1" height="1" />
    </figure>
  )
}
