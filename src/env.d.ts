// Values the build writes into the code (vite.config.js `define`).

/** The maintenance lock: when on, the site stays on its loading screen. */
declare const __MAINTENANCE__: boolean

/** The loading screen's handle (index.html), there until the site is up. */
interface BootScreen {
  readonly state: string
  fail(reason?: string): void
  /** The percentage shown, from what has loaded (0…1). */
  progress(fraction: number): void
  /** The app is up: the screen lifts. */
  done(): void
  /** Every section is in: the lifted screen may leave the page. */
  settled(): void
}

interface Window {
  __boot?: BootScreen
  /** Set once the loading screen has lifted. */
  __booted?: boolean
}
