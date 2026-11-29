import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/archivo/wdth-italic.css'
import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/jetbrains-mono/wght.css'
import './index.css'
import './typography'
import App from './App.jsx'
import { signalBooted, report, whenAppReady } from './boot'
import { glassInsets } from './lens/glass'
import { preloadCritical, preloadRest } from './preload'
import { isBoard } from './board/useMode'

// Every visit starts on the home screen: no jump to an address's #section,
// no scroll position carried over from the last visit.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
if (window.location.hash) history.replaceState(history.state, '', window.location.pathname + window.location.search)
window.scrollTo(0, 0)

// What the glass hides along each side, before the first layout (Lens.jsx
// keeps it current), so nothing shifts once it is known.
const inset = glassInsets(window.innerWidth, window.innerHeight)
for (const side of ['top', 'right', 'bottom', 'left']) document.documentElement.style.setProperty(`--glass-${side}`, `${inset[side].toFixed(1)}px`)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
// The loading screen lifts once what the first screen needs is in; then
// everything else loads in the background, views' code last.
const board = isBoard()
signalBooted(Promise.all([preloadCritical({ board, progress: report }), whenAppReady()])).then(() => {
  preloadRest({ board, views: [() => import('./sections/ProjectView'), () => import('./sections/CertView'), () => import('./sections/DocView')] })
})

// Register after load so the worker's precache never competes with first paint.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {})
  }, { once: true })
}

// Development only: a frame meter with ?perf (src/ui/perf-meter.js).
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('perf')) {
  import('./ui/perf-meter').then(({ startPerfMeter }) => startPerfMeter())
}
