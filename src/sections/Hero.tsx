import { memo, useEffect, useRef, useState } from 'react'
import { gsap } from '../motion/gsap'
import { useEnter } from '../hooks/useEnter'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useMode } from '../board/useMode'
import { Dino, type DinoLink } from '../ui/Dino'
import { FACETS, VIEW, creases } from '../ui/dino-shape'
import { LocalClock } from '../components/LocalClock'
import { PROFILE, MANIFESTO } from '../content/profile'
import { PROJECTS } from '../content/projects'
import { LEADERSHIP, TRAINING } from '../content/experience'
import { two } from '../ui/format'

// Each section hangs on one facet of the dino: its number, name, a note,
// the facet, the section's colour, and where its callout's label sits (in
// the dino's own units; `side` is which side of that point the text runs).
// `ink` is the text colour on the section's colour.
interface Callout {
  id: string
  /** The text colour on the section's colour. */
  ink: string
  name: string
  note: string
  /** The dino facet it hangs on. */
  facet: string
  color: string
  /** A background other than the colour (Everything's bands). */
  bg?: string
  /** Where its label sits, in the dino's units, and which side of that point the text runs. */
  at: [number, number]
  side: 'left' | 'right'
}

const CALLOUTS: Callout[] = [
  { id: 'works', ink: '#efece4', name: 'Works', note: `${two(PROJECTS.length)} projects`, facet: 'body', color: '#265191', at: [-40, 350], side: 'left' },
  { id: 'experience', ink: '#efece4', name: 'Experience', note: `${two(LEADERSHIP.length)} roles`, facet: 'crown', color: '#276434', at: [500, 160], side: 'right' },
  { id: 'contributions', ink: '#e9e8e0', name: 'Contributions', note: 'on github', facet: 'jaw', color: '#333333', at: [462, 245], side: 'right' },
  { id: 'about', ink: '#efece4', name: 'About', note: 'who is behind it', facet: 'face', color: '#202226', at: [-40, 190], side: 'left' },
  { id: 'certificates', ink: '#201a09', name: 'Certificates', note: `${two(TRAINING.filter(item => item.image).length)} on file`, facet: 'foot', color: '#f0dda5', at: [-40, 425], side: 'left' },
  { id: 'craft', ink: '#271513', name: 'Craft', note: `${two(MANIFESTO.principles.length)} principles`, facet: 'tail', color: '#f9c2b9', at: [-40, 270], side: 'left' },
  { id: 'contact', ink: '#1f1a09', name: 'Contact', note: 'say hello', facet: 'snout', color: '#f6f5f1', at: [500, 0], side: 'right' },
]
// The eighth facet opens the whole board (none on the plain scrolling page).
const EVERYTHING: Callout = { id: 'overview', name: 'Everything', note: 'the whole board · m', facet: 'leg', color: 'url(#dino-all)', ink: '#1f1a09', bg: 'linear-gradient(135deg, #265191 0 25%, #f9c2b9 25% 50%, #f0dda5 50% 75%, #276434 75%)', at: [500, 330], side: 'right' }

const PINS = Object.fromEntries(FACETS.map(facet => [facet.name, facet.pin]))
const CREASES = creases()

// A point in the dino's units as a share of its drawing's box.
const left = (x: number): string => `${((x - VIEW.x) / VIEW.w) * 100}%`
const top = (y: number): string => `${((y - VIEW.y) / VIEW.h) * 100}%`

/** The leader line from a facet's pin to its label: across, then level. */
function leader({ facet, at, side }: Callout): string {
  const [px, py] = PINS[facet]
  const knee = side === 'left' ? at[0] + 40 : at[0] - 40
  return `M${px} ${py} L${knee} ${at[1]} L${at[0]} ${at[1]}`
}

// The unfolded paper behind the dino. It never changes, so hovering the
// plate never draws it again.
const Creases = memo(function Creases() {
  return (
    <div className="plate__folds" aria-hidden="true">
      {/* (data-lens-lines: the glass fringes each crease where it crosses the edge band.) */}
      <svg className="plate__box plate__creases" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} data-lens-lines="">
        {CREASES.map(([x1, y1, x2, y2], index) => (
          <line key={`${x1},${y1},${x2},${y2}`} className={`plate__crease${index % 3 === 1 ? ' plate__crease--valley' : ''}`} x1={x1} y1={y1} x2={x2} y2={y2} pathLength="1" />
        ))}
      </svg>
    </div>
  )
})

/**
 * Home is a plate from a field guide: Fig. 01, the specimen. The origami
 * dino stands huge over the unfolded crease pattern it was folded from,
 * and its facets are the way in: each carries a section, named by a callout
 * in the section's colour. Pointing at a callout or a facet picks that part
 * out (it floods with colour and steps out of the figure); clicking goes
 * there. Field notes, top left; DINOWEB, huge and faint, behind the dino.
 */
export default function Hero() {
  const board = useMode() === 'board'
  const reducedMotion = useReducedMotion()
  const [active, setActive] = useState<string | null>(null)
  const plate = useRef<HTMLDivElement>(null)
  const callouts = board ? [...CALLOUTS, EVERYTHING] : CALLOUTS
  const links: Record<string, DinoLink> = Object.fromEntries(callouts.map(item => [item.facet, { id: item.id, href: `#${item.id}`, color: item.color, ink: item.ink }]))
  const hover = (id: string) => ({
    onPointerEnter: () => setActive(id),
    onPointerLeave: () => setActive(null),
    onFocus: () => setActive(id),
    onBlur: () => setActive(null),
  })

  // The plate draws itself: creases first, then the leaders, out from the dino.
  useEnter(plate, () => {
    if (reducedMotion) return undefined
    const el = plate.current
    if (!el) return undefined
    const tl = gsap.timeline()
    tl.fromTo(el.querySelectorAll('.plate__crease'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.4, ease: 'power3.inOut', stagger: { each: 0.03, from: 'random' }, clearProps: 'stroke-dashoffset' }, 0.2)
    tl.fromTo(el.querySelectorAll('.plate__leader'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.7, ease: 'steps(10)', stagger: 0.08, clearProps: 'stroke-dashoffset' }, 1.5)
    tl.fromTo(el.querySelectorAll('.plate__pin'), { scale: 0 }, { scale: 1, transformOrigin: '50% 50%', duration: 0.25, ease: 'steps(3)', stagger: 0.08 }, 1.4)
    return () => tl.kill()
  })

  return (
    <section id="top" className="hero" data-screen="grey" data-cluster-key="intro" data-cluster-name="Home">
      <div ref={plate} className="hero__inner plate" data-lens-frame="">
        <Creases />

        <div className="plate__field">

          <dl className="plate__notes" data-lens="words" data-r="lines" data-delay="0.2">
            <div><dt className="label">species</dt><dd>{PROFILE.role.toLowerCase()}</dd></div>
            <div><dt className="label">habitat</dt><dd>{PROFILE.location.split(',')[0].toLowerCase()} · {PROFILE.coordinates.label}</dd></div>
            <div><dt className="label">local time</dt><dd data-lens-whole=""><LocalClock timeZone={PROFILE.timeZone} suffix="PHT" /><span className="type-caret" aria-hidden="true" /></dd></div>
            </dl>
        </div>

        <h1 className="hero__name display">
          <span className="sr-only">{PROFILE.shortName}, {PROFILE.role}</span>
          <HeroWord />
        </h1>

        <div className="plate__box plate__specimen" data-lens="">
          <Dino links={links} active={active === 'overview' ? 'all' : active} onActive={setActive} />
          <svg className="plate__leaders" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} aria-hidden="true">
            {callouts.map(item => (
              <g key={item.id} className={`plate__callout-line${active === item.id ? ' is-active' : ''}`}>
                <path className="plate__leader" d={leader(item)} pathLength="1" />
                <rect className="plate__pin" x={PINS[item.facet][0] - 5} y={PINS[item.facet][1] - 5} width="10" height="10" />
              </g>
            ))}
          </svg>
        </div>

        <nav className="plate__box plate__callouts" aria-label="Sections">
          <ol>
            {callouts.map((item, index) => (
              <li
                key={item.id}
                className={`plate__callout plate__callout--${item.side}${active === item.id ? ' is-active' : ''}`}
                style={{ '--x': left(item.at[0]), '--y': top(item.at[1]), '--sec': item.bg ?? item.color, '--sec-ink': item.ink }}
              >
                <a href={`#${item.id}`} {...hover(item.id)} data-lens="words" aria-label={`${item.name}, ${item.note}`}>
                  <span className="plate__chip" aria-hidden="true" />
                  <span className="plate__no label">{two(index + 1)}</span>
                  <span className="plate__name display" data-r="scramble" data-delay={0.9 + index * 0.06}>{item.name}</span>
                  <span className="plate__note label">{item.note}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>
    </section>
  )
}

/**
 * DINOWEB, huge and faint behind the dino, painted on a canvas in the
 * display face. (As the page's biggest word, live text would be what
 * browsers time the page's main paint by, though it is only a backdrop.)
 */
/** The canvas, with the version of its drawing the glass last took (pictures.ts). */
type WordCanvas = HTMLCanvasElement & { lensVersion?: number }

function HeroWord() {
  const canvas = useRef<WordCanvas>(null)
  useEffect(() => {
    const el = canvas.current
    if (!el) return undefined
    const draw = () => {
      const box = el.getBoundingClientRect()
      if (!box.width) return
      const scale = Math.min(window.devicePixelRatio || 1, 2)
      el.width = Math.round(box.width * scale)
      el.height = Math.round(box.height * scale)
      const style = getComputedStyle(el)
      const context = el.getContext('2d')
      if (!context) return
      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.clearRect(0, 0, box.width, box.height)
      // (A colour-mix comes back as color(srgb r g b / a), which not every
      // canvas reads: turned into rgba.)
      const mixed = style.color.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/)
      context.fillStyle = mixed ? `rgba(${mixed.slice(1, 4).map(v => Math.round(Number(v) * 255)).join(',')},${mixed[4] ?? 1})` : style.color
      context.font = `${style.fontWeight} ${parseFloat(style.fontSize)}px ${style.fontFamily}`
      // (A canvas takes the face's width only as a keyword: the nearest one.)
      const stretch = parseFloat(style.fontStretch) || 100
      const widths: [number, CanvasFontStretch][] = [[50, 'ultra-condensed'], [62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal']]
      context.fontStretch = widths.reduce((a, b) => (Math.abs(b[0] - stretch) < Math.abs(a[0] - stretch) ? b : a))[1]
      context.letterSpacing = style.letterSpacing
      context.textAlign = 'center'
      context.textBaseline = 'alphabetic'
      context.fillText('DINOWEB', box.width / 2, box.height * 0.94, box.width)
      // (The glass draws it as one of its pictures, so it curves and takes
      // the colour fringe at the edge: pictures.ts sends it again only when
      // this version moves on.)
      el.lensVersion = (el.lensVersion || 0) + 1
      document.dispatchEvent(new Event('lens:measure'))
    }
    draw()
    document.fonts?.ready.then(draw)
    const sizes = new ResizeObserver(draw)
    sizes.observe(el)
    return () => sizes.disconnect()
  }, [])
  // (The fade is on a box-less wrapper: on the glass the canvas itself stays
  // unseen, data-bent, while the GL picture fades in once it is shown.)
  return (
    <span className="hero__word-in" data-r="fade" data-delay="0.2">
      <canvas ref={canvas} className="hero__word" aria-hidden="true" data-bent="" data-bent-translate="" />
    </span>
  )
}
