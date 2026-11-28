import { useEffect, useRef } from 'react'
import { whenBooted } from '../boot'

/**
 * Runs `callback` once, the first time `ref` comes into view. Its return
 * value, if a function, runs on unmount.
 */
export function useEnter(ref, callback, { threshold = 0.15 } = {}) {
  const latest = useRef(callback)
  useEffect(() => { latest.current = callback })

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    let cleanup
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      cleanup = latest.current()
    }, { threshold })
    // (Not under the boot screen: it waits for that to clear.)
    const cancel = whenBooted(() => observer.observe(el))
    return () => {
      cancel()
      observer.disconnect()
      if (typeof cleanup === 'function') cleanup()
    }
  }, [ref, threshold])
}
