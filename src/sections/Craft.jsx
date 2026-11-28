import { MANIFESTO } from '../content/profile'

/**
 * How JL works: one big line, then the four principles, each a numbered
 * headline in light display type with its explanation in mono beneath.
 */
export default function Craft() {
  return (
    <section id="craft" className="craft" data-screen="green" data-cluster-key="craft" data-cluster-name="Craft" aria-labelledby="craft-title">
      <p className="label" data-lens="words" data-r="scramble">[02] craft — how i work</p>
      <h2 id="craft-title" className="craft__title display" data-lens="words" data-r="chars">Craft</h2>
      <ol className="craft__list">
        {MANIFESTO.principles.map(principle => (
          <li key={principle.index} className="craft__item" data-rule="top">
            <span className="craft__index display" data-lens="words" data-r="chars">{principle.index}</span>
            <div className="craft__text">
              <h3 className="craft__head display display--light" data-lens="words" data-r="lines">{principle.title}</h3>
              <p data-lens="words" data-r="lines">{principle.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
