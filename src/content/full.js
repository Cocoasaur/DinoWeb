// Each picture comes in two sizes: X.jpg, the medium copy the cards, tiles
// and loading screen use (light enough for a phone to hold them all), and
// X.full.jpg, the full-resolution copy a full-screen view (a project, a
// certificate, a CV page) loads when it opens.
import { useEffect, useState } from 'react'

const medium = import.meta.glob(['../assets/**/*.jpg', '!**/*.full.jpg'], { eager: true, query: '?url', import: 'default' })
const full = import.meta.glob('../assets/**/*.full.jpg', { eager: true, query: '?url', import: 'default' })

// Medium URL → full URL.
const FULL = new Map()
for (const [path, url] of Object.entries(medium)) {
  const big = full[path.replace(/\.jpg$/, '.full.jpg')]
  if (big) FULL.set(url, big)
}

/** The full-resolution copy of picture `src` (itself if it has none). */
export const fullOf = src => FULL.get(src) ?? src

// Full copies already loaded and decoded (so a view coming back to one shows it at once).
const ready = new Set()
const loading = new Map()
function load(url) {
  if (!loading.has(url)) {
    loading.set(url, new Promise(resolve => {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => img.decode().catch(() => {}).then(() => {
        ready.add(url)
        resolve(true)
      })
      img.onerror = () => resolve(false)
      img.src = url
    }))
  }
  return loading.get(url)
}

/**
 * `src` for a full-screen view: the medium copy at once (it is already in,
 * loaded behind the loading screen), the full copy as soon as it has loaded
 * and decoded. The same picture, only sharper: nothing jumps.
 */
export function useFull(src) {
  const big = src ? fullOf(src) : src
  // (Bumped when a full copy lands, so the view shows it.)
  const [, landed] = useState(0)
  useEffect(() => {
    if (!src || big === src || ready.has(big)) return undefined
    let live = true
    load(big).then(ok => { if (live && ok) landed(n => n + 1) })
    return () => { live = false }
  }, [src, big])
  return big && ready.has(big) ? big : src
}
