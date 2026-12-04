import { TRAINING } from '../content/experience'
import { two } from '../ui/format'

const CARDS = TRAINING.filter(item => item.image)
/**
 * What JL has learned on paper: every certificate as a card on a staggered
 * grid (each caption has room of its own), with the rest listed. Clicking a
 * certificate zooms into it, full screen (CertView).
 */
export default function Certificates({ onOpen }: { onOpen?: (index: number, from: HTMLElement) => void }) {
  const rest = TRAINING.filter(item => !item.image)
  return (
    <section id="certificates" className="certs" data-screen="butter" data-cluster-key="certificates" data-cluster-name="Certificates" aria-labelledby="certs-title">
      <p className="label" data-lens="words" data-r="scramble">[04] certificates — {two(TRAINING.length)}</p>
      <h2 id="certs-title" className="certs__title display" data-lens="words" data-r="chars">Certs</h2>
      <div className="certs__cards">
        {CARDS.map((item, index) => {
          return (
            <figure key={item.image} className="certs__card" data-cert={index} data-r="pop">
              <button type="button" className="certs__open" data-lens="" onClick={event => onOpen?.(index, event.currentTarget)} aria-label={`View the ${item.title} certificate`} data-cursor="plus">
                <img src={item.image} alt={`${item.title} certificate from ${item.issuer}`} loading="lazy" draggable={false} data-bent="cert" />
              </button>
              <figcaption data-lens="words">
                <span className="label">{item.date}</span>
                <span>{item.title}</span>
                <span className="certs__issuer">{item.issuer}</span>
              </figcaption>
            </figure>
          )
        })}
      </div>
      {rest.length > 0 && (
        <ul className="certs__rest label" data-lens="words" data-r="lines" data-rule="top">
          {rest.map(item => <li key={`${item.title} ${item.date}`}>{item.title} — {item.issuer}, {item.date}</li>)}
        </ul>
      )}
    </section>
  )
}
