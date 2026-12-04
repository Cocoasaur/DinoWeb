import './cursor.css'

// A 90s cursor set, drawn pixel by pixel like the Windows 95/98 ones: white
// with a black outline, the same in every section. With a mouse, Cursor.tsx
// draws them on the CRT itself, twice the size. Each also becomes an SVG data
// URL in a CSS variable on :root (--cur-arrow, --cur-hand, …) that cursor.css
// uses as the real browser cursor wherever the drawn one is off.
// B: outline (black), W: fill (white), anything else: clear. [map, hotspot x, hotspot y]
/** A cursor: its rows of pixels, and its hotspot. */
export type CursorMap = [rows: string[], x: number, y: number]
export type CursorKind = 'arrow' | 'hand' | 'open' | 'fist' | 'zoom' | 'busy'

export const CURSORS: Record<CursorKind, CursorMap> = {
  arrow: [[
    'B',
    'BB',
    'BWB',
    'BWWB',
    'BWWWB',
    'BWWWWB',
    'BWWWWWB',
    'BWWWWWWB',
    'BWWWWWWWB',
    'BWWWWWWWWB',
    'BWWWWWWWWWB',
    'BWWWWWWBBBBB',
    'BWWWBWWB',
    'BWWBBWWB',
    'BWB..BWWB',
    'BB...BWWB',
    'B.....BWWB',
    '......BWWB',
    '.......BB',
  ], 0, 0],
  hand: [[
    '.....BB',
    '....BWWB',
    '....BWWB',
    '....BWWB',
    '....BWWB',
    '....BWWBBB',
    '....BWWBWWBBB',
    '....BWWBWWBWWBB',
    '.BB.BWWBWWBWWBWB',
    'BWWBBWWWWWWWWBWWB',
    'BWWWBWWWWWWWWWWWB',
    '.BWWBWWWWWWWWWWWB',
    '..BWWWWWWWWWWWWWB',
    '..BWWWWWWWWWWWWB',
    '...BWWWWWWWWWWWB',
    '...BWWWWWWWWWWB',
    '....BWWWWWWWWWB',
    '....BWWWWWWWWWB',
    '.....BWWWWWWWB',
    '.....BBBBBBBBB',
  ], 5, 0],
  open: [[
    '.......BB',
    '...BB.BWWBBB',
    '..BWWBBWWBWWB',
    '..BWWBBWWBWWB.B',
    '...BWWBWWBWWBBWB',
    '...BWWBWWBWWBWWB',
    '.BB.BWWWWWWWBWWB',
    'BWWBBWWWWWWWWWWB',
    'BWWWBWWWWWWWWWB',
    '.BWWWWWWWWWWWWB',
    '..BWWWWWWWWWWWB',
    '..BWWWWWWWWWWB',
    '...BWWWWWWWWWB',
    '....BWWWWWWWB',
    '.....BWWWWWWB',
    '.....BBBBBBBB',
  ], 8, 8],
  fist: [[
    '',
    '',
    '',
    '....BB.BB.BB',
    '...BWWBWWBWWBB',
    '...BWWWWWWWWBWB',
    '..BBWWWWWWWWWWB',
    '.BWBWWWWWWWWWWB',
    '.BWWWWWWWWWWWWB',
    '..BWWWWWWWWWWWB',
    '..BWWWWWWWWWWB',
    '...BWWWWWWWWWB',
    '....BWWWWWWWB',
    '.....BWWWWWWB',
    '.....BBBBBBBB',
  ], 8, 8],
  zoom: [[
    '....BBBBB',
    '..BBWWWWWBB',
    '.BWWWWWWWWWB',
    '.BWWWWBWWWWB',
    'BWWWWWBWWWWWB',
    'BWWWWWBWWWWWB',
    'BWWBBBBBBBWWB',
    'BWWWWWBWWWWWB',
    'BWWWWWBWWWWWB',
    '.BWWWWBWWWWB',
    '.BWWWWWWWWWB',
    '..BBWWWWWBBB',
    '....BBBBBBBBB',
    '...........BBB',
    '............BBB',
    '.............BB',
  ], 6, 6],
  busy: [[
    'BBBBBBBBBBBB',
    'BWWWWWWWWWWB',
    '.BWWWWWWWWB',
    '.BWBWBWBWWB',
    '..BWBWBWWB',
    '...BWBWWB',
    '....BWWB',
    '....BWWB',
    '...BWWBWB',
    '..BWWWWWWB',
    '.BWWWBWBWWB',
    '.BWWBWBWBWB',
    'BWWWWWWWWWWB',
    'BBBBBBBBBBBB',
  ], 6, 7],
}

function toCursor([rows, x, y]: CursorMap): string {
  const width = Math.max(...rows.map(row => row.length))
  const rects = rows.flatMap((row, top) => [...row].map((cell, left) => {
    if (cell !== 'B' && cell !== 'W') return ''
    return `<rect x="${left}" y="${top}" width="1" height="1" fill="${cell === 'B' ? '#000' : '#fff'}"/>`
  })).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${rows.length}" viewBox="0 0 ${width} ${rows.length}" shape-rendering="crispEdges">${rects}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}`
}

if (typeof document !== 'undefined') {
  for (const [name, cursor] of Object.entries(CURSORS)) document.documentElement.style.setProperty(`--cur-${name}`, toCursor(cursor))
}
