// What the page scrolls in. On phones and tablets (page mode) that is the
// glass's view, not the document (lens.css: the browser's bars then never
// slide away under the glass); elsewhere the document.

/** The element the page scrolls in now. */
export function pageScroller(): Element {
  return document.querySelector('.lens[data-mode="page"] > .lens__view') ?? document.scrollingElement ?? document.documentElement
}

/**
 * Calls `fn` whenever the page scrolls, in either place. (A scroll event
 * doesn't bubble: heard on its way down instead.) Returns the stop.
 */
export function onPageScroll(fn: () => void): () => void {
  const heard = (event: Event) => {
    const target = event.target
    if (target === document || target === document.scrollingElement || target === pageScroller()) fn()
  }
  document.addEventListener('scroll', heard, { capture: true, passive: true })
  return () => document.removeEventListener('scroll', heard, { capture: true })
}
