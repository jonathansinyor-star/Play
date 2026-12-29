import './photo.css'
import { useEffect, useMemo, useState } from 'react'
import { Countdown } from '../core/Countdown'
import { dateOfDay, dayNumber } from '../core/daily'
import { shareText } from '../core/share'
import { loadStats, recordDaily } from '../core/stats'
import { PrivacyDialog } from '../core/dialogs'
import { kmText, number } from '../core/format'
import type { LatLon } from '../map/geo'
import { CupLinks } from '../cup/CupLinks'
import { goHome, openRooms, roomsReady } from '../room/address'
import { photoUrl, useDay } from './content'
import { PhotoArchive, PhotoHelp } from './dialogs'
import { GuessBoard } from './GuessBoard'
import { PhotoResult, ScoreParts, yearsText } from './PhotoResult'
import { loadGuesses, saveGuesses, savePoints } from './progress'
import { scorePhoto, squares, type PhotoGuess } from './scoring'
import { StreetMap } from './StreetMap'

type Phase = 'guess' | 'result' | 'end'
type DialogName = 'archive' | 'help' | 'privacy' | null
const COLOR = '#e8562e'

export function PhotoGame() {
  const today = useMemo(() => dayNumber(), [])
  const [day, setDay] = useState(today)
  const { photos, failed, retry } = useDay(day)
  const [guesses, setGuesses] = useState<PhotoGuess[]>(() => loadGuesses(today))
  const [phase, setPhase] = useState<Phase>(() => (loadGuesses(today).length >= 5 ? 'end' : 'guess'))
  const [pin, setPin] = useState<LatLon | null>(null)
  const [year, setYear] = useState<number | null>(null)
  const [stats, setStats] = useState(() => loadStats('photo'))
  const [dialog, setDialog] = useState<DialogName>(null)
  const [menu, setMenu] = useState(false)
  const [toast, setToast] = useState('')

  const scores = photos ? guesses.map((guess, i) => scorePhoto(guess, photos[i])) : []
  const total = scores.reduce((sum, s) => sum + s.points, 0)
  const round = phase === 'guess' ? guesses.length : guesses.length - 1
  const photo = photos?.[Math.min(4, round)]

  // The next photo is fetched early, so it is there when it is needed.
  useEffect(() => {
    if (photos && guesses.length < 4) new Image().src = photoUrl(photos[guesses.length + 1].id)
  }, [guesses.length, photos])

  const guess = () => {
    if (!photos || !pin || year === null) return
    const next = [...guesses, { ...pin, year }]
    setGuesses(next)
    saveGuesses(day, next)
    setPin(null)
    setYear(null)
    setPhase('result')
    const points = next.reduce((sum, g, i) => sum + scorePhoto(g, photos[i]).points, 0)
    savePoints(day, points)
    if (next.length === 5 && day === today) setStats(recordDaily('photo', day, points))
  }
  const next = () => setPhase(guesses.length >= 5 ? 'end' : 'guess')

  useEffect(() => {
    if (phase !== 'result' || dialog) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || (e.target as HTMLElement).closest('button, a')) return
      e.preventDefault()
      next()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(timer)
  }, [toast])

  const openDay = (target: number) => {
    const saved = loadGuesses(target)
    setDialog(null)
    setMenu(false)
    setDay(target)
    setGuesses(saved)
    setPin(null)
    setYear(null)
    setPhase(saved.length >= 5 ? 'end' : 'guess')
  }
  const open = (name: DialogName) => {
    setMenu(false)
    setDialog(name)
  }

  const share = async (kind: 'numbers' | 'squares') => {
    const lines = scores.map((s, i) =>
      kind === 'numbers'
        ? `${i + 1}. ${number.format(s.points)} | ${yearsText(s.yearsOff)} | ${kmText(s.km)}`
        : `מקום ${squares(s.placePoints)} שנה ${squares(s.yearPoints)}`,
    )
    const link = window.top === window ? `\n${location.origin}${location.pathname}#photo` : ''
    const result = await shareText(
      `איפה ומתי? ${dateOfDay(day)}\n${number.format(total)} מתוך 50,000\n${lines.join('\n')}${link}`,
    )
    if (result === 'copied') setToast('התוצאה הועתקה')
    if (result === 'failed') setToast('לא הצלחנו להעתיק. נסו שוב.')
  }

  const pairs = useMemo(
    () => ({ pairs: photos ? guesses.map((g, i) => ({ guess: { ...g, color: COLOR, label: String(i + 1) }, answer: photos[i] })) : [] }),
    [guesses, photos],
  )
  const entries = useMemo(() => (guesses[round] ? [{ key: 0, guess: guesses[round], color: COLOR }] : []), [guesses, round])

  const links = (
    <>
      <button onClick={() => openDay(today)} aria-current={day === today || undefined}>
        הצילומים של היום
      </button>
      {roomsReady && <button onClick={() => openRooms('photo')}>משחק עם חברים</button>}
      <button onClick={() => open('archive')}>ימים קודמים</button>
      <button onClick={() => open('help')}>איך משחקים</button>
      <button onClick={goHome}>כל המשחקים</button>
    </>
  )

  return (
    <div className={`game photo-game phase-${phase}`}>
      <header className="bar">
        <h1 className="brand">
          <img src="./photo.svg" alt="" width="28" height="28" />
          איפה ומתי?
        </h1>
        <nav className="links" aria-label="ראשי">
          {links}
        </nav>
        <button className="menu-button" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>
          <span aria-hidden="true" className="lines" />
          תפריט
        </button>
        <p className="day">
          <span>{dateOfDay(day)}</span>
        </p>
        {menu && (
          <nav id="menu" className="menu" aria-label="תפריט">
            {links}
          </nav>
        )}
      </header>

      {!photos && !failed && (
        <p className="loading" role="status">
          טוענים את הצילומים…
        </p>
      )}
      {failed && (
        <div className="failed" role="alert">
          <h2>הצילומים לא נטענו</h2>
          <p>בדקו את החיבור לאינטרנט.</p>
          <button className="primary" onClick={retry}>
            נסו שוב
          </button>
        </div>
      )}

      {phase === 'guess' && photo && (
        <>
          <p className="photo-status">
            <span>
              צילום <bdi dir="ltr">{round + 1}/5</bdi>
            </span>
            <span>
              ניקוד <b>{number.format(total)}</b>
            </span>
          </p>
          <GuessBoard photo={photo} pin={pin} year={year} color={COLOR} onPin={setPin} onYear={setYear} onGuess={guess} />
        </>
      )}

      {phase === 'result' && photo && (
        <PhotoResult answer={photo} entries={entries}>
          <ScoreParts guess={guesses[round]} score={scores[round]} year={photo.year} />
          <button className="primary" onClick={next} autoFocus>
            {guesses.length >= 5 ? 'לתוצאה הסופית' : 'לצילום הבא'}
          </button>
        </PhotoResult>
      )}

      {phase === 'end' && photos && (
        <main className="photo-end">
          <section>
            <h2>
              {number.format(total)} <small>מתוך 50,000</small>
            </h2>
            <div className="shares">
              <button className="share" onClick={() => share('squares')}>
                שיתוף התוצאה
              </button>
              <button className="secondary" onClick={() => share('numbers')}>
                שיתוף עם מספרים
              </button>
            </div>
            <ol className="photo-rounds">
              {photos.map((p, i) => (
                <li key={p.id}>
                  <img src={photoUrl(p.id)} alt="" loading="lazy" />
                  <div>
                    <h3>
                      {p.place}, <bdi>{p.year}</bdi>
                    </h3>
                    <p>
                      {yearsText(scores[i].yearsOff)}, במרחק {kmText(scores[i].km)}
                    </p>
                  </div>
                  <b>{number.format(scores[i].points)}</b>
                </li>
              ))}
            </ol>
            <dl className="stats">
              <div>
                <dt>רצף ימים</dt>
                <dd>{stats.streak}</dd>
              </div>
              <div>
                <dt>שיא</dt>
                <dd>{number.format(stats.best)}</dd>
              </div>
              <div>
                <dt>ממוצע</dt>
                <dd>{number.format(stats.played ? Math.round(stats.sum / stats.played) : 0)}</dd>
              </div>
            </dl>
            {day === today ? (
              <Countdown label="צילומים חדשים בעוד" />
            ) : (
              <button className="secondary" onClick={() => openDay(today)}>
                לצילומים של היום
              </button>
            )}
            {day === today && <CupLinks />}
            {roomsReady && (
              <button className="secondary" onClick={() => openRooms('photo')}>
                משחק עם חברים
              </button>
            )}
            <button className="secondary" onClick={() => setDialog('archive')}>
              שחקו ביום קודם
            </button>
          </section>
          <StreetMap
            marks={pairs}
            frame={[...photos, ...guesses]}
            padding={{ top: 60, right: 50, bottom: 40, left: 50 }}
            view={`end-${day}`}
            label="מפה עם כל הניחושים והמקומות הנכונים"
          />
        </main>
      )}

      <p className="toast" role="status">
        {toast && <span>{toast}</span>}
      </p>
      {dialog === 'help' && <PhotoHelp onClose={() => setDialog(null)} onPrivacy={() => setDialog('privacy')} />}
      {dialog === 'privacy' && <PrivacyDialog onClose={() => setDialog(null)} />}
      {dialog === 'archive' && <PhotoArchive today={today} onPick={openDay} onClose={() => setDialog(null)} />}
    </div>
  )
}
