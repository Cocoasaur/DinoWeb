import { Stage } from '../components/Stage'
import { SystemStack } from '../components/SystemStack'
import { DepthRail } from '../components/DepthRail'
import { TopBar } from '../components/TopBar'
import { PROFILE, MANIFESTO } from '../content/profile'
import './hero.css'

export default function Hero() {
  return (
    <section id="top" className="hero" aria-labelledby="hero-title">
      <TopBar />

      <Stage className="hero__body">
        <div className="hero__copy">
          <p className="hero__eyebrow meta">
            <span className="hero__chip">Z:00</span>
            <span>{PROFILE.role}</span>
            <span aria-hidden="true">/</span>
            <span>{PROFILE.location}</span>
          </p>
          <h1 id="hero-title" className="hero__title">
            <span className="sr-only">{PROFILE.shortName}: </span>
            Logic meets <em className="mark">imagination.</em>
          </h1>
          <p className="hero__intro">{MANIFESTO.intro}</p>
          <div className="hero__actions">
            <a className="plate-button" href="#works">See selected works <span aria-hidden="true">↓</span></a>
            <a className="plate-button plate-button--ghost" href="#contact">Say hello</a>
          </div>
        </div>

        <div className="hero__stack">
          <SystemStack />
        </div>

        <DepthRail active="00" />
      </Stage>

      <footer className="hero__telemetry meta">
        <span>[{PROFILE.coordinates.label}]</span>
        <span>{PROFILE.study} · {PROFILE.graduation}</span>
        <span>Replies in 24–48 hours</span>
        <span className="hero__version">v2 / {PROFILE.versionTag}</span>
      </footer>
    </section>
  )
}
