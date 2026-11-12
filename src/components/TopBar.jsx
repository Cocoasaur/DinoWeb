import { PROFILE } from '../content/profile'
import { LocalClock } from './LocalClock'
import dinoIcon from '../assets/brand/dino-icon.webp'

export function TopBar() {
  return (
    <header className="topbar">
      <a className="topbar__brand" href="#top" aria-label={`${PROFILE.brand}, back to top`}>
        <img src={dinoIcon} alt="" width="26" height="30" decoding="async" draggable={false} />
        <span className="topbar__name">{PROFILE.brand}</span>
        <span className="topbar__den meta">{PROFILE.den}</span>
      </a>
      <div className="topbar__status meta">
        <span className="topbar__clock"><LocalClock timeZone={PROFILE.timeZone} suffix="PHT" /></span>
        <span className="topbar__open"><span className="topbar__dot" aria-hidden="true" />Open to offers</span>
      </div>
    </header>
  )
}
