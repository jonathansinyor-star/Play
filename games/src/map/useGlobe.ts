import { useEffect, useRef, useState } from 'react'
import { Globe } from './globe'
import { Overlay } from './overlay'

/** Puts the globe in a page element and loads its pictures. */
export function useGlobe(onMove: () => void) {
  const stage = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const globe = useRef<Globe | null>(null)
  const overlay = useRef<Overlay | null>(null)
  const moved = useRef(onMove)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    moved.current = onMove
  })

  useEffect(() => {
    let instance: Globe
    try {
      instance = new Globe(stage.current!)
    } catch {
      setStatus('failed')
      return
    }
    const marks = new Overlay(instance, stage.current!, () => card.current)
    globe.current = instance
    overlay.current = marks
    instance.onFrame = () => marks.update()
    instance.onMove = () => moved.current()
    let active = true
    instance.load('./textures/').then(
      () => active && setStatus('ready'),
      () => active && setStatus('failed'),
    )
    return () => {
      active = false
      marks.destroy()
      instance.dispose()
    }
  }, [])

  return { stage, card, globe, overlay, status }
}
