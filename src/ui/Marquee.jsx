import { useLayoutEffect, useRef } from 'react'

const SPEED = 40 // px per second while it swipes
const MIN_TIME = 4 // seconds for a whole cycle, at least

/**
 * One line of text that never wraps or spills: where it is too long for its
 * box it swipes across to show the rest, rests, and swipes back
 * (data-overflow, --shift and --time; the motion is CSS, sections.css). It
 * holds still while pointed at or focused, and with reduced motion it ends
 * in an ellipsis instead.
 */
export function Marquee({ as: Tag = 'span', className = '', children, ...rest }) {
  const outer = useRef(null)
  const inner = useRef(null)

  useLayoutEffect(() => {
    const box = outer.current
    const text = inner.current
    if (!box || !text) return undefined
    const measure = () => {
      const over = Math.ceil(text.scrollWidth - box.clientWidth)
      if (over > 1) {
        box.setAttribute('data-overflow', '')
        box.style.setProperty('--shift', `${-over}px`)
        // (Rests take half the cycle: a quarter at each end.)
        box.style.setProperty('--time', `${Math.max(MIN_TIME, ((over * 2) / SPEED) * 2).toFixed(2)}s`)
      } else {
        box.removeAttribute('data-overflow')
        box.style.removeProperty('--shift')
      }
    }
    measure()
    const sizes = new ResizeObserver(measure)
    sizes.observe(box)
    sizes.observe(text)
    document.fonts?.ready.then(measure)
    return () => sizes.disconnect()
  }, [children])

  return (
    <Tag ref={outer} className={`marquee ${className}`} {...rest}>
      <span ref={inner} className="marquee__text">{children}</span>
    </Tag>
  )
}
