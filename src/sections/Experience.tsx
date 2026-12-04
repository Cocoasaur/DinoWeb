import { Arrow } from '../ui/Arrow'
import { LEADERSHIP, DOCUMENTS } from '../content/experience'

/**
 * Experience: the roles JL has held and the recognition earned outside
 * class, as one ruled ledger, closed by the résumé and CV (each opens full
 * screen: DocView).
 */
export default function Experience({ onOpenDocument }: { onOpenDocument?: (id: string, from: HTMLElement) => void }) {
  return (
    <section id="experience" className="exp" data-screen="green" data-cluster-key="experience" data-cluster-name="Experience" aria-labelledby="experience-title">
      <p className="label" data-lens="words" data-r="scramble">[02] experience — roles & recognition</p>
      <h2 id="experience-title" className="exp__title display" data-lens="words" data-r="chars">Experience</h2>

      <ol className="exp__rows">
        {LEADERSHIP.map((entry, at) => (
          <li key={entry.id} className="exp__row" data-lens="words" data-r="lines" data-rule={at === LEADERSHIP.length - 1 ? 'top bottom' : 'top'}>
            <span className="label">{entry.dates}</span>
            <span className="exp__what">{entry.role}{entry.points[0] && <span className="exp__note">{entry.points[0]}</span>}</span>
            <span className="exp__where">{entry.organization}</span>
          </li>
        ))}
      </ol>

      <p className="exp__docs" data-lens="words" data-r="lines">
        {DOCUMENTS.map(item => (
          <a key={item.label} className="link" href={item.href} download={item.filename} data-doc-link={item.id} data-cursor="plus" onClick={event => {
            if (!onOpenDocument) return
            event.preventDefault()
            onOpenDocument(item.id, event.currentTarget)
          }}>
            <span data-zoom-on="">{item.label.toLowerCase()}</span> <span className="label">view · {item.pages}p</span> <Arrow />
          </a>
        ))}
      </p>
    </section>
  )
}
