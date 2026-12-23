import { useEffect, useRef } from 'react'
import { gsap } from '../motion/gsap'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useEnter } from '../hooks/useEnter'
import type { Frame } from '../lens/warp'
import { FACETS, EYES, EYE_R, VIEW, CENTRE, centroid, type Facet } from './dino-shape'
import './dino.css'

// Pixel sparkles around the dino, in the site's square-marker style.
const SPARKS = [[-20, 60], [480, 40], [430, 330], [-30, 300], [380, 500], [40, 560], [520, 200], [180, -30]]
// Which way each facet steps out in the exploded view (a unit vector).
const OFFSETS: Record<string, [number, number]> = Object.fromEntries(FACETS.map(item => {
  const [x, y] = centroid(item)
  const dx = x - CENTRE[0]
  const dy = y - CENTRE[1]
  const length = Math.hypot(dx, dy) || 1
  return [item.name, [dx / length, dy / length]]
}))
// How much farther a facet steps out when everything explodes. The snout
// heads almost the same way as the crown and jaw beside it, so at the
// common reach its seams barely open: it goes nearly twice as far.
const SPREAD: Record<string, number> = { snout: 1.9 }
const NECK = '264px 268px' // where the head turns
const TAP_HOLD = 600 // ms a tapped facet stays stepped out (most of the flight away: motion/pace.ts)
const FEET = '228px 520px' // where the whole dino leans from

const lighter = (hex: string): string => {
  const value = parseInt(hex.slice(1), 16)
  const mix = (channel: number) => Math.round(channel + (255 - channel) * 0.45)
  return `rgb(${mix(value >> 16)},${mix((value >> 8) & 255)},${mix(value & 255)})`
}

/**
 * The big dino on the home page. Its facets fly together when it first comes
 * into view; then it floats, blinks, catches the light one facet at a time,
 * turns its head towards the pointer, and sparkles.
 *
 * `links` hangs a section on a facet, by facet name: { body: { id, href,
 * color, ink } }. Such a facet is a link (the visible, accessible one is the
 * callout beside it) that floods with the section's colour while `active`
 * is its id, and steps out of the figure like a part in an exploded
 * drawing. `active: 'all'` explodes every facet. `onActive(id | null)`
 * reports the pointer entering or leaving a linked facet.
 */
/** A section hung on a facet: the facet links there and floods with its colour. */
export interface DinoLink {
  id: string
  href: string
  color: string
  /** The text colour on `color` (the eyes take it). */
  ink?: string
}

interface DinoProps {
  className?: string
  /** Sections by facet name. */
  links?: Record<string, DinoLink>
  /** The active section's id, or 'all' for every facet. */
  active?: string | null
  onActive?: (id: string | null) => void
}

export function Dino({ className = '', links = {}, active = null, onActive }: DinoProps) {
  const root = useRef<SVGSVGElement>(null)
  const ready = useRef(false)
  const reducedMotion = useReducedMotion()

  // Assemble, then idle.
  useEnter(root, () => {
    if (reducedMotion) return undefined
    const svg = root.current
    if (!svg) return undefined
    const facets = svg.querySelectorAll<SVGPolygonElement>('.dino__facet')
    const eyes = svg.querySelectorAll('.dino__eye')
    const sparks = svg.querySelectorAll('.dino__spark')
    const body = svg.querySelector('.dino__body')
    const head = svg.querySelector('.dino__head')
    // The loops that run while the dino idles; paused whenever it can't be
    // seen, the board is being dragged, or it sits at the rim of the glass
    // (where the lens splits its colours, which would then redo every frame).
    const loops: gsap.core.Tween[] = []
    const calls: { blink: gsap.core.Tween | null; shimmer: gsap.core.Tween | null } = { blink: null, shimmer: null }
    let running = true

    const intro = gsap.timeline({ delay: 0.35, onComplete: () => { ready.current = true } })
    intro.from(facets, {
      x: () => gsap.utils.random(-320, 320),
      y: () => gsap.utils.random(-260, 260),
      rotation: () => gsap.utils.random(-120, 120),
      scale: 0.2,
      opacity: 0,
      transformOrigin: '50% 50%',
      duration: 1.1,
      ease: 'back.out(1.5)',
      stagger: { each: 0.07, from: 'random' },
    })
    intro.from(eyes, { scale: 0, transformOrigin: '50% 50%', duration: 0.3, ease: 'steps(3)', stagger: 0.08 }, '-=0.2')

    // Float.
    // (The idle loops start once the dino has finished putting itself together.)
    loops.push(gsap.to(body, { y: -10, duration: 2.1, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: 2.4 }))

    // Blink, at uneven intervals.
    const blink = () => {
      gsap.timeline()
        .to(eyes, { scaleY: 0.1, transformOrigin: '50% 50%', duration: 0.07, ease: 'steps(2)' })
        .to(eyes, { scaleY: 1, duration: 0.1, ease: 'steps(2)' })
      calls.blink = gsap.delayedCall(gsap.utils.random(2.5, 5), blink)
      if (!running) calls.blink.pause()
    }
    calls.blink = gsap.delayedCall(2.8, blink)

    // One facet at a time catches the light.
    const shimmer = () => {
      const facet = gsap.utils.random([...facets])
      gsap.to(facet, { attr: { fill: lighter(facet.dataset.fill ?? '#000000') }, duration: 0.18, ease: 'steps(2)', yoyo: true, repeat: 1 })
      calls.shimmer = gsap.delayedCall(gsap.utils.random(0.9, 1.8), shimmer)
      if (!running) calls.shimmer.pause()
    }
    calls.shimmer = gsap.delayedCall(3.2, shimmer)

    // Sparkles pop in and out, each on its own beat.
    sparks.forEach((spark, index) => {
      loops.push(gsap.fromTo(spark, { scale: 0 }, {
        scale: 1,
        transformOrigin: '50% 50%',
        duration: 0.3,
        ease: 'steps(3)',
        yoyo: true,
        repeat: -1,
        repeatDelay: gsap.utils.random(0.6, 2.2),
        delay: 2.5 + index * 0.27,
      }))
    })

    // It looks towards the pointer: the whole dino leans a little and the
    // head turns a little more (small enough that the neck never opens).
    const turn = gsap.quickTo(head, 'rotation', { duration: 0.6, ease: 'power3.out' })
    const lean = gsap.quickTo(body, 'rotation', { duration: 0.9, ease: 'power3.out' })
    gsap.set(head, { transformOrigin: NECK })
    gsap.set(body, { transformOrigin: FEET })
    // (Where the dino stands on the board is read once, and again only when
    // it changes size: from there the camera says where that is on screen
    // (world.lensOrigin). Read from the page on every frame the pointer
    // moved, it made the browser settle the whole page's layout each time.)
    let world: Frame | null = svg.closest<Frame>('[data-lens-frame]')
    while (world && !world.lensOrigin) world = world.parentElement?.closest<Frame>('[data-lens-frame]') ?? null
    let stands: number | null = null // its middle, across, in the board's own px
    const middle = (): number | null => {
      const origin = world?.lensOrigin
      if (origin && stands !== null) return origin.x + stands * origin.scale
      const box = svg.getBoundingClientRect()
      if (!box.width) return null
      const x = box.left + box.width / 2
      if (origin) stands = (x - origin.x) / origin.scale
      return x
    }
    const sized = new ResizeObserver(() => { stands = null })
    sized.observe(svg)
    let pointerX: number | null = null
    let frame = 0
    const aim = () => {
      frame = 0
      if (!running || pointerX === null) return
      const x = middle()
      if (x === null) return
      const dx = gsap.utils.clamp(-1, 1, (pointerX - x) / (window.innerWidth / 2))
      turn(dx * 3)
      lean(dx * 3)
    }
    const look = (event: PointerEvent) => {
      pointerX = event.clientX
      if (!frame) frame = requestAnimationFrame(aim)
    }
    window.addEventListener('pointermove', look, { passive: true })

    // Rest while out of sight, while the board is dragged, at the rim, or on
    // a modest device (html[data-quality="lite"]: still once assembled).
    let visible = true
    const html = document.documentElement
    const block = svg.closest('[data-lens]')
    const update = () => {
      const next = visible && !html.hasAttribute('data-dragging') && !block?.hasAttribute('data-rim') && html.dataset.quality !== 'lite'
      if (next === running) return
      running = next
      for (const tween of [...loops, calls.blink, calls.shimmer]) {
        if (running) tween?.resume()
        else tween?.pause()
      }
    }
    const sight = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      update()
    })
    sight.observe(svg)
    const drags = new MutationObserver(update)
    drags.observe(html, { attributes: true, attributeFilter: ['data-dragging', 'data-quality'] })
    update()
    if (block) drags.observe(block, { attributes: true, attributeFilter: ['data-rim'] })

    return () => {
      window.removeEventListener('pointermove', look)
      cancelAnimationFrame(frame)
      sized.disconnect()
      sight.disconnect()
      drags.disconnect()
      intro.kill()
      for (const tween of [...loops, calls.blink, calls.shimmer]) tween?.kill()
    }
  }, { threshold: 0.2 })

  // The exploded view: the active facet steps out along the line from the
  // middle of the dino through its own centre; 'all' moves every facet.
  useEffect(() => {
    if (reducedMotion || !ready.current) return
    const facets = root.current?.querySelectorAll<SVGPolygonElement>('.dino__facet') ?? []
    facets.forEach(facet => {
      const out = active === 'all' || (active && facet.dataset.section === active)
      const name = facet.dataset.name ?? ''
      const [cx, cy] = OFFSETS[name] ?? [0, 0]
      const reach = active === 'all' ? 26 * (SPREAD[name] ?? 1) : 18
      gsap.to(facet, { x: out ? cx * reach : 0, y: out ? cy * reach : 0, duration: out ? 0.4 : 0.5, ease: out ? 'steps(4)' : 'power3.out', overwrite: 'auto' })
    })
  }, [active, reducedMotion])

  // A tap has no hover to step its facet out with, and a finger lifting
  // counts as leaving: the facet tapped is held out while the board leaves.
  const held = useRef(0)
  useEffect(() => () => window.clearTimeout(held.current), [])
  const hold = (id: string) => {
    window.clearTimeout(held.current)
    onActive?.(id)
    held.current = window.setTimeout(() => onActive?.(null), TAP_HOLD)
  }
  // A click flashes the chosen facet on its way out.
  const flash = (name: string) => {
    if (reducedMotion) return
    const polygon = root.current?.querySelector(`.dino__facet[data-name="${name}"]`)
    if (!polygon) return
    gsap.fromTo(polygon, { fillOpacity: 0.2 }, { fillOpacity: 1, duration: 0.3, ease: 'steps(3)', clearProps: 'fill-opacity' })
  }

  const facet = (item: Facet) => {
    const link = links[item.name]
    return (
      <polygon
        key={item.name}
        className={`dino__facet${link && active === link.id ? ' is-active' : ''}`}
        points={item.points}
        fill={item.fill}
        stroke={item.fill}
        data-fill={item.fill}
        data-name={item.name}
        data-section={link?.id}
        style={link ? { '--sec': link.color } : undefined}
      />
    )
  }
  // The links are a still copy of the facets laid over the drawing, so a
  // facet stepping out (or the dino floating and turning) never slides away
  // from under the pointer and flickers the choice.
  const linked = FACETS.filter(item => links[item.name])

  return (
    <svg ref={root} className={`dino ${className}`} viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} role="img" aria-label="An origami dinosaur" data-lens-bow="" data-active={active ?? undefined}>
      <defs>
        {/* "Everything": every section's colour at once, in hard bands. */}
        <linearGradient id="dino-all" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0.25" stopColor="#265191" /><stop offset="0.25" stopColor="#f9c2b9" />
          <stop offset="0.5" stopColor="#f9c2b9" /><stop offset="0.5" stopColor="#f0dda5" />
          <stop offset="0.75" stopColor="#f0dda5" /><stop offset="0.75" stopColor="#276434" />
        </linearGradient>
      </defs>
      <g className="dino__body">
        {FACETS.filter(item => !item.head).map(facet)}
        <g className="dino__head">
          {FACETS.filter(item => item.head).map(facet)}
          {EYES.map(([cx, cy, on]) => {
            // An eye takes the ink of the colour its facet is showing, so it
            // never sinks into it (light on graphite, dark on yellow…).
            const link = links[on]
            const lit = link && (active === link.id || active === 'all')
            return <circle key={cx} className="dino__eye" cx={cx} cy={cy} r={EYE_R} style={lit && link.ink ? { '--eye': link.ink } : undefined} />
          })}
        </g>
      </g>
      {SPARKS.map(([x, y]) => <rect key={`${x},${y}`} className="dino__spark" data-bow="none" x={x - 7} y={y - 7} width="14" height="14" />)}
      {linked.length > 0 && (
        <g className="dino__hits" data-bow="rest" onPointerLeave={() => onActive?.(null)}>
          {linked.map(item => {
            const link = links[item.name]
            return (
              <a key={item.name} href={link.href} tabIndex={-1} aria-hidden="true" onPointerEnter={() => onActive?.(link.id)} onClick={event => {
                if ((event.nativeEvent as PointerEvent).pointerType === 'touch') hold(link.id)
                flash(item.name)
              }}>
                <polygon className="dino__hit" points={item.points} data-name={item.name} />
              </a>
            )
          })}
        </g>
      )}
    </svg>
  )
}
