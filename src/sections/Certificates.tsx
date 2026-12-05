import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { TRAINING } from '../content/experience'
import { two } from '../ui/format'
import { useLayout } from '../board/useMode'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { Static, type StaticHandle } from '../ui/Static'

const CARDS = TRAINING.filter(item => item.image)

// How many certificates a page shows: as many as fill two rows of the grid
// (sections.css .certs__cards): four across on the board, three on a tablet,
// two on a phone (the phone breakpoint, 767px).
const PHONE = '(max-width: 767px)'
const subscribePhone = (listener: () => void) => {
  const media = window.matchMedia(PHONE)
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}
function usePerPage(): number {
  const layout = useLayout()
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false)
  if (layout === 'board') return 8
  return phone ? 4 : 6
}

/**
 * What JL has learned on paper: the certificates as cards on a staggered
 * grid (each caption has room of its own), a page at a time, with the rest
 * listed. A page changes like a CRT channel: a flare of static, and the
 * next cards pop in. Clicking a certificate zooms into it, full screen
 * (CertView); stepping through them there turns the pages here too, so
 * closing it flies the picture home onto its own card.
 */
export default function Certificates({ onOpen }: { onOpen?: (index: number, from: HTMLElement) => void }) {
  const rest = TRAINING.filter(item => !item.image)
  const perPage = usePerPage()
  const pages = Math.max(1, Math.ceil(CARDS.length / perPage))
  const [page, setPage] = useState(0)
  const reducedMotion = useReducedMotion()
  const snow = useRef<StaticHandle>(null)
  // (A new page size, fewer pages: the last one, if it was further on.)
  const shown = Math.min(page, pages - 1)
  const first = shown * perPage
  const cards = CARDS.slice(first, first + perPage)

  // The view stepping through certificates: the page with that one, at once
  // (the view covers the board; no static).
  useEffect(() => {
    const follow = (event: Event) => {
      const index = (event as CustomEvent<{ index: number }>).detail.index
      setPage(Math.floor(index / perPage))
    }
    window.addEventListener('cert:showing', follow)
    return () => window.removeEventListener('cert:showing', follow)
  }, [perPage])

  // The cards moved: the lens measures them again.
  useEffect(() => { document.dispatchEvent(new Event('lens:measure')) }, [shown, perPage])

  const turn = (step: number) => {
    if (pages < 2) return
    if (!reducedMotion) snow.current?.burst(0.35, 0.8)
    setPage((shown + step + pages) % pages)
  }
  // ← → turn the pages while the pager has focus (the board's camera leaves
  // a key that has been used). Only there: a card clicked keeps focus, and
  // the arrows must still move the camera then.
  const keys = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    turn(event.key === 'ArrowRight' ? 1 : -1)
  }

  return (
    <section id="certificates" className="certs" data-screen="butter" data-cluster-key="certificates" data-cluster-name="Certificates" aria-labelledby="certs-title">
      <p className="label" data-lens="words" data-r="scramble">[04] certificates — {two(TRAINING.length)}</p>
      <h2 id="certs-title" className="certs__title display" data-lens="words" data-r="chars">Certs</h2>
      <div className="certs__deck">
        {/* The other pages, unseen, in the same place: the deck is as tall
            as its tallest page (their captions run to different lengths),
            so turning a page never changes the section's height and moves
            the board under it. (No pictures or words to bend: a block for
            each picture, the captions to hold their lines.) */}
        {Array.from({ length: pages }, (_, at) => at).filter(at => at !== shown).map(at => (
          <div key={at} className="certs__cards certs__cards--shade" aria-hidden="true" inert>
            {CARDS.slice(at * perPage, at * perPage + perPage).map(item => (
              <div key={item.image} className="certs__shade">
                <div className="certs__ghost" />
                <figcaption><span className="label">{item.date}</span><span>{item.title}</span><span className="certs__issuer">{item.issuer}</span></figcaption>
              </div>
            ))}
          </div>
        ))}
        <div className="certs__cards">
          {cards.map((item, at) => {
            const index = first + at
            return (
              <figure key={item.image} className="certs__card" data-cert={index} data-r="pop">
                <button type="button" className="certs__open" data-lens="" onClick={event => onOpen?.(index, event.currentTarget)} aria-label={`View the ${item.title} certificate`} data-cursor="plus">
                  <img src={item.image} alt={`${item.title} certificate from ${item.issuer}`} loading="lazy" draggable={false} data-bent="cert" />
                </button>
                <figcaption data-lens="words">
                  <span className="label">{item.date}</span>
                  <span>{item.title}</span>
                  <span className="certs__issuer">{item.issuer}</span>
                </figcaption>
              </figure>
            )
          })}
        </div>
        <Static ref={snow} className="certs__snow" />
      </div>
      {pages > 1 && (
        <nav className="tv__nav certs__pager" aria-label="Certificate pages" onKeyDown={keys}>
          <button type="button" className="tv__step link label" data-lens="words" onClick={() => turn(-1)} aria-label="Previous page of certificates">[←] prev</button>
          <p className="tv__count label" data-lens="" data-lens-whole="" aria-live="polite">{two(shown + 1)} / {two(pages)}</p>
          <button type="button" className="tv__step link label" data-lens="words" onClick={() => turn(1)} aria-label="Next page of certificates">next [→]</button>
        </nav>
      )}
      {rest.length > 0 && (
        <ul className="certs__rest label" data-lens="words" data-r="lines" data-rule="top">
          {rest.map(item => <li key={`${item.title} ${item.date}`}>{item.title} — {item.issuer}, {item.date}</li>)}
        </ul>
      )}
    </section>
  )
}
