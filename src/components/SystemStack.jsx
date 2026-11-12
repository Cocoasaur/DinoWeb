import { Layer } from './Stage'
import './system-stack.css'

// The hero centrepiece: four plates of a software system, drawn in code so
// every plate is its own depth plane. Each plate's top face is authored as a
// flat 200 x 200 plan and projected with one isometric matrix. Moving a shape
// by (-h, -h) in plan space lifts it straight up by h on screen, which is how
// boxes and drums get their height without leaving plan coordinates.
const ISO = 'matrix(0.866 0.5 -0.866 0.5 0 0)'
const GAP = 128
const VIEW = '-250 -16 500 666'
const VIEW_TOP = 16
const VIEW_HEIGHT = 666
const PLATE = 200
const THICKNESS = 14

const ink = 'var(--ink)'
const sheet = 'var(--sheet)'
const ice = 'var(--ice)'
const icePale = 'var(--ice-pale)'
const iceDeep = 'var(--ice-deep)'
const accent = 'var(--accent)'

function Shape({ as: Tag = 'path', fill = 'none', stroke = ink, weight = 1.25, opacity, ...rest }) {
  return (
    <Tag
      style={{ fill, stroke, strokeWidth: weight, opacity }}
      vectorEffect="non-scaling-stroke"
      strokeLinejoin="round"
      strokeLinecap="round"
      {...rest}
    />
  )
}

function Box({ x, y, w, d, h, top = sheet, left = icePale, right = ice, stroke = ink }) {
  return (
    <g>
      <Shape as="polygon" fill={left} stroke={stroke} points={`${x},${y + d} ${x + w},${y + d} ${x + w - h},${y + d - h} ${x - h},${y + d - h}`} />
      <Shape as="polygon" fill={right} stroke={stroke} points={`${x + w},${y} ${x + w},${y + d} ${x + w - h},${y + d - h} ${x + w - h},${y - h}`} />
      <Shape as="rect" fill={top} stroke={stroke} x={x - h} y={y - h} width={w} height={d} />
    </g>
  )
}

function Drum({ cx, cy, r = 17, h, top = sheet, side = icePale, stroke = ink }) {
  const k = r * Math.SQRT1_2
  return (
    <g>
      <Shape as="circle" fill={side} stroke={stroke} cx={cx} cy={cy} r={r} />
      <Shape as="polygon" fill={side} stroke="none" points={`${cx + k},${cy - k} ${cx + k - h},${cy - k - h} ${cx - k - h},${cy + k - h} ${cx - k},${cy + k}`} />
      <Shape stroke={stroke} d={`M${cx + k} ${cy - k}l${-h} ${-h}M${cx - k} ${cy + k}l${-h} ${-h}`} />
      <Shape as="circle" fill={top} stroke={stroke} cx={cx - h} cy={cy - h} r={r} />
    </g>
  )
}

function Plate({ level, top, left, right, children }) {
  return (
    <svg className="stack__svg" viewBox={VIEW} aria-hidden="true" focusable="false">
      <g transform={`translate(0 ${level * GAP})`}>
        <Shape as="polygon" fill={left} points={`-173.2,100 0,200 0,${PLATE + THICKNESS} -173.2,${100 + THICKNESS}`} />
        <Shape as="polygon" fill={right} points={`0,200 173.2,100 173.2,${100 + THICKNESS} 0,${PLATE + THICKNESS}`} />
        <g transform={ISO}>
          <Shape as="rect" fill={top} width={PLATE} height={PLATE} />
          {children}
        </g>
      </g>
    </svg>
  )
}

function InterfacePlate() {
  return (
    <Plate level={0} top={sheet} left={icePale} right={ice}>
      <Shape as="rect" x="20" y="20" width="160" height="160" rx="3" />
      <Shape d="M20 40H180" />
      {[31, 40, 49].map(cx => <Shape key={cx} as="circle" fill={ink} stroke="none" cx={cx} cy="30" r="2.4" />)}
      <Shape as="rect" fill={icePale} x="29" y="49" width="34" height="122" />
      {[60, 74, 88].map(y => <Shape key={y} as="rect" fill={iceDeep} stroke="none" x="35" y={y} width="22" height="5" />)}
      <Box x={78} y={56} w={94} d={50} h={8} top={accent} left={ice} right={iceDeep} />
      {[[120, 72], [132, 92], [144, 54]].map(([y, w]) => <Shape key={y} as="rect" fill={ink} stroke="none" opacity={0.28} x="74" y={y} width={w} height="5" />)}
      <Box x={76} y={158} w={36} d={14} h={4} top={ink} left={ice} right={iceDeep} />
      <Box x={120} y={158} w={36} d={14} h={4} />
    </Plate>
  )
}

function LogicPlate() {
  const traces = ['M100 14V60H150V110', 'M186 40H132V78', 'M14 110H70V160H120V186', 'M30 186V140']
  const nodes = [[100, 14], [150, 110], [186, 40], [132, 78], [14, 110], [120, 186], [30, 186], [30, 140], [186, 150], [60, 168]]
  return (
    <Plate level={1} top={icePale} left={ice} right={iceDeep}>
      {traces.map(d => <Shape key={d} d={d} weight={1.5} />)}
      {/* The live signal: ink underlay keeps the accent legible on ice. */}
      <Shape d="M186 150H152V132H110V168H60" weight={6} />
      <Shape d="M186 150H152V132H110V168H60" stroke={accent} weight={3} />
      {nodes.map(([cx, cy]) => <Shape key={`${cx}-${cy}`} as="circle" fill={sheet} cx={cx} cy={cy} r="3.6" />)}
      <Box x={160} y={18} w={22} d={22} h={6} />
      <Box x={120} y={90} w={34} d={34} h={10} top={ink} left={ice} right={iceDeep} />
      <Box x={38} y={104} w={24} d={24} h={6} />
    </Plate>
  )
}

function DataPlate() {
  // Back to front, so nearer drums overlap farther ones.
  const drums = [
    [124, 36, 12], [168, 36, 22], [124, 80, 26], [36, 124, 16], [168, 80, 10], [80, 124, 28],
    [124, 124, 12, true], [36, 168, 24], [168, 124, 30], [80, 168, 10], [124, 168, 20], [168, 168, 14],
  ]
  return (
    <Plate level={2} top={ice} left={iceDeep} right="#6f97d6">
      {drums.map(([cx, cy, h, live]) => (
        <Drum key={`${cx}-${cy}`} cx={cx} cy={cy} h={h} top={live ? accent : sheet} side={icePale} />
      ))}
    </Plate>
  )
}

function FoundationPlate() {
  const dots = []
  for (let u = 16; u < PLATE; u += 21) for (let v = 16; v < PLATE; v += 21) dots.push([u, v])
  const deep = { top: '#16376a', left: '#0f2a55', right: '#07162f', stroke: ice }
  return (
    <Plate level={3} top={ink} left="#0f2a55" right="#07162f">
      {dots.map(([u, v]) => <Shape key={`${u}-${v}`} as="circle" fill={ice} stroke="none" opacity={0.5} cx={u} cy={v} r="1.5" />)}
      <Box x={112} y={22} w={58} d={40} h={18} {...deep} />
      <Box x={24} y={118} w={44} d={58} h={26} {...deep} />
      <Box x={118} y={118} w={56} d={56} h={12} {...deep} />
      <Box x={140} y={140} w={14} d={14} h={16} top={accent} left="#0f2a55" right="#07162f" stroke={ice} />
    </Plate>
  )
}

// Far to near. Depth is the parallax travel in pixels.
const PLATES = [
  { id: 'foundation', index: '04', label: 'Foundation', depth: 6, Art: FoundationPlate },
  { id: 'data', index: '03', label: 'Data', depth: 14, Art: DataPlate },
  { id: 'logic', index: '02', label: 'Logic', depth: 22, Art: LogicPlate },
  { id: 'interface', index: '01', label: 'Interface', depth: 32, Art: InterfacePlate },
]

export function SystemStack() {
  return (
    <div className="stack" role="img" aria-label="An exploded stack of four plates: interface, logic, data and foundation.">
      <Layer depth={0} className="stack__layer">
        <svg className="stack__svg" viewBox={VIEW} aria-hidden="true" focusable="false">
          <g transform={`translate(0 ${3 * GAP + 16})`}>
            <g transform={ISO}>
              <Shape as="rect" fill={ink} stroke="none" opacity={0.1} x="10" y="10" width={PLATE} height={PLATE} />
              <Shape as="circle" stroke="var(--line)" cx="100" cy="100" r="140" />
              <Shape as="circle" stroke="var(--line)" cx="100" cy="100" r="172" strokeDasharray="2 7" />
              <Shape as="circle" stroke="var(--line)" cx="100" cy="100" r="204" />
            </g>
          </g>
        </svg>
      </Layer>
      {PLATES.map(({ id, index, label, depth, Art }, order) => (
        <Layer key={id} depth={depth} className="stack__layer">
          <div className="stack__plate" style={{ '--order': order }}>
            <Art />
            <span
              className="stack__tag meta"
              style={{ top: `${(((3 - order) * GAP + 107 + VIEW_TOP) / VIEW_HEIGHT) * 100}%` }}
            >
              <span className="stack__tag-dot" />
              <span>{index}</span>
              <span>{label}</span>
            </span>
          </div>
        </Layer>
      ))}
    </div>
  )
}
