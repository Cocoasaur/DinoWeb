// The boot screen lives in index.html (it has to show before any script).
// The app tells it when it has drawn itself, and entrances wait for it to
// clear, so they play where they can be seen.

/** Runs `callback` once the boot screen has cleared (now, if it has). Returns a cancel. */
export function whenBooted(callback: () => void): () => void {
  if (typeof window === 'undefined' || !window.__boot || window.__booted) {
    callback()
    return () => {}
  }
  const go = () => callback()
  window.addEventListener('boot:done', go, { once: true })
  return () => window.removeEventListener('boot:done', go)
}

/**
 * Tells the boot screen the app is up, once what the first screen needs has
 * loaded (`critical`, a promise; its progress reaches the screen's
 * percentage through `report`) and the app has drawn a couple of quiet
 * frames. Resolves when the boot screen starts to lift.
 */
// The longest the loading screen waits for everything (ms): past it the site
// opens anyway and the rest keeps loading in the background (a slow line
// never reaches index.html's FAIL_AFTER "no signal" just from loading).
const BOOT_CEILING_MS = 20000

export function signalBooted(critical: Promise<unknown> = Promise.resolve()): Promise<void> {
  if (typeof window === 'undefined' || !window.__boot) return Promise.resolve()
  // (Never held for ever: a stalled asset doesn't keep the site shut.)
  const late = new Promise<void>(resolve => setTimeout(resolve, BOOT_CEILING_MS))
  return Promise.race([critical, late]).then(() => new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      window.__boot?.done()
      resolve()
    }))
  }))
}

/** The boot screen's percentage, from what has loaded (0…1). */
export function report(fraction: number): void {
  window.__boot?.progress?.(fraction)
}

// The app has drawn its first screen (App.tsx: home; the other sections
// arrive one by one after).
let appReady: () => void = () => {}
const appMounted = new Promise<void>(resolve => { appReady = resolve })
/** App calls this once home is in (again later: only the first counts). */
export function markAppReady(): void {
  appReady()
}
/** Resolves once home is in. */
export const whenAppReady = (): Promise<void> => appMounted

// Every section is in (App.tsx), so the glass can measure every picture.
let allIn: () => void = () => {}
const allMounted = new Promise<void>(resolve => { allIn = resolve })
/** App calls this once every section is in (only the first counts). */
export function markAllMounted(): void {
  allIn()
}
/** Resolves once every section is in. */
export const whenAllMounted = (): Promise<void> => allMounted
