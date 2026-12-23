import { Fragment, useLayoutEffect, useRef } from 'react'
import { reword } from '../lens/units'

/**
 * A line whose text changes while it is on the glass, already in the pieces
 * the lens bends (units.ts). The lens splits still text itself, but moves its
 * nodes to do it, and React may not find them again: here React owns the
 * words, and tells the lens when they change. The block around it is
 * `data-lens="words" data-split=""`: words, and split already.
 */
export function LiveText({ children: text }: { children: string }) {
  const first = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const block = first.current?.closest('[data-lens="words"]')
    if (block) reword(block)
  }, [text])
  return text.split(' ').map((word, index) => (
    <Fragment key={index}>
      {index > 0 && ' '}
      <span ref={index ? undefined : first} className="lens-unit lens-word">{word}</span>
    </Fragment>
  ))
}
