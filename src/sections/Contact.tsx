import { useEffect, useRef } from 'react'
import { Arrow } from '../ui/Arrow'
import { PROFILE, CONTACT } from '../content/profile'
import { DOCUMENTS } from '../content/experience'

// The address, broken where it reads: the name, then @host.tld
const [user, host] = CONTACT.email.split('@')
// (Its longer line in characters, for the first paint's size estimate:
// sections.css. The host line starts with the @.)
const LONGEST = Math.max(user.length, host.length + 1)

/**
 * Sizes the address to its column as it really renders, whatever the face:
 * its longer line fills --contact-mail-fill of the column's width, never
 * taller than --contact-mail-max-h (sections.css). Written to --mail-size
 * once per resize or font load, never per frame.
 */
// The fitted size is written again only when it moves by at least this (px).
const MAIL_FIT_STEP_PX = 1

function useFitMail() {
  const mail = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    const el = mail.current
    const section = el?.closest('.contact')
    if (!el || !section) return undefined
    let last = 0
    const fit = () => {
      const lines = [...el.querySelectorAll<HTMLElement>('.contact__line')]
      // (Centred grid items take their content's width: the text's own, before any bend.)
      const widest = Math.max(...lines.map(line => line.offsetWidth))
      const column = el.clientWidth
      if (!widest || !column) return
      const style = getComputedStyle(section)
      const fill = parseFloat(style.getPropertyValue('--contact-mail-fill')) || 0.72
      const probe = document.createElement('div')
      probe.style.cssText = 'position:absolute;visibility:hidden;height:var(--contact-mail-max-h)'
      section.appendChild(probe)
      const tallest = probe.offsetHeight || Infinity
      probe.remove()
      const now = parseFloat(getComputedStyle(el).fontSize)
      const size = Math.min(tallest, (now * column * fill) / widest)
      // (Line widths are whole pixels, so the answer jitters by a fraction
      // each pass: only a real change is written, or every write would
      // resize the lines again and the lens would never come to rest.)
      if (Math.abs(size - last) < MAIL_FIT_STEP_PX) return
      last = size
      el.style.setProperty('--mail-size', `${size.toFixed(1)}px`)
    }
    fit()
    document.fonts?.ready.then(fit)
    // (The section for its width; the lines for their face changing.)
    const sizes = new ResizeObserver(fit)
    sizes.observe(section)
    for (const line of el.querySelectorAll('.contact__line')) sizes.observe(line)
    return () => sizes.disconnect()
  }, [])
  return mail
}

/** The end: the email as the biggest type on the board, and every other way in. */
export default function Contact({ onOpenDocument }: { onOpenDocument?: (id: string, from: HTMLElement) => void }) {
  const mail = useFitMail()
  return (
    <footer id="contact" className="contact" data-screen="paper" data-cluster-key="contact" data-cluster-name="Contact" aria-labelledby="contact-title">
      <p className="label" data-lens="words" data-r="scramble">[06] contact — say hello</p>
      <h2 id="contact-title" className="sr-only">Contact</h2>

      <a ref={mail} className="contact__mail display" href={`mailto:${CONTACT.email}`} aria-label={`Email ${CONTACT.email}`} data-cursor="arrow" style={{ '--longest': LONGEST }}>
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
