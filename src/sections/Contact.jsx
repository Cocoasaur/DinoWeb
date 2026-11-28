import { Arrow } from '../ui/Arrow'
import { PROFILE, CONTACT } from '../content/profile'
import { DOCUMENTS } from '../content/experience'

// The address, broken where it reads: the name, then @host.tld
const [user, host] = CONTACT.email.split('@')
// (Its longer line, for fitting it to a phone's column: sections.css. The
// host line is indented 0.6em and starts with the @.)
const LONGEST = Math.max(user.length, host.length + 1 + 0.6)

/** The end: the email as the biggest type on the board, and every other way in. */
export default function Contact({ onOpenDocument }) {
  return (
    <footer id="contact" className="contact" data-screen="paper" data-cluster-key="contact" data-cluster-name="Contact" aria-labelledby="contact-title">
      <p className="label" data-lens="words" data-r="scramble">[06] contact — say hello</p>
      <h2 id="contact-title" className="sr-only">Contact</h2>

      <a className="contact__mail display" href={`mailto:${CONTACT.email}`} aria-label={`Email ${CONTACT.email}`} data-cursor="arrow" style={{ '--longest': LONGEST }}>
        <span className="contact__line" data-lens="words" data-r="chars">{user}</span>
        <span className="contact__line contact__line--host" data-lens="words" data-r="chars" data-delay="0.15">@{host}</span>
      </a>

      <div className="contact__foot" data-rule="top">
        <ul data-lens="words" data-r="lines">
          {CONTACT.socials.map(social => (
            <li key={social.label}><a className="link" href={social.href} target="_blank" rel="noreferrer"><span>{social.label.toLowerCase()}</span> <Arrow /></a></li>
          ))}
        </ul>
        <ul data-lens="words" data-r="lines">
          {DOCUMENTS.map(item => (
            <li key={item.label}><a className="link" href={item.href} download={item.filename} data-doc-link={item.id} data-cursor="plus" onClick={event => {
              if (!onOpenDocument) return
              event.preventDefault()
              onOpenDocument(item.id, event.currentTarget)
            }}><span>{item.label.toLowerCase()}</span> <Arrow /></a></li>
          ))}
        </ul>
        <p className="label" data-lens="words" data-r="lines">{PROFILE.location.split(',')[0].toLowerCase()} · {PROFILE.coordinates.label}<br />{PROFILE.replyTime.toLowerCase()}</p>
        <p className="label contact__year" data-lens="words" data-r="lines">©{new Date().getFullYear()} dinoweb</p>
      </div>
    </footer>
  )
}
