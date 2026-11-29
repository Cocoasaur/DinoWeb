// Display type smaller than this (CSS px, its computed size) can't hold
// Doto's dots: at that size they sink into the scanlines and blur at the
// rim. It is marked [data-display-small] and set in the caption mono, wide
// and heavy, instead (index.css). Checked when the page loads, when fonts
// arrive, on resize, and for display type added later (the views).
export const DOTO_MIN_PX = 28

function mark(el) {
  // (Light display type is set in the body face, never in dots.)
  const small = !el.classList.contains('display--light') && parseFloat(getComputedStyle(el).fontSize) < DOTO_MIN_PX
  if (small !== el.hasAttribute('data-display-small')) el.toggleAttribute('data-display-small', small)
}

function markAll(root = document) {
  if (root.matches?.('.display')) mark(root)
  for (const el of root.querySelectorAll?.('.display') ?? []) mark(el)
}

if (typeof document !== 'undefined') {
  const start = () => {
    markAll()
    document.fonts?.ready.then(() => markAll())
    let timer = 0
    window.addEventListener('resize', () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => markAll(), 100)
    })
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) markAll(node)
    }).observe(document.body, { childList: true, subtree: true })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true })
  else start()
}
