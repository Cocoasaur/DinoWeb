import { useRef, useState, type ComponentPropsWithoutRef } from 'react'
import { useEnter } from '../hooks/useEnter'
import './photo.css'

/**
 * A picture the lens draws on the glass (data-bent: pictures.js). It loads
 * once it first comes into view and shows as soon as it is decoded, fading
 * in on the glass: no pixel steps. (The class stays `pm`, and data-state
 * `blank` → `sharp`: pictures.js reads both; data-first lets the lens make
 * its texture ahead, behind the loading screen.)
 */
type PhotoProps = { src: string; alt?: string } & Omit<ComponentPropsWithoutRef<'figure'>, 'children'>

export function Photo({ src, alt = '', className = '', ...rest }: PhotoProps) {
  const root = useRef<HTMLElement>(null)
  const [state, setState] = useState<'blank' | 'sharp'>('blank')

  useEnter(root, () => {
    let alive = true
    const image = root.current?.querySelector('img')
    if (!image) return undefined
    image.src = src
    image.decode().catch(() => {}).then(() => { if (alive) setState('sharp') })
    return () => { alive = false }
  })

  return (
    <figure ref={root} className={`pm ${className}`} data-state={state} data-first={src} {...rest}>
      <img alt={alt} decoding="async" draggable={false} />
    </figure>
  )
}
