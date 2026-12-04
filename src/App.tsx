import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Lens } from './lens/Lens'
import { markAppReady } from './boot'
import './ui/cursors'
import { useReveals } from './hooks/useReveals'
import { useReducedMotion } from './hooks/useReducedMotion'
import { useMode, useLayout } from './board/useMode'
import { startHoverEffects } from './motion/text'
import Hero from './sections/Hero'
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
import type { StaticHandle } from './ui/Static'
// The sections after home: their code (sections/later.js) is fetched as the
// loading screen lifts, and they mount one by one behind it.
const loadLater = () => import('./sections/later')
// (Generic, so each section keeps its own props.)
const later = <K extends 'Works' | 'Experience' | 'About' | 'Certificates' | 'Craft' | 'Contact'>(name: K) => lazy(() => loadLater().then(m => ({ default: m[name] })))
const Works = later('Works')
const Experience = later('Experience')
const About = later('About')
const Certificates = later('Certificates')
const Craft = later('Craft')
const Contact = later('Contact')
import './sections/sections.css'

/**
 * Seven clusters under the CRT glass, each in its own phosphor colour: home,
 * works, experience, about, certificates, craft and contact.
 * With a mouse or trackpad they lie scattered on a board you drag around
 * (mode 'board'); otherwise they are one scrolling page. A project opens
 * full screen on the CRT, as a channel (ProjectView); a document (the
 * résumé, the CV) cuts in through static.
 */
// The zoom in on what is opened, and how long before it lands the static
// cut begins (so the cut peaks as the zoom arrives).
const ZOOM = 0.9
const CUT_LEAD = 0.16

/** The board's camera (board/camera.js), as far as App drives it. */
interface Camera {
  /** Zoom in on `el` and hold the board still until release(). */
  focusOn(el: Element, options?: { duration?: number }): void
  release(options?: { duration?: number }): void
  /** Focus back to `el` once the camera has come back to it. */
  handBack?(el: Element | null): void
}

type Opened = { index: number; from: HTMLImageElement | null }

export default function App() {
  const content = useRef<HTMLDivElement>(null)
  const reducedMotion = useReducedMotion()
  const mode = useMode()
  const layout = useLayout()
  const camera = useRef<Camera | null>(null)
  // What is open full screen: a project's channel, a certificate or a
  // document (the résumé or the CV), or nothing.
  const [channel, setChannel] = useState<Opened | null>(null)
  const [cert, setCert] = useState<Opened | null>(null)
  const [doc, setDoc] = useState<{ id: string } | null>(null)
  const opener = useRef<Element | null>(null)
  // Focus back to what opened a view, as it closes (the board doesn't follow
  // it; the phone's page zoom has nothing to follow).
  const giveBack = (el: Element | null) => (camera.current?.handBack ? camera.current.handBack(el) : el instanceof HTMLElement && el.focus({ preventScroll: true }))
  const screen = useRef<StaticHandle>(null)
  const busy = useRef(false)

  // Opening: the CRT's picture zooms in on what was clicked, and as it lands
  // the screen cuts through static to the view. (On phones and tablets the
  // page zooms instead of the board's camera: pageZoom.js.)
  const enter = useCallback((el: Element | null | undefined, show: () => void) => {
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
  const leave = useCallback((hide: () => void) => {
    const back = () => {
      hide()
      camera.current?.release({ duration: reducedMotion ? 0 : ZOOM })
      giveBack(opener.current)
    }
    if (reducedMotion) back()
    else screen.current?.cut(back)
  }, [reducedMotion])

  // A project or a certificate opens without static: the screen zooms in on
  // its card while its picture flies into its full-screen place (ProjectView,
  // CertView), and back the same way.
  const open = useCallback((index: number, el?: Element | null) => {
    loadProject()
    if (busy.current) return
    opener.current = el ?? document.activeElement
    if (camera.current && el && !reducedMotion) camera.current.focusOn(el, { duration: ZOOM })
    setChannel({ index, from: el?.querySelector<HTMLImageElement>('[data-bent] img') ?? null })
  }, [reducedMotion])
  // (Tuned in, ↑ ↓: no card to fly from.)
  const tune = useCallback((index: number) => setChannel({ index, from: null }), [])
  const closedChannel = useCallback(() => {
    setChannel(null)
    // (Once the board is no longer inert.)
    requestAnimationFrame(() => giveBack(opener.current))
  }, [])
  const openCert = useCallback((index: number, el?: Element | null) => {
    loadCert()
    if (busy.current) return
    opener.current = el ?? document.activeElement
    if (camera.current && el && !reducedMotion) camera.current.focusOn(el, { duration: ZOOM })
    setCert({ index, from: el?.querySelector('img') ?? null })
  }, [reducedMotion])
  const release = useCallback(() => camera.current?.release({ duration: reducedMotion ? 0 : ZOOM }), [reducedMotion])
  const closedCert = useCallback(() => {
    setCert(null)
    // (Once the board is no longer inert.)
    requestAnimationFrame(() => giveBack(opener.current))
  }, [])
  const openDoc = useCallback((id: string, el?: Element | null) => {
    loadDoc()
    enter(el, () => setDoc({ id }))
  }, [enter])
  const closeDoc = useCallback(() => leave(() => setDoc(null)), [leave])
  const view = channel
    ? <ProjectView key={channel.index} {...channel} onClose={release} onClosed={closedChannel} onTune={tune} />
    : cert ? <CertView {...cert} onClose={release} onClosed={closedCert} />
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

  // The sections arrive one per idle moment (home first), so no single task
  // holds the page for long. The loading screen lifts as soon as home is in
  // (boot.js: markAppReady); the rest arrive behind it while home's
  // entrances play, long before the camera can get to them. (Holding the
  // screen for all seven kept a phone waiting seconds for a home screen
  // that needs none of them.) (Text goes into bend pieces only where the
  // lens needs them: warp.js.)
  const [mounted, setMounted] = useState(1)
  const total = 7
  useEffect(() => {
    // (Safari has no idle callbacks: a short timeout stands in.)
    const later: (callback: () => void, options?: IdleRequestOptions) => number = window.requestIdleCallback ?? ((callback: () => void) => window.setTimeout(callback, 16))
    const cancel: (id: number) => void = window.cancelIdleCallback ?? window.clearTimeout
    // (All in, the last section drawn (its code may still be on its way):
    // the loading screen, long since lifted, may leave the page.)
    const settle = () => {
      if (document.getElementById('contact')) window.__boot?.settled?.()
      else id = later(settle, { timeout: 120 })
    }
    let id = later(() => {
      markAppReady()
      if (mounted < total) id = later(() => setMounted(count => count + 1), { timeout: 120 })
      else settle()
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
        layout={layout}
        cameraRef={camera}
        overlay={overlay}
        viewOpen={Boolean(view)}
      >
        <div ref={content} inert={Boolean(channel || cert || doc)}>
          <main>
            <Hero />
            <Suspense fallback={null}>
              {mounted > 1 && <Works onOpen={open} />}
              {mounted > 2 && <Experience onOpenDocument={openDoc} />}
              {mounted > 3 && <About />}
              {mounted > 4 && <Certificates onOpen={openCert} />}
              {mounted > 5 && <Craft />}
            </Suspense>
          </main>
          <Suspense fallback={null}>{mounted > 6 && <Contact onOpenDocument={openDoc} />}</Suspense>
        </div>
      </Lens>
    </>
  )
}
