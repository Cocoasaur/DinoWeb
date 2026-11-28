import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap } from '../motion/gsap'
import { typeText, hideText, showText } from '../motion/text'
import { splitUnits } from '../lens/units'
import { scrollType } from '../motion/scrollType'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useParallax } from '../hooks/useParallax'
import { BentImage } from '../ui/BentImage'
import { Arrow } from '../ui/Arrow'
import { PROJECTS } from '../content/projects'
import { SKILL_GROUPS } from '../content/skills'
import { two, longestWord } from '../ui/format'
import { Marquee } from '../ui/Marquee'
import { Static } from '../ui/Static'

// Each tool's icon, by name, from the toolkit (About).
const ICONS = new Map(SKILL_GROUPS.flatMap(group => group.skills).filter(skill => skill.icon).map(skill => [skill.name, skill.icon]))

// "Team of 3 · 20 of 37 commits", from a project's `team`.
function teamLine(team) {
  if (!team?.size) return null
  const who = team.size === 1 ? 'Solo project' : `Team of ${team.size}`
  if (!team.commits || team.size === 1) return team.commits ? `${who} · ${team.commits[0]} commits` : who
  return `${who} · ${team.commits[0]} of ${team.commits[1]} commits`
}

/**
 * A project, full screen on the CRT, as a channel. Its screenshots on the
 * left as an album (the picture, ← → and a strip of thumbnails; the picture
 * opens larger, alone on the screen); on the right what it is, the tools it
 * was built with and what I did on it. The screen zooms in on the card and
 * cuts here through static (App); the title types in. The notes scroll
 * beside a tuning-dial rail; lines type out as they near the box's edge and
 * back in as they leave it. A screenshot changes like a CRT channel: the
 * picture collapses to a bright line, static, and opens on the next.
 * ← → step through the screenshots, ↑ ↓ change project, Esc closes the
 * enlarged picture, then the channel.
 */
export function ProjectView({ index, onClose, onTune }) {
  const project = PROJECTS[index]
  const shots = project.images
  const count = PROJECTS.length
  const [shot, setShot] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const reducedMotion = useReducedMotion()
  const root = useRef(null)
  const screen = useRef(null)
  const big = useRef(null)
  const title = useRef(null)
  const off = useRef(null)
  const shut = useRef(null)
  const notes = useRef(null)
  const info = useRef(null)
  const snow = useRef(null)
  const bigSnow = useRef(null)
  const leaving = useRef(false)
  const links = [['live site', project.links.live], ['repository', project.links.repo]].filter(([, href]) => href)
  const team = teamLine(project.team)
  // (The status only where the category doesn't already say it.)
  const status = project.status && !project.category.toLowerCase().includes(project.status.toLowerCase()) ? project.status : null
  const kicker = [project.category, status, project.role].filter(Boolean).join(' · ')

  // The title is fitted first: at most two lines across its column,
  // shrinking long names, and its height is held so nothing below moves
  // while it types in.
  useLayoutEffect(() => {
    // Its text in bend units first (the lens bends it piece by piece; typing
    // shows the pieces in turn).
    if (!reducedMotion) splitUnits(title.current)
    const el = title.current
    el.style.fontSize = ''
    el.style.minHeight = ''
    let size = parseFloat(getComputedStyle(el).fontSize)
    const lines = () => el.offsetHeight / (size * 0.9)
    for (let i = 0; i < 14 && size > 18 && (el.scrollWidth > el.clientWidth + 1 || lines() > 2.1); i++) {
      size *= 0.9
      el.style.fontSize = `${size}px`
    }
    el.style.minHeight = `${el.offsetHeight}px`
    // Once per channel: the view is remounted for each project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Build.
  useLayoutEffect(() => {
    const el = root.current
    const focus = () => off.current?.focus({ preventScroll: true })
    if (reducedMotion) {
      focus()
      return undefined
    }
    // The title types in (kept on the element, so a second run of this
    // effect, React's StrictMode, never loses it); the rest steps in.
    const typed = [title.current]
    for (const node of typed) hideText(node)
    const parts = el.querySelectorAll('[data-in]')
    gsap.set(parts, { autoAlpha: 0 })

    const tl = gsap.timeline()
    tl.call(() => typeText(title.current, { speed: 0.05 }), null, 0.15)
    tl.to(parts, { autoAlpha: 1, duration: 0.35, ease: 'steps(3)', stagger: 0.05 }, 0.2)
    tl.call(focus, null, 0.2)
    return () => {
      tl.kill()
      for (const node of typed) {
        if (node.__typing) gsap.killTweensOf(node.__typing)
        showText(node)
        node.classList.remove('is-typing')
      }
    }
    // Runs once per channel: the view is remounted for each project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The page underneath doesn't scroll while a channel is on.
  useEffect(() => {
    const html = document.documentElement
    const overflow = html.style.overflow
    html.style.overflow = 'hidden'
    return () => { html.style.overflow = overflow }
  }, [])

  // The notes: lines type out at the scroll box's edges (after the title
  // has typed in), and the rail shows where in them you are.
  useEffect(() => scrollType(info.current, { delay: 1.4 }), [])
  useEffect(() => {
    const box = info.current
    const wrap = notes.current
    let frame = 0
    const meter = () => {
      frame = 0
      const room = box.scrollHeight - box.clientHeight
      const scrollable = getComputedStyle(box).overflowY !== 'visible' && room > 2
      wrap.toggleAttribute('data-scrollable', scrollable)
      if (!scrollable) return
      const pos = Math.min(1, Math.max(0, box.scrollTop / room))
      wrap.style.setProperty('--size', (box.clientHeight / box.scrollHeight).toFixed(4))
      wrap.style.setProperty('--pos', pos.toFixed(4))
      wrap.toggleAttribute('data-end', pos > 0.97)
    }
    const later = () => { if (!frame) frame = requestAnimationFrame(meter) }
    meter()
    box.addEventListener('scroll', later, { passive: true })
    const sizes = new ResizeObserver(later)
    sizes.observe(box)
    for (const child of box.children) sizes.observe(child)
    return () => {
      cancelAnimationFrame(frame)
      box.removeEventListener('scroll', later)
      sizes.disconnect()
    }
  }, [])

  // Depth: the layers drift against the pointer.
  useParallax(root, { disabled: reducedMotion })

  // The enlarged picture takes focus while it is up, and hands it back.
  const wasZoomed = useRef(false)
  useEffect(() => {
    if (zoomed) shut.current?.focus({ preventScroll: true })
    else if (wasZoomed.current) screen.current?.focus({ preventScroll: true })
    wasZoomed.current = zoomed
    // (What the lens bends has moved: measure again.)
    document.dispatchEvent(new Event('lens:measure'))
  }, [zoomed])

  function powerOff() {
    if (leaving.current) return
    leaving.current = true
    onClose()
  }

  // Another screenshot, as a CRT changes channel: the picture collapses to
  // a bright line, then a dot, static flares, and it opens on the next one.
  // (Clipped and brightened, never scaled: the bent picture is drawn for its
  // box, which stays put. The sides reach past the box, as the bow does.)
  function showShot(target) {
    const n = (target + shots.length) % shots.length
    if (n === shot) return
    const picture = zoomed ? big.current : screen.current
    if (reducedMotion || !picture) {
      setShot(n)
      return
    }
    const noise = zoomed ? bigSnow.current : snow.current
    gsap.killTweensOf(picture)
    gsap.timeline()
      .fromTo(picture, { clipPath: 'inset(-20% -20% -20% -20%)', filter: 'brightness(1)' }, { clipPath: 'inset(49.4% -20% 49.4% -20%)', filter: 'brightness(2.4)', duration: 0.14, ease: 'power3.in' })
      .to(picture, { clipPath: 'inset(49.4% 50% 49.4% 50%)', duration: 0.07, ease: 'power2.in' })
      .call(() => {
        setShot(n)
        noise?.burst(0.35, 0.8)
      })
      .to(picture, { clipPath: 'inset(49.4% -20% 49.4% -20%)', duration: 0.08, ease: 'power2.out' }, '+=0.04')
      .to(picture, { clipPath: 'inset(-20% -20% -20% -20%)', filter: 'brightness(1)', duration: 0.18, ease: 'power3.out', clearProps: 'clipPath,filter' })
  }

  function tune(step) {
    if (leaving.current) return
    leaving.current = true
    onTune((index + step + count) % count)
  }

  // Keys: ← → screenshots, ↑ ↓ channels, Esc the enlarged picture, then off.
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'Escape') {
        if (zoomed) setZoomed(false)
        else powerOff()
      } else if (event.key === 'ArrowRight') showShot(shot + 1)
      else if (event.key === 'ArrowLeft') showShot(shot - 1)
      else if (event.key === 'ArrowDown' && !zoomed) tune(1)
      else if (event.key === 'ArrowUp' && !zoomed) tune(-1)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const many = shots.length > 1
  const label = `${project.title}, screen ${shot + 1} of ${shots.length}`

  return (
    <div ref={root} className={`tv${zoomed ? ' is-zoomed' : ''}`} role="dialog" aria-modal="true" aria-label={project.title} data-screen="blue" data-lens-frame="" data-lens-amount="0.7" data-lens-split="off">
      {/* The view's curved hairlines (warp.js), over the backdrop. */}
      <svg className="lens__surface" aria-hidden="true" />
      {/* (Each part that can scroll is a lens frame of its own, so the bend
          follows its scroll: the whole view on a phone, the notes here.) */}
      <div className="tv__picture" data-backdrop="1" data-lens-frame="" data-lens-amount="0.7" data-lens-split="off">
        <div className="tv__media" data-depth="16 10" aria-hidden={zoomed || undefined}>
          <button ref={screen} type="button" className="tv__screen" onClick={() => setZoomed(true)} aria-label={`Enlarge ${label}`} tabIndex={zoomed ? -1 : undefined}>
            <BentImage className="tv__shot" src={shots[shot]} alt={label} />
            <Static ref={snow} className="tv__snow" />
          </button>
          {many && (
            <div className="tv__nav" data-in="">
              <button type="button" className="tv__step link label" data-lens="words" onClick={() => showShot(shot - 1)} aria-label="Previous screenshot" tabIndex={zoomed ? -1 : undefined}>[←] prev</button>
              <p className="tv__count label" data-lens="" aria-live="polite">{two(shot + 1)} / {two(shots.length)}</p>
              <button type="button" className="tv__step link label" data-lens="words" onClick={() => showShot(shot + 1)} aria-label="Next screenshot" tabIndex={zoomed ? -1 : undefined}>next [→]</button>
            </div>
          )}
          {many && (
            <ul className="tv__thumbs" data-in="" aria-label="Screenshots">
              {shots.map((source, at) => (
                <li key={source}>
                  <button type="button" className="tv__thumb" data-lens="" aria-current={at === shot || undefined} aria-label={`Screen ${at + 1} of ${shots.length}`} onClick={() => showShot(at)} tabIndex={zoomed ? -1 : undefined}>
                    <img src={source} alt="" loading="lazy" decoding="async" draggable={false} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div ref={notes} className="tv__notes" data-depth="10 6">
          <div ref={info} className="tv__info" data-lens-frame="" data-lens-amount="0.7" data-lens-split="off" aria-hidden={zoomed || undefined}>
            <Marquee as="p" className="tv__kicker label" data-in="" data-lens="">{kicker}</Marquee>
            <h2 ref={title} className="tv__title display" data-lens="words" style={{ '--longest': longestWord(project.title) }}>{project.title}</h2>
            <p className="tv__summary" data-in="" data-lens="words">{project.description ?? project.summary}</p>

            <section className="tv__block" data-in="" aria-labelledby="tv-stack">
              <h3 id="tv-stack" className="tv__head label" data-rule="top" data-lens="words">Tech stack</h3>
              <ul className="tv__stack">
                {project.stack.map(name => (
                  <li key={name} className="tv__chip" data-lens="">
                    {ICONS.has(name) && <img src={ICONS.get(name)} alt="" width="16" height="16" />}
                    <span>{name}</span>
                  </li>
                ))}
              </ul>
            </section>

            {project.contribution?.length > 0 && (
              <section className="tv__block" data-in="" aria-labelledby="tv-mine">
                <h3 id="tv-mine" className="tv__head label" data-rule="top" data-lens="words">My contribution</h3>
                <ul className="tv__mine">
                  {project.contribution.map(line => <li key={line} data-lens="words"><span className="tv__dot" aria-hidden="true" />{line}</li>)}
                </ul>
                {team && <p className="tv__team label" data-lens="words">{team}</p>}
              </section>
            )}

            {links.length > 0 && (
              <p className="tv__links" data-in="" data-lens="words">
                {links.map(([text, href]) => <a key={text} className="link" href={href} target="_blank" rel="noreferrer" tabIndex={zoomed ? -1 : undefined}>{text} <Arrow /></a>)}
              </p>
            )}

            {/* The channels either side (↑ ↓), their names swiping where long. */}
            <nav className="tv__tune" data-in="" aria-label="Other projects">
              {[[-1, '↑', 'Previous project'], [1, '↓', 'Next project']].map(([step, arrow, what]) => {
                const other = PROJECTS[(index + step + count) % count]
                return (
                  <button key={step} type="button" className="tv__tuner link" data-lens="" onClick={() => tune(step)} aria-label={`${what}: ${other.title}`} tabIndex={zoomed ? -1 : undefined}>
                    <span className="label">[{arrow}]</span>
                    <Marquee>{other.title}</Marquee>
                  </button>
                )
              })}
            </nav>
          </div>
          {/* Where in the notes you are: a tuning dial down the right, and a
              cue while there is more below. */}
          <div className="tv__rail" data-lens="" aria-hidden="true"><span className="tv__knob" /></div>
          <p className="tv__more label" data-lens="words" aria-hidden="true">[↓] scroll</p>
        </div>

        {zoomed && (
          <div className="tv__lightbox" role="group" aria-label={`${project.title} screenshots, enlarged`}>
            <button type="button" className="tv__big" ref={big} onClick={() => setZoomed(false)} aria-label="Back to the project" data-depth="8 5">
              <BentImage className="tv__bigshot" src={shots[shot]} alt={label} />
              <Static ref={bigSnow} className="tv__snow" />
            </button>
            {many && (
              <div className="tv__nav tv__nav--big">
                <button type="button" className="tv__step link label" data-lens="words" onClick={() => showShot(shot - 1)} aria-label="Previous screenshot">[←] prev</button>
                <p className="tv__count label" data-lens="" aria-live="polite">{two(shot + 1)} / {two(shots.length)}</p>
                <button type="button" className="tv__step link label" data-lens="words" onClick={() => showShot(shot + 1)} aria-label="Next screenshot">next [→]</button>
              </div>
            )}
            <button ref={shut} type="button" className="tv__shut link label" data-lens="words" onClick={() => setZoomed(false)} aria-label="Close the enlarged screenshot (Esc)">[esc] back</button>
          </div>
        )}

        <button ref={off} type="button" className="tv__off link label" data-lens="words" onClick={powerOff} hidden={zoomed} aria-label={`Close ${project.title} (Esc). Left and right arrows change the screenshot, up and down change the project.`}>[esc] close</button>
      </div>
    </div>
  )
}
