// The origami dino from src/assets/brand/dino-icon.png (457 × 523), traced
// facet by facet from its colour regions. `head` facets turn with the eyes.
// Each facet has a name, so the home plate can hang a section on it, and a
// `pin`: a point well inside it where a callout's leader line starts.
export interface Facet {
  name: string
  /** Its corners, as an SVG points list. */
  points: string
  fill: string
  /** Turns with the eyes. */
  head?: boolean
  /** A point well inside it, where a callout's leader line starts. */
  pin: [number, number]
}

export const FACETS: Facet[] = [
  { name: 'tail', points: '1,474 93,111 127,357', fill: '#6DAC6A', pin: [78, 330] },
  { name: 'foot', points: '127,360 150,518 3,478', fill: '#B0D680', pin: [98, 462] },
  { name: 'body', points: '124,303 238,436 236,508 151,520 120,305', fill: '#86BB71', pin: [180, 440] },
  { name: 'leg', points: '244,270 284,267 301,501 237,510', fill: '#599B5E', pin: [266, 330] },
  // (The crown's lower half, folded off along the crease from its back
  // corner to its tip: the slice the contributions hang on.)
  { name: 'crown', points: '250,1 360,144 244,269', fill: '#6DAC6A', head: true, pin: [292, 112] },
  { name: 'jaw', points: '360,144 414,249 411,255 244,269', fill: '#7DB86F', head: true, pin: [362, 228] },
  { name: 'snout', points: '455,108 417,252 253,3', fill: '#B0D680', head: true, pin: [395, 120] },
  { name: 'face', points: '94,108 247,2 248,42 237,437 120,297', fill: '#ACD57D', head: true, pin: [160, 235] },
]
// Each eye, and the facet it sits on (its colour decides the eye's).
export const EYES: [number, number, string][] = [[199.5, 148.5, 'face'], [300.5, 148.5, 'crown']]
export const EYE_R = 16.5
// The drawing's box, with room around the dino for the sparkles.
export const VIEW = { x: -60, y: -60, w: 577, h: 683 }
// The middle of the dino: an exploded view pushes facets away from here.
export const CENTRE: [number, number] = [228, 280]

const parse = (points: string): number[][] => points.split(' ').map(pair => pair.split(',').map(Number))

/** A facet's corners as [[x, y], …]. */
export const corners = (facet: Facet): number[][] => parse(facet.points)

/** The centre of a facet's corners. */
export function centroid(facet: Facet): number[] {
  const list = corners(facet)
  return [0, 1].map(axis => list.reduce((sum, point) => sum + point[axis], 0) / list.length)
}

/**
 * The crease pattern: every facet edge, extended far past both ends, as if
 * the paper were unfolded flat behind the figure. Near-duplicate lines (two
 * facets sharing an edge) are drawn once. Returns [x1, y1, x2, y2] lines.
 */
export function creases(reach = 2400): number[][] {
  const lines: { angle: number; offset: number; at: number[] }[] = []
  for (const facet of FACETS) {
    const list = corners(facet)
    list.forEach((a, index) => {
      const b = list[(index + 1) % list.length]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const length = Math.hypot(dx, dy)
      if (length < 20) return
      const ux = dx / length
      const uy = dy / length
      const angle = Math.atan2(uy, ux)
      // The line's distance from the origin, to compare with the others.
      const offset = a[0] * -uy + a[1] * ux
      const same = lines.some(line => Math.abs(Math.sin(line.angle - angle)) < 0.03 && Math.abs(Math.abs(line.offset) - Math.abs(offset)) < 6)
      if (same) return
      lines.push({ angle, offset, at: [a[0] - ux * reach, a[1] - uy * reach, b[0] + ux * reach, b[1] + uy * reach] })
    })
  }
  return lines.map(line => line.at.map(value => Math.round(value)))
}
