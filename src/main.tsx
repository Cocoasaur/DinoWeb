import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { signalBooted, report, whenAppReady, whenAllMounted } from './boot'
import { glassInsets } from './lens/glass'
import { preloadCritical, preloadRest, prepareGlass } from './preload'

// Every visit starts on the home screen: no jump to an address's #section,
// no scroll position carried over from the last visit.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
if (window.location.hash) history.replaceState(history.state, '', window.location.pathname + window.location.search)
window.scrollTo(0, 0)

// What the glass hides along each side, before the first layout (Lens.tsx
// keeps it current), so nothing shifts once it is known.
const inset = glassInsets(window.innerWidth, window.innerHeight)
for (const side of ['top', 'right', 'bottom', 'left'] as const) document.documentElement.style.setProperty(`--glass-${side}`, `${inset[side].toFixed(1)}px`)

// Under the maintenance lock (vite.config.js) the app never starts: the
// loading screen says the site is under maintenance and stays.
if (!__MAINTENANCE__) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  // The loading screen lifts once the stylesheet, the fonts and the board's
  // pictures are in (preload.ts), every section is mounted and the glass
  // has made every picture's texture; the views' code and their pictures
  // arrive in the background after.
  const views = [() => import('./sections/ProjectView'), () => import('./sections/CertView'), () => import('./sections/DocView')]
  const board = Promise.all([preloadCritical({ progress: report }), whenAppReady(), whenAllMounted()]).then(prepareGlass)
  signalBooted(board).then(() => {
    preloadRest({ views })
  })
}

// Register after load so the worker's precache never competes with first paint.
// (Locked too: a visitor's cached copy then updates to the lock, and back.)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {})
  }, { once: true })
}

// Development only: a frame meter with ?perf (src/ui/perf-meter.js).
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('perf')) {
  import('./ui/perf-meter').then(({ startPerfMeter }) => startPerfMeter())
}
