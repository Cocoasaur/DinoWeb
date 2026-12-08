import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { TRAINING } from '../content/experience'
import { two } from '../ui/format'
import { useLayout } from '../board/useMode'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { gsap } from '../motion/gsap'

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
 * listed. A page changes like a CRT channel, as a project's screenshots
 * do: the cards collapse to a bright line, then a dot, and the next page
 * opens out of it. Clicking a certificate zooms into it, full screen
 * (CertView); stepping through them there turns the pages here too, so
 * closing it flies the picture home onto its own card.
 */
export default function Certificates({ onOpen }: { onOpen?: (index: number, from: HTMLElement) => void }) {
  const rest = TRAINING.filter(item => !item.image)
  const perPage = usePerPage()
  const pages = Math.max(1, Math.ceil(CARDS.length / perPage))
  const [page, setPage] = useState(0)
  const reducedMotion = useReducedMotion()
  const grid = useRef<HTMLDivElement>(null)
  const channel = useRef<gsap.core.Timeline | null>(null)
  // The page showing, for a turn started mid-turn (the render's is stale).
  const current = useRef(0)
  // Turned to by hand: its cards are there as the channel opens (no pop).
  const [turned, setTurned] = useState(false)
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

  useEffect(() => { current.current = shown }, [shown])

  // The other pages' pictures made ready on the lens ahead (their textures:
  // pictures.ts, lens:warm), so a page opens on its pictures, none late.
  // (The files themselves are fetched in the background: preload.ts.)
  useEffect(() => {
    const ahead = window.setTimeout(() => {
      const width = grid.current?.querySelector('img')?.offsetWidth ?? 0
      const urls = CARDS.filter((_, at) => Math.floor(at / perPage) !== current.current).map(item => item.image)
      window.dispatchEvent(new CustomEvent('lens:warm', { detail: { urls, width } }))
    }, 3000)
    return () => window.clearTimeout(ahead)
  }, [perPage])

  useEffect(() => () => { channel.current?.kill() }, [])

  // Another page, as a CRT changes channel (ProjectView: showShot, the same
  // steps and timings): each card, a little screen, collapses to a bright
  // line through the middle of its picture, then a dot, the page changes,
  // and the lines open out again onto it. Written to each card: its clip
  // for its words (a CSS variable) and data-channel for its picture (drawn
  // by the lens, pictures.ts, which CSS doesn't reach). The grid carries the
  // brightness, and hides a card not yet told its own (one mounting
  // mid-turn) until the next frame tells it.
  const turn = (step: number) => {
    if (pages < 2) return
    // (Mid-turn: that turn finishes at once, page changed, and this one goes on from it.)
    channel.current?.progress(1)
    const next = (current.current + step + pages) % pages
    const el = grid.current
    if (reducedMotion || !el) {
      setTurned(true)
      setPage(next)
      return
    }
    // shut: 0 open, 1 down to the line (both as shares of the way); side:
    // how far in the sides are (-0.2 past them, 0.5 the dot).
    const state = { shut: 0, side: -0.2, k: 1 }
    // Where each card's line runs (its picture's middle) and how thick it is,
    // as shares of the card; found once per card.
    const lines = new WeakMap<HTMLElement, { mid: number; half: number }>()
    const lineOf = (card: HTMLElement) => {
      let line = lines.get(card)
      if (!line) {
        const picture = card.querySelector<HTMLElement>('.certs__open')
        const height = card.offsetHeight || 1
        const top = picture?.offsetTop ?? 0
        const tall = picture?.offsetHeight ?? height
        line = { mid: (top + tall / 2) / height, half: (tall * 0.006) / height }
        lines.set(card, line)
      }
      return line
    }
    const write = () => {
      const pct = (v: number) => `${(v * 100).toFixed(2)}%`
      el.style.setProperty('--channel-bright', state.k.toFixed(3))
      el.dataset.channel = `0.5 0.5 0.5 0.5 ${state.k.toFixed(3)}`
      for (const card of el.querySelectorAll<HTMLElement>('.certs__card')) {
        const { mid, half } = lineOf(card)
        const t = -0.2 + (mid - half + 0.2) * state.shut
        const b = -0.2 + (1 - mid - half + 0.2) * state.shut
        card.style.setProperty('--card-clip', `inset(${pct(t)} ${pct(state.side)} ${pct(b)} ${pct(state.side)})`)
        card.dataset.channel = `${t.toFixed(4)} ${state.side.toFixed(4)} ${b.toFixed(4)} ${state.side.toFixed(4)} ${state.k.toFixed(3)}`
      }
    }
    const clear = () => {
      el.style.removeProperty('--channel-bright')
      el.removeAttribute('data-channel')
      for (const card of el.querySelectorAll<HTMLElement>('.certs__card')) {
        card.style.removeProperty('--card-clip')
        card.removeAttribute('data-channel')
      }
    }
    channel.current = gsap.timeline({ onUpdate: write, onComplete: clear, onInterrupt: clear })
      .to(state, { shut: 1, k: 2.4, duration: 0.14, ease: 'power3.in' })
      .to(state, { side: 0.5, duration: 0.07, ease: 'power2.in' })
      .call(() => {
        current.current = next
        setTurned(true)
        setPage(next)
      })
      .to(state, { side: -0.2, duration: 0.08, ease: 'power2.out' }, '+=0.04')
      .to(state, { shut: 0, k: 1, duration: 0.18, ease: 'power3.out' })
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
      <p className="label" data-lens="words" data-r="scramble">[05] certificates — {two(TRAINING.length)}</p>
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
        <div ref={grid} className="certs__cards" data-bent-tuner="">
          {cards.map((item, at) => {
            const index = first + at
            return (
              <figure key={item.image} className="certs__card" data-cert={index} data-r="pop" data-shown={turned ? '' : undefined} data-bent-channel="">
                <button type="button" className="certs__open" data-lens="" onClick={event => onOpen?.(index, event.currentTarget)} aria-label={`View the ${item.title} certificate`} data-cursor="plus">
                  {/* (Not lazy: the loading screen has fetched every
                      certificate already (preload.ts), so a page turned to
                      takes its pictures from the cache at once.) */}
                  <img src={item.image} alt={`${item.title} certificate from ${item.issuer}`} draggable={false} data-bent="cert" />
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
