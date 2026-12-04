// Inline styles may set CSS custom properties (style={{ '--files': 4 }}):
// the stylesheets read them.
import 'react'

declare module 'react' {
  interface CSSProperties {
    [variable: `--${string}`]: string | number | undefined
  }
}
