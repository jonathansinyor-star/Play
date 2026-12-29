import { useEffect, useRef, useState } from 'react'
import { photoUrl } from './content'

const MAX_ZOOM = 6
interface View {
  scale: number
  x: number
  y: number
}
const WHOLE: View = { scale: 1, x: 0, y: 0 }

/** A photo that can be zoomed with the wheel, two fingers, a double click, the buttons or the keyboard. */
export function PhotoView({ id, ratio }: { id: string; ratio: number }) {
  const frame = useRef<HTMLDivElement>(null)
  const [view, setView] = useState(WHOLE)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [attempt, setAttempt] = useState(0)
  const fingers = useRef(new Map<number, { x: number; y: number }>())

  /** Keeps the photo from being dragged out of its frame. */
  const limit = ({ scale, x, y }: View): View => {
    const box = frame.current!
    const wide = Math.min(box.clientWidth, box.clientHeight * ratio)
    const spareX = Math.max(0, (wide * scale - box.clientWidth) / 2)
    const spareY = Math.max(0, ((wide / ratio) * scale - box.clientHeight) / 2)
    return { scale, x: Math.min(spareX, Math.max(-spareX, x)), y: Math.min(spareY, Math.max(-spareY, y)) }
  }
  /** Zooms while the point under the pointer stays where it is. */
  const zoomAt = (factor: number, clientX?: number, clientY?: number) =>
    setView((v) => {
      const box = frame.current!.getBoundingClientRect()
      const px = clientX === undefined ? 0 : clientX - box.left - box.width / 2
      const py = clientY === undefined ? 0 : clientY - box.top - box.height / 2
      const scale = Math.min(MAX_ZOOM, Math.max(1, v.scale * factor))
      const change = scale / v.scale
      return limit({ scale, x: px - (px - v.x) * change, y: py - (py - v.y) * change })
    })
  const zoom = useRef(zoomAt)
  useEffect(() => {
    zoom.current = zoomAt
  })

  useEffect(() => {
    const box = frame.current!
    // React listens to the wheel passively, and then the page would scroll too.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoom.current(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)), e.clientX, e.clientY)
    }
    box.addEventListener('wheel', onWheel, { passive: false })
    const sizes = new ResizeObserver(() => setView(WHOLE))
    sizes.observe(box)
    return () => {
      box.removeEventListener('wheel', onWheel)
      sizes.disconnect()
    }
  }, [])

  const move = (e: React.PointerEvent) => {
    const before = fingers.current.get(e.pointerId)
    if (!before) return
    const others = [...fingers.current].filter(([key]) => key !== e.pointerId).map(([, p]) => p)
    const now = { x: e.clientX, y: e.clientY }
    fingers.current.set(e.pointerId, now)
    if (others.length) {
      const [other] = others
      const spread = (p: { x: number; y: number }) => Math.hypot(p.x - other.x, p.y - other.y)
      zoomAt(spread(now) / Math.max(1, spread(before)), (now.x + other.x) / 2, (now.y + other.y) / 2)
    }
    const share = others.length ? 2 : 1
    setView((v) => limit({ ...v, x: v.x + (now.x - before.x) / share, y: v.y + (now.y - before.y) / share }))
  }
  const lift = (e: React.PointerEvent) => fingers.current.delete(e.pointerId)

  const onKey = (e: React.KeyboardEvent) => {
    const step = 60
    const moves: Record<string, () => void> = {
      '+': () => zoomAt(1.4),
      '=': () => zoomAt(1.4),
      '-': () => zoomAt(1 / 1.4),
      ArrowLeft: () => setView((v) => limit({ ...v, x: v.x + step })),
      ArrowRight: () => setView((v) => limit({ ...v, x: v.x - step })),
      ArrowUp: () => setView((v) => limit({ ...v, y: v.y + step })),
      ArrowDown: () => setView((v) => limit({ ...v, y: v.y - step })),
    }
    if (!moves[e.key] || e.target !== e.currentTarget) return
    e.preventDefault()
    moves[e.key]()
  }

  const src = photoUrl(id) + (attempt ? `?${attempt}` : '')
  return (
    <div className="photo-view">
      <div className="photo-blur" style={{ backgroundImage: state === 'ready' ? `url("${src}")` : undefined }} />
      <div
        ref={frame}
        className={`photo-frame ${view.scale > 1 ? 'zoomed' : ''}`}
        tabIndex={0}
        role="group"
        aria-label="הצילום. פלוס ומינוס משנים את הגודל, וחצים מזיזים."
        onKeyDown={onKey}
        onDoubleClick={(e) => (view.scale > 1 ? setView(WHOLE) : zoomAt(2.5, e.clientX, e.clientY))}
        onPointerDown={(e) => {
          fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={move}
        onPointerUp={lift}
        onPointerCancel={lift}
      >
        <img
          key={src}
          src={src}
          alt="הצילום שצריך לזהות"
          draggable={false}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, opacity: state === 'ready' ? 1 : 0 }}
          onLoad={() => setState('ready')}
          onError={() => setState('failed')}
        />
      </div>
      {state === 'loading' && <p className="photo-wait">טוענים את הצילום…</p>}
      {state === 'failed' && (
        <p className="photo-wait">
          הצילום לא נטען.
          <button className="secondary" onClick={() => (setState('loading'), setAttempt((n) => n + 1))}>
            לנסות שוב
          </button>
        </p>
      )}
      <div className="photo-zoom">
        <button onClick={() => zoomAt(1.5)} aria-label="הגדלת הצילום">
          +
        </button>
        <button onClick={() => zoomAt(1 / 1.5)} aria-label="הקטנת הצילום" disabled={view.scale === 1}>
          −
        </button>
      </div>
    </div>
  )
}
