import { useEffect, useRef, useState } from 'react'
import type { LatLon } from '../map/geo'
import { Streets, type Marks, type Padding } from './streets'

interface Props {
  marks: Marks
  /** Points to bring into view. Without them the whole country is shown. */
  frame?: LatLon[]
  padding?: Padding
  /** Any change shows the frame again. */
  view: string
  onTap?: (at: LatLon) => void
  label: string
}

const EVEN: Padding = { top: 16, right: 16, bottom: 16, left: 16 }

export function StreetMap({ marks, frame, padding = EVEN, view, onTap, label }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const streets = useRef<Streets | null>(null)
  const [failed, setFailed] = useState(false)
  const [keyboard, setKeyboard] = useState(false)

  useEffect(() => {
    try {
      streets.current = new Streets(root.current!)
    } catch {
      setFailed(true)
      return
    }
    const sizes = new ResizeObserver(() => streets.current?.resize())
    sizes.observe(root.current!)
    return () => {
      sizes.disconnect()
      streets.current?.dispose()
      streets.current = null
    }
  }, [])

  useEffect(() => {
    if (streets.current) streets.current.onTap = (at) => onTap?.(at)
  }, [onTap])

  useEffect(() => {
    void streets.current?.show(marks)
  }, [marks])

  useEffect(() => {
    if (frame?.length) streets.current?.frame(frame, padding)
    else streets.current?.home(padding, false)
    // Only when asked, so that a player who looks around is left alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  if (failed) return <p className="map-failed">הדפדפן הזה לא מצליח להציג את המפה. נסו לעדכן אותו או לפתוח באחר.</p>
  return (
    <div
      className="street-map"
      role="application"
      aria-label={label}
      onPointerDown={() => setKeyboard(false)}
      onKeyDown={(e) => {
        const canvas = (e.target as HTMLElement).tagName === 'CANVAS'
        if (canvas) setKeyboard(true)
        if (canvas && e.key === 'Enter' && streets.current) onTap?.(streets.current.center)
      }}
    >
      <div ref={root} className="street-canvas" />
      {keyboard && onTap && <span className="crosshair middle" aria-hidden="true" />}
      <div className="map-zoom">
        <button onClick={() => streets.current?.zoom(1)} aria-label="הגדלת המפה">
          +
        </button>
        <button onClick={() => streets.current?.zoom(-1)} aria-label="הקטנת המפה">
          −
        </button>
      </div>
    </div>
  )
}
