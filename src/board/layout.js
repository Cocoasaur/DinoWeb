// Where each cluster lies on the board, by its data-cluster-key. Three loose
// columns, each starting at its own height so the board reads scattered
// rather than as a grid. The hero sits at the origin: that is home.
const COLUMNS = [
  { x: -1, start: -0.15, keys: ['about', 'certificates'] },
  { x: 0, start: 0, keys: ['intro', 'craft', 'contact'] },
  { x: 1, start: 0.2, keys: ['works', 'experience'] },
]
const GAP_X = 0.12 // share of the screen width between columns
const GAP_Y = 0.14 // share of the screen height between clusters in a column

/**
 * Places `clusters` (elements with data-cluster-key, one screen wide) for a
 * `width` × `height` screen. Returns each cluster's box in board px and the
 * bounds of them all.
 */
export function placeClusters(clusters, width, height) {
  const byKey = new Map(clusters.map(el => [el.dataset.clusterKey, el]))
  const boxes = new Map()
  for (const column of COLUMNS) {
    let y = column.start * height
    for (const key of column.keys) {
      const el = byKey.get(key)
      if (!el) continue
      const box = { x: column.x * width * (1 + GAP_X), y, w: width, h: Math.max(el.offsetHeight, height * 0.5) }
      el.style.left = `${box.x}px`
      el.style.top = `${box.y}px`
      boxes.set(el, box)
      y += box.h + GAP_Y * height
    }
  }
  const all = [...boxes.values()]
  const bounds = {
    left: Math.min(...all.map(box => box.x)),
    top: Math.min(...all.map(box => box.y)),
    right: Math.max(...all.map(box => box.x + box.w)),
    bottom: Math.max(...all.map(box => box.y + box.h)),
  }
  return { boxes, bounds }
}
