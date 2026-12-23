import { useEffect, useRef, useState } from 'react'
import { Photo } from '../ui/Photo'
import { loopType } from '../motion/text'
import { Chess } from './Chess'
import { PROFILE } from '../content/profile'
import { longestWord } from '../ui/format'
import { EDUCATION } from '../content/experience'
import { SKILL_GROUPS, WORKFLOW_TOOLS } from '../content/skills'
import type { Skill } from '../content/types'
import portrait from '../assets/images/profile/me.jpg'

const TOOLKIT: { id: string; title: string; skills: Skill[] }[] = [...SKILL_GROUPS, { id: 'workflow', title: 'Workflow', skills: WORKFLOW_TOOLS }]
const CITY = PROFILE.location.split(',')[0]
// (Its words, for fitting the longest to a phone's column: sections.css.)
const STATEMENT = `A computer science student in ${CITY} who blends logic with imagination — and learns by shipping.`

/**
 * Who: a big statement, the portrait, the bio, the toolkit as
 * chessboards of big icons, and school.
 */
export default function About() {
  // The toolkit group shown where it is paged by tabs (a phone on its side,
  // sections.css): everywhere else every group shows and the tabs stay out.
  const [picked, setPicked] = useState(TOOLKIT[0].id)
  const pick = (id: string) => {
    setPicked(id)
    // (The page grew or shrank under the glass: it measures again.)
    requestAnimationFrame(() => document.dispatchEvent(new Event('lens:measure')))
  }
  return (
    <section id="about" className="about" data-screen="graphite" data-cluster-key="about" data-cluster-name="About" aria-labelledby="about-title">
      <p className="label" data-lens="words" data-r="scramble">[04] about</p>
      <h2 id="about-title" className="about__statement display display--light" data-lens="words" data-r="lines" style={{ '--longest': longestWord(STATEMENT) }}>
        A computer science student in {CITY} who blends <em>logic</em> with <em>imagination</em> — and learns by shipping.
      </h2>

      <div className="about__who">
        {/* (Bent apart: as one with the picture above it, the name lay 20 px
            off the glass's curve.) */}
        <figure className="about__portrait">
          <div data-lens=""><Photo src={portrait} alt={`Portrait of ${PROFILE.shortName}`} data-bent="plain" /></div>
          <figcaption className="label" data-lens="words">{PROFILE.shortName}</figcaption>
        </figure>
        <div className="about__bio">
          {PROFILE.intro.map(paragraph => <p key={paragraph} data-lens="words" data-r="lines">{paragraph}</p>)}
          <Availability text={PROFILE.availability} />
        </div>
      </div>

      <div className="about__block" data-rule="top">
        <div className="about__toolhead">
          <h3 className="label" data-lens="words" data-r="scramble">toolkit</h3>
        </div>
        <div className="chess">
          <div className="chess__tabs" role="tablist" aria-label="Toolkit">
            {TOOLKIT.map(group => (
              <button
                key={group.id}
                type="button"
                role="tab"
                id={`tool-tab-${group.id}`}
                aria-controls={`tools-${group.id}`}
                aria-selected={picked === group.id}
                className="chess__tab label"
                data-lens="words"
                onClick={() => pick(group.id)}
              >
                {group.title}
              </button>
            ))}
          </div>
          {TOOLKIT.map(group => <Chess key={group.id} group={group} id={`tools-${group.id}`} picked={picked === group.id} />)}
        </div>
      </div>

      <div className="about__block" data-rule="top">
        <h3 className="label" data-lens="words" data-r="scramble">education</h3>
        <ol className="about__school">
          {EDUCATION.map(entry => (
            <li key={entry.title} data-lens="words" data-r="lines" data-rule="bottom">
              <span className="label">{entry.years}</span>
              <span>{entry.title}</span>
              <span className="about__muted">{entry.school}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

/**
 * The availability line, typed back and forth: whole for five seconds with a
 * caret blinking at its end, erased, typed in again. Its letters and the
 * caret are bent pieces of their own, so the caret stays at the end of the
 * line on the curve. It only runs while the line is on screen.
 */
function Availability({ text }: { text: string }) {
  const typed = useRef<HTMLSpanElement>(null)
  const caret = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!typed.current || !caret.current) return undefined
    const loop = loopType(typed.current, caret.current)
    // (Out of sight it goes back to whole, so it is never seen frozen
    // half-erased; back in sight it holds, then loops again.)
    const seen = new IntersectionObserver(([entry]) => (entry.isIntersecting ? loop.play() : loop.reset()))
    seen.observe(typed.current)
    return () => {
      seen.disconnect()
      loop.stop()
    }
  }, [])
  return (
    <div className="about__open">
      <span className="sr-only">{text}</span>
      <p data-lens="words" data-r="lines" aria-hidden="true">
        <span ref={typed} data-lens-chars="">{text}</span>
        <span ref={caret} className="type-caret" />
      </p>
    </div>
  )
}
