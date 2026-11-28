import { useEffect, useRef } from 'react'
import { useMode } from '../board/useMode'
import { PixelMedia } from '../ui/PixelMedia'
import { Arrow } from '../ui/Arrow'
import { PROJECTS } from '../content/projects'
import { CONTACT } from '../content/profile'
import { two, longestWord } from '../ui/format'

const GITHUB = CONTACT.socials.find(social => social.label === 'GitHub')?.href
// The channel guide on the board: each screenshot's left, top and width in vw,
// staggered so titles overlap the picture next to them.
// The spots span the width between the section's insets (7vw each side).
const INSET_SCALE = 0.86
// …and start below the section's heading.
const GUIDE_TOP = 8
const SPOTS = [
  { x: 3, y: 13, w: 46 },
  { x: 54, y: 8, w: 40 },
  { x: 58, y: 44, w: 37 },
  { x: 5, y: 53, w: 42 },
  { x: 49, y: 76, w: 45 },
  { x: 6, y: 97, w: 40 },
]

/**
 * Selected works as channels: each a bare screenshot. On the board, as on
 * ntch.design, a card's category and title show only while it is pointed
 * at, focused, or the card nearest the middle of the glass ([data-near]);
 * pointed at, the beam redraws its title and a scanline sweeps the picture;
 * clicking tunes in, full screen.
 */
export default function Works({ onOpen }) {
  const board = useMode() === 'board'
  const section = useRef(null)

  // Which card is nearest the middle of the glass (only while the works
  // are on screen and the board is moving, and once it comes to rest).
  useEffect(() => {
    if (!board) return undefined
    const el = section.current
    let timer = 0
    let near = null
    const check = () => {
      const W = window.innerWidth
      const H = window.innerHeight
      let best = null
      let bestDistance = Infinity
      for (const card of el.querySelectorAll('.work')) {
        const r = card.querySelector('.work__image').getBoundingClientRect()
        if (r.right < 0 || r.left > W || r.bottom < 0 || r.top > H) continue
        const distance = Math.hypot(r.left + r.width / 2 - W / 2, r.top + r.height / 2 - H / 2)
        if (distance < bestDistance) {
          bestDistance = distance
          best = card
        }
      }
      // (Only one well inside the glass counts.)
      if (best && bestDistance > Math.hypot(W, H) * 0.3) best = null
      if (best !== near) {
        near?.removeAttribute('data-near')
        best?.setAttribute('data-near', '')
        near = best
      }
    }
    // Only while the board moves (camera.js: data-moving) can another card
    // come nearest: checked a few times a second then, and once at rest.
    const html = document.documentElement
    let inView = false
    const follow = () => {
      window.clearInterval(timer)
      timer = 0
      if (!inView) return
      if (html.hasAttribute('data-moving')) timer = window.setInterval(check, 160)
      check()
    }
    const motion = new MutationObserver(follow)
    motion.observe(html, { attributes: true, attributeFilter: ['data-moving'] })
    const sight = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      if (!inView) {
        near?.removeAttribute('data-near')
        near = null
      }
      follow()
    })
    sight.observe(el)
    return () => {
      sight.disconnect()
      motion.disconnect()
      window.clearInterval(timer)
      near?.removeAttribute('data-near')
    }
  }, [board])

  return (
    <section ref={section} id="works" className={`works${board ? ' works--board' : ''}`} data-screen="blue" data-cluster-key="works" data-cluster-name="Works" aria-labelledby="works-title">
      <header className="works__head">
        <p className="label" data-lens="words" data-r="scramble">[01] channel guide — {two(PROJECTS.length)} works</p>
        <h2 id="works-title" className="works__title display" data-lens="words" data-r="chars">Works</h2>
      </header>
      {PROJECTS.map((project, index) => (
        <Work key={project.slug} project={project} index={index} spot={board ? SPOTS[index % SPOTS.length] : null} onOpen={onOpen} />
      ))}
      {GITHUB && (
        <a className="works__all link" href={GITHUB} target="_blank" rel="noreferrer" data-lens="words">all repositories <Arrow /></a>
      )}
    </section>
  )
}

function Work({ project, index, spot, onOpen }) {
  // (The guide's spots, set inside the section's inset: clear of the rim.)
  const style = spot ? { left: `calc(var(--inset) + ${spot.x * INSET_SCALE}vw)`, top: `${spot.y + GUIDE_TOP}vw`, width: `${spot.w * INSET_SCALE}vw` } : undefined
  // The screen zooms in on this card (App).
  const open = event => onOpen(index, event.currentTarget)

  return (
    <figure className="work" style={style} data-slug={project.slug} data-beam-host="">
      <button type="button" className="work__image" onClick={open} aria-label={`Open ${project.title}`} data-cursor="plus" data-lens="">
        <PixelMedia sources={[project.images[0]]} alt={`${project.title}, first screen`} data-bent="work" />
        <span className="work__sweep" aria-hidden="true" />
      </button>
      <figcaption className="work__caption" style={{ '--longest': longestWord(project.title) }}>
        {/* (The boxed chip bends whole, box and text together: in pieces its
            words would bend off its flat box. The title letter by letter.) */}
        <span className="label" data-lens="" data-lens-box="">ch {two(index + 1)} · {project.category}</span>
        <h3 className="work__title display" data-lens="words">{project.title}</h3>
      </figcaption>
    </figure>
  )
}
