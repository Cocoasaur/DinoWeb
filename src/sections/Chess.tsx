import { useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { Skill } from '../content/types'
import { two } from '../ui/format'

// On a phone a board is this many files wide (a checker of several ranks,
// two light squares a rank), so each square, and the name in it, is big
// enough to read. (sections.css reads it as --phone-files.)
export const PHONE_FILES = 4

// Where tool `at` sits: on the desktop's two-rank strip, and on the phone's
// narrower board (rank by rank, the light squares alternating sides).
function place(at: number): CSSProperties {
  const per = PHONE_FILES / 2
  const rank = Math.floor(at / per)
  return { '--col': at + 1, '--row': (at % 2) + 1, '--col-m': 2 * (at % per) + (rank % 2) + 1, '--row-m': rank + 1 }
}

// Two letters for a tool without an icon.
const monogram = (name: string): string => (name.match(/[A-Z]/g)?.slice(0, 2).join('') || name.slice(0, 2)).padEnd(2, name[1] ?? '').slice(0, 2).toUpperCase()

/**
 * One category of the toolkit as a strip of chessboard: two ranks, a file
 * per tool. The light squares hold the tools' icons, big; the dark squares
 * are the section's own background showing through, so tool i sits on file
 * i, rank i % 2, and the checker comes out whole with no empty squares. Each
 * square bends on its own, so the board bows with the glass. Pointed at or
 * focused, a square lights up and its piece lifts. The board is one stop for
 * Tab; ← → (Home, End) move along it. On a phone the board folds into
 * PHONE_FILES files and as many ranks as it needs, still a checker.
 */
export function Chess({ group, id, picked = true }: { group: { title: string; skills: Skill[] }; id?: string; picked?: boolean }) {
  const { skills } = group
  const [current, setCurrent] = useState(0)
  // The square a finger tapped: lifted as if pointed at, until another is
  // tapped or the finger goes elsewhere. (No hover to do it with.)
  const [up, setUp] = useState<number | null>(null)
  const step = (event: KeyboardEvent<HTMLLIElement>, at: number) => {
    const to = ({ ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: skills.length - 1 } as Record<string, number | undefined>)[event.key]
    if (to === undefined) return
    event.preventDefault()
    const next = (to + skills.length) % skills.length
    setCurrent(next)
    const square = event.currentTarget.parentElement?.children[next]
    if (square instanceof HTMLElement) square.focus()
  }
  return (
    <section className="chess__row" id={id} data-r="lines" aria-label={group.title} data-picked={picked ? '' : undefined}>
      <p className="chess__name label" data-lens="words">
        <span className="label--ink">{group.title}</span>
        <span className="chess__count">{two(skills.length)} tools</span>
      </p>
      <ul className="chess__board" style={{ '--files': skills.length, '--phone-files': PHONE_FILES, '--ranks-m': Math.ceil(skills.length / (PHONE_FILES / 2)) }} aria-label={`${group.title} tools`}>
        {skills.map((skill, at) => (
          <li
            key={skill.name}
            className="chess__sq"
            data-lens=""
            style={place(at)}
            tabIndex={current === at ? 0 : -1}
            aria-label={skill.name}
            data-up={up === at ? '' : undefined}
            onFocus={() => setCurrent(at)}
            onBlur={() => setUp(null)}
            onClick={event => {
              if ((event.nativeEvent as globalThis.PointerEvent).pointerType === 'mouse') return
              event.currentTarget.focus({ preventScroll: true })
              setUp(at)
            }}
            onKeyDown={event => step(event, at)}
          >
            <span className="chess__piece" aria-hidden="true">
              {skill.icon ? <img src={skill.icon} alt="" draggable={false} /> : <span className="chess__mono display">{monogram(skill.name)}</span>}
            </span>
            <span className="chess__tag" aria-hidden="true">{skill.name}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
