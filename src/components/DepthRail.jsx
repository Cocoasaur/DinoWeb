import './depth-rail.css'

// The five acts as stops along the Z axis. The site reads as a stack you
// travel through, so navigation is a depth gauge rather than a menu bar.
const LAYERS = [
  { index: '00', label: 'Intro', href: '#top' },
  { index: '01', label: 'Craft', href: '#craft' },
  { index: '02', label: 'Works', href: '#works' },
  { index: '03', label: 'Arsenal', href: '#arsenal' },
  { index: '04', label: 'Signal', href: '#contact' },
]

export function DepthRail({ active = '00' }) {
  return (
    <nav className="rail" aria-label="Sections">
      <span className="rail__axis meta" aria-hidden="true">Z</span>
      <ol className="rail__stops">
        {LAYERS.map(layer => (
          <li key={layer.index}>
            <a className="rail__stop meta" href={layer.href} aria-current={layer.index === active ? 'true' : undefined}>
              <span className="rail__index">{layer.index}</span>
              <span className="rail__label">{layer.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}
