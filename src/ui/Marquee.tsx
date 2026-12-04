import { useLayoutEffect, useRef, type ElementType, type ReactNode } from 'react'

const SPEED = 40 // px per second while it swipes
const MIN_TIME = 4 // seconds for a whole cycle, at least

/**
 * One line of text that never wraps or spills: where it is too long for its
 * box it swipes across to show the rest, rests, and swipes back
 * (data-overflow, --shift and --time; the motion is CSS, sections.css). It
 * holds still while pointed at or focused, and with reduced motion it ends
 * in an ellipsis instead.
 */
type MarqueeProps = { as?: ElementType; className?: string; children?: ReactNode; [attribute: string]: unknown }

export function Marquee({ as: Tag = 'span', className = '', children, ...rest }: MarqueeProps) {
  const outer = useRef<HTMLElement>(null)
  const inner = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const box = outer.current
    const text = inner.current
    if (!box || !text) return undefined
    const measure = () => {
      // Measured with data-overflow on: the swipe's trailing room (padding
      // past the last letter, under the fade) counts, or the shift falls
      // short and the last letters never leave the fade. (The observer
      // watches content boxes, so a padding change alone never re-measures.)
      box.setAttribute('data-overflow', '')
      // (The room the line has: the box less its padding, which is bleed
      // for the glass's bend, not space for words.)
      const own = getComputedStyle(box)
      const room = box.clientWidth - parseFloat(own.paddingLeft) - parseFloat(own.paddingRight)
      const over = Math.ceil(text.offsetWidth - room)
      const words = text.offsetWidth - parseFloat(getComputedStyle(text).paddingRight)
      if (words > room + 1) {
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
