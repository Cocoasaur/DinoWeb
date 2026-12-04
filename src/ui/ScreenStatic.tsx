import type { Ref } from 'react'
import { Static, type StaticHandle } from './Static'

/**
 * The whole glass full of static, for cutting from one screen to another
 * (the board and a project, a certificate or a document). It sits above
 * everything on the screen; `ref.current.cut(swap)` runs one cut.
 */
export function ScreenStatic({ ref }: { ref?: Ref<StaticHandle> }) {
  return <Static ref={ref} className="screen-static" />
}
