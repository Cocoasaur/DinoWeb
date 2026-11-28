import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Lens } from './lens/Lens'
import { markAppReady } from './boot'
import './ui/cursors'
import { useReveals } from './hooks/useReveals'
import { useReducedMotion } from './hooks/useReducedMotion'
import { useMode } from './board/useMode'
import { startHoverEffects } from './motion/text'
import Hero from './sections/Hero'
import Works from './sections/Works'
// The full-screen views load on demand (their code is fetched in the
// background once the loading screen lifts: src/preload.js).
// The full-screen views' code loads in the background once the site is up
// (main.jsx), and again at the click that opens one, so it is in by the time
// the zoom into the screen has played.
const loadProject = () => import('./sections/ProjectView')
const loadCert = () => import('./sections/CertView')
const loadDoc = () => import('./sections/DocView')
const ProjectView = lazy(() => loadProject().then(m => ({ default: m.ProjectView })))
const CertView = lazy(() => loadCert().then(m => ({ default: m.CertView })))
const DocView = lazy(() => loadDoc().then(m => ({ default: m.DocView })))
import { ScreenStatic } from './ui/ScreenStatic'
import Craft from './sections/Craft'
import About from './sections/About'
import Certificates from './sections/Certificates'
import Experience from './sections/Experience'
import Contact from './sections/Contact'
import './sections/sections.css'

/**
 * Seven clusters under the CRT glass, each in its own phosphor colour: home,
 * works, craft, about, certificates, experience and contact.
 * With a mouse or trackpad they lie scattered on a board you drag around
 * (mode 'board'); otherwise they are one scrolling page. A project opens
 * full screen on the CRT, as a channel (ProjectView).
 */
// The zoom in on what is opened, and how long before it lands the static
// cut begins (so the cut peaks as the zoom arrives).
const ZOOM = 0.9
const CUT_LEAD = 0.16

export default function App() {
  const content = useRef(null)
  const reducedMotion = useReducedMotion()
  const mode = useMode()
  const camera = useRef(null)
  // What is open full screen: a project's channel, a certificate or a
  // document (the résumé or the CV), or nothing.
  const [channel, setChannel] = useState(null)
  const [cert, setCert] = useState(null)
  const [doc, setDoc] = useState(null)
  const opener = useRef(null)
  const screen = useRef(null)
  const busy = useRef(false)

  // Opening: the CRT's picture zooms in on what was clicked, and as it lands
  // the screen cuts through static to the view. (Phones: just the cut.)
  const enter = useCallback((el, show) => {
    if (busy.current) return
    opener.current = el ?? document.activeElement
    if (reducedMotion) {
      show()
      return
    }
    busy.current = true
    const cut = () => screen.current?.cut(() => {
      show()
      busy.current = false
    })
    if (camera.current && el) {
      camera.current.focusOn(el, { duration: ZOOM })
      window.setTimeout(cut, (ZOOM - CUT_LEAD) * 1000)
    } else cut()
  }, [reducedMotion])

  // Closing: the reverse; static cuts back to the board, which zooms back out.
  const leave = useCallback(hide => {
    const back = () => {
      hide()
      camera.current?.release({ duration: reducedMotion ? 0 : ZOOM })
      opener.current?.focus?.({ preventScroll: true })
    }
    if (reducedMotion) back()
    else screen.current?.cut(back)
  }, [reducedMotion])

  const open = useCallback((index, el) => {
    loadProject()
    enter(el, () => setChannel({ index }))
  }, [enter])
  const tune = useCallback(index => setChannel({ index }), [])
  const close = useCallback(() => leave(() => setChannel(null)), [leave])
  // A certificate opens without static: the screen zooms in on its card while
  // the certificate itself flies into its full-screen place (CertView), and
  // back the same way.
  const openCert = useCallback((index, el) => {
    loadCert()
    if (busy.current) return
    opener.current = el ?? document.activeElement
    if (camera.current && el && !reducedMotion) camera.current.focusOn(el, { duration: ZOOM })
    setCert({ index, from: el?.querySelector('img') ?? null })
  }, [reducedMotion])
  const releaseCert = useCallback(() => camera.current?.release({ duration: reducedMotion ? 0 : ZOOM }), [reducedMotion])
  const closedCert = useCallback(() => {
    setCert(null)
    // (Once the board is no longer inert.)
    requestAnimationFrame(() => opener.current?.focus?.({ preventScroll: true }))
  }, [])
  const openDoc = useCallback((id, el) => {
    loadDoc()
    enter(el, () => setDoc({ id }))
  }, [enter])
  const closeDoc = useCallback(() => leave(() => setDoc(null)), [leave])
  const view = channel
    ? <ProjectView key={channel.index} {...channel} onClose={close} onTune={tune} />
    : cert ? <CertView {...cert} onClose={releaseCert} onClosed={closedCert} />
      : doc && <DocView {...doc} onClose={closeDoc} />
  const overlay = <><Suspense fallback={null}>{view}</Suspense><ScreenStatic ref={screen} /></>

  // The skip link: past the home plate's menu straight to the works. The
  // board's camera flies there on the link itself (camera.js); focus follows
  // to the section's heading, so the next Tab is the first project.
  const skip = useCallback(() => {
    const heading = document.getElementById('works-title')
    if (!heading) return
    heading.tabIndex = -1
    requestAnimationFrame(() => heading.focus({ preventScroll: mode === 'board' }))
  }, [mode])

  // The sections arrive one per idle moment while the loading screen is up
  // (home first), so no single task holds the page for long; the loading
  // screen lifts once all are in (boot.js: markAppReady).
  // On the scrolling page the screen can lift once the first screen is in;
  // the board needs every section for its layout. (Text goes into bend
  // pieces only where the lens needs them: warp.js.)
  const [mounted, setMounted] = useState(1)
  const total = 7
  useEffect(() => {
    const later = window.requestIdleCallback ?? (callback => window.setTimeout(callback, 16))
    const cancel = window.cancelIdleCallback ?? window.clearTimeout
    let id = later(() => {
      if (mounted >= total || (mode === 'page' && mounted >= 2)) markAppReady()
      if (mounted < total) id = later(() => setMounted(count => count + 1), { timeout: 120 })
    }, { timeout: 120 })
    return () => cancel(id)
  }, [mounted, mode])

  useReveals(content, { disabled: reducedMotion, deps: [mounted] })
  useEffect(() => startHoverEffects(), [])

  return (
    <>
      <a className="skip" href="#works" onClick={skip}>Skip to works</a>
      <Lens
        mode={mode}
        cameraRef={camera}
        overlay={overlay}
        viewOpen={Boolean(view)}
      >
        <div ref={content} inert={Boolean(channel || cert || doc)}>
          <main>
            <Hero />
            {mounted > 1 && <Works onOpen={open} />}
            {mounted > 2 && <Craft />}
            {mounted > 3 && <About />}
            {mounted > 4 && <Certificates onOpen={openCert} />}
            {mounted > 5 && <Experience onOpenDocument={openDoc} />}
          </main>
          {mounted > 6 && <Contact onOpenDocument={openDoc} />}
        </div>
      </Lens>
    </>
  )
}
