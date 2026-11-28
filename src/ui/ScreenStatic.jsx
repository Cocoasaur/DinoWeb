import { Static } from './Static'

/**
 * The whole glass full of static, for cutting from one screen to another
 * (the board and a project, a certificate or a document). It sits above
 * everything on the screen; `ref.current.cut(swap)` runs one cut.
 */
export function ScreenStatic({ ref }) {
  return <Static ref={ref} className="screen-static" />
}
