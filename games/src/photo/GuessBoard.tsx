import './photo.css'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { LatLon } from '../map/geo'
import { PhotoView } from './PhotoView'
import { StreetMap } from './StreetMap'
import { YearSlider } from './YearSlider'

const SIZES = ['small', 'medium', 'large'] as const

interface Props {
  photo: { id: string; ratio: number }
  pin: LatLon | null
  year: number | null
  color: string
  locked?: boolean
  onPin: (at: LatLon) => void
  onYear: (year: number) => void
  onGuess: () => void
  /** Takes the place of the button once the guess is locked. */
  waiting?: ReactNode
}

/** The photo, the map to pin it on, the year and the button. */
export function GuessBoard({ photo, pin, year, color, locked, onPin, onYear, onGuess, waiting }: Props) {
  /** On a phone one of the two fills the screen, and the other is a small picture that swaps them. */
  const [big, setBig] = useState<'photo' | 'map'>('photo')
  const [size, setSize] = useState(0)
  const [keep, setKeep] = useState(false)
  const [over, setOver] = useState(false)
  const years = useRef<HTMLDivElement>(null)
  const shownSize = SIZES[Math.min(2, size + (over || keep ? 1 : 0))]
  const marks = useMemo(() => ({ pin: pin && { ...pin, color } }), [pin, color])

  useEffect(() => setBig('photo'), [photo.id])

  const press = () => {
    if (!pin) return setBig('map')
    if (year === null) return years.current?.querySelector('input')?.focus()
    onGuess()
  }

  return (
    <div className={`board big-${big} map-${shownSize}`}>
      <div className="board-photo">
        <PhotoView key={photo.id} {...photo} />
        <button className="swap" onClick={() => setBig('photo')} aria-label="הגדלת הצילום" />
      </div>
      <div
        className="board-side"
        onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(true)}
        onPointerLeave={() => setOver(false)}
      >
        <div className="board-map">
          <div className="map-sizes">
            <button onClick={() => setSize(Math.min(1, size + 1))} disabled={size === 1}>
              הגדלה
            </button>
            <button onClick={() => setSize(Math.max(0, size - 1))} disabled={size === 0}>
              הקטנה
            </button>
            <button onClick={() => setKeep(!keep)} aria-pressed={keep}>
              להשאיר פתוחה
            </button>
          </div>
          <StreetMap
            marks={marks}
            view={photo.id}
            onTap={locked ? undefined : onPin}
            label="מפת ישראל. הקישו כדי לסמן איפה צולמה התמונה. במקלדת: חצים מזיזים, פלוס ומינוס משנים מרחק, אנטר מסמן את האמצע."
          />
          <button className="swap" onClick={() => setBig('map')} aria-label="פתיחת המפה" />
        </div>
        <div className="board-controls">
          <div ref={years}>
            <YearSlider year={year} onYear={onYear} disabled={locked} />
          </div>
          {locked ? (
            <p className="board-waiting" role="status">
              {waiting}
            </p>
          ) : (
            <button className={`primary guess-button ${pin && year !== null ? '' : 'missing'}`} onClick={press}>
              {!pin ? 'סמנו את המקום על המפה' : year === null ? 'בחרו שנה' : 'זה הניחוש שלי'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
