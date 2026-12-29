import { useEffect, useMemo, useRef, useState } from 'react'
import { Countdown } from '../core/Countdown'
import { dateOfDay, dayNumber } from '../core/daily'
import { PrivacyDialog } from '../core/dialogs'
import { shareText } from '../core/share'
import { loadStats, recordDaily } from '../core/stats'
import { useVisibleHeight } from '../core/useVisibleHeight'
import { CupLinks } from '../cup/CupLinks'
import { goHome, openRooms, roomsReady } from '../room/address'
import { questionsFor } from './content'
import { GolfArchive, GolfHelp } from './dialogs'
import { Holes, HoleView } from './HoleView'
import { regionOf } from './land'
import { againstPar, loadShots, saveShots, scoresOf, sum } from './progress'
import { isPenalty, overPar, PAR, PARS, scoreName, TIERS, type Shot } from './rules'
import { Scorecard } from './Scorecard'
import { setSound, soundOn } from './sound'

type DialogName = 'archive' | 'help' | 'privacy' | null
interface Round {
  id: string
  /** Null in free play. */
  day: number | null
  holes: Shot[][]
}

const daily = (day: number): Round => ({ id: `day ${day}`, day, holes: loadShots(day) })
const free = (): Round => ({ id: `free ${Math.random().toString(36).slice(2, 10)}`, day: null, holes: [] })
const finished = (round: Round) => scoresOf(round.holes).length === PARS.length

export const squaresOf = (shots: Shot[], score: number, par: number) => {
  const marks = shots.map((s) => (s.outcome === 'clock' ? '⬛' : TIERS[s.tier].square + (isPenalty(s) ? '💧' : ''))).join('')
  const end = score === 1 ? '⭐' : score <= par - 2 ? '🦅' : score === par - 1 ? '🐦' : score === par ? '⛳' : overPar(score - par)
  return `${marks} ${end}`
}

export function GolfGame() {
  const today = useMemo(() => dayNumber(), [])
  const [round, setRound] = useState(() => daily(today))
  const [page, setPage] = useState<'title' | 'play' | 'end'>(() => (finished(daily(today)) ? 'end' : 'title'))
  // The hole on the screen. It stays after its last shot, until the player goes on.
  const [hole, setHole] = useState(() => Math.min(4, scoresOf(round.holes).length))
  const [stats, setStats] = useState(() => loadStats('golf'))
  const [dialog, setDialog] = useState<DialogName>(null)
  const [menu, setMenu] = useState(false)
  const [sound, setSoundState] = useState(soundOn)
  const [toast, setToast] = useState('')

  const root = useRef<HTMLDivElement>(null)
  useVisibleHeight(root)

  const questions = useMemo(() => questionsFor(round.id, round.day === null ? round.id : 'daily', round.day ?? 1), [round.id, round.day])
  const scores = scoresOf(round.holes)
  const total = sum(scores)

  const start = (next: Round, page: 'title' | 'play' = 'play') => {
    setDialog(null)
    setMenu(false)
    setRound(next)
    setHole(Math.min(4, scoresOf(next.holes).length))
    setPage(finished(next) ? 'end' : page)
  }

  const shoot = (shot: Shot) => {
    const holes = [...round.holes]
    holes[hole] = [...(holes[hole] ?? []), shot]
    const next = { ...round, holes }
    setRound(next)
    if (round.day === null) return
    saveShots(round.day, holes)
    if (finished(next) && round.day === today) setStats(recordDaily('golf', today, sum(scoresOf(holes)), 'lowest'))
  }
  const goOn = () => (hole === 4 ? setPage('end') : setHole(hole + 1))

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(timer)
  }, [toast])

  const share = async () => {
    const lines = round.holes.map((shots, i) => squaresOf(shots, scores[i], PARS[i]))
    const link = window.top === window ? `\n${location.origin}${location.pathname}#golf` : ''
    const name = round.day === null ? 'משחק חופשי' : dateOfDay(round.day)
    const result = await shareText(`כמה רחוק? ${name}\n${total} חבטות (${overPar(total - PAR)})\n${lines.join('\n')}${link}`)
    if (result === 'copied') setToast('התוצאה הועתקה')
    if (result === 'failed') setToast('לא הצלחנו להעתיק. נסו שוב.')
  }

  const open = (name: DialogName) => {
    setMenu(false)
    setDialog(name)
  }
  const links = (
    <>
      <button onClick={() => start(daily(today), 'title')}>המשחק של היום</button>
      <button onClick={() => start(free())}>משחק חופשי</button>
      {roomsReady && <button onClick={() => openRooms('golf')}>משחק עם חברים</button>}
      <button onClick={() => open('archive')}>ימים קודמים</button>
      <button onClick={() => open('help')}>איך משחקים</button>
      <button
        aria-pressed={sound}
        onClick={() => {
          setSound(!sound)
          setSoundState(!sound)
        }}
      >
        צלילים: {sound ? 'פועלים' : 'כבויים'}
      </button>
      <button onClick={goHome}>כל המשחקים</button>
    </>
  )

  return (
    <div ref={root} className={`game golf page-${page}`}>
      <header className="golf-bar">
        <button className="menu-button card" aria-expanded={menu} aria-controls="golf-menu" onClick={() => setMenu(!menu)}>
          <span aria-hidden="true" className="lines" />
          <span className="menu-word">תפריט</span>
        </button>
        {page === 'play' && (
          <Holes hole={hole} scores={scores}>
            {round.day === null ? 'משחק חופשי' : dateOfDay(round.day)}
          </Holes>
        )}
        {menu && (
          <nav id="golf-menu" className="card" aria-label="תפריט">
            {links}
          </nav>
        )}
      </header>

      {page === 'play' && (
        <HoleView
          round={round.id}
          hole={hole}
          region={regionOf(round.id, round.day)}
          questions={questions[hole]}
          shots={round.holes[hole] ?? []}
          before={againstPar(scores.slice(0, hole))}
          paused={menu || dialog !== null}
          onShot={shoot}
        >
          <button className="hit" onClick={goOn} autoFocus>
            {hole === 4 ? 'לתוצאה הסופית' : 'לגומה הבאה'}
          </button>
        </HoleView>
      )}

      {page === 'title' && (
        <main className="golf-title">
          <h1>כמה רחוק?</h1>
          <p>גולף של מילים. ככל שהתשובה נדירה יותר, הכדור עף רחוק יותר.</p>
          <button className="hit" onClick={() => setPage('play')}>
            {round.holes.length ? 'להמשך המשחק' : 'לחמש הגומות של היום'}
          </button>
          {roomsReady && (
            <button className="plain" onClick={() => openRooms('golf')}>
              משחק עם חברים
            </button>
          )}
          <button className="plain" onClick={() => start(free())}>
            משחק חופשי
          </button>
          <button className="plain" onClick={() => open('help')}>
            איך משחקים
          </button>
          <small>
            {round.day !== null && dateOfDay(round.day)}, {regionOf(round.id, round.day).name}
          </small>
        </main>
      )}

      {page === 'end' && (
        <main className="golf-end">
          <section className="card">
            <p>{round.day === null ? 'משחק חופשי' : dateOfDay(round.day)}</p>
            <h1>
              {total} חבטות <bdi dir="ltr">{overPar(total - PAR)}</bdi>
            </h1>
            <table className="card-table">
              <thead>
                <tr>
                  <th scope="col">גומה</th>
                  <th scope="col">פאר</th>
                  <th scope="col">חבטות</th>
                  <th scope="col">תוצאה</th>
                </tr>
              </thead>
              <tbody>
                {scores.map((score, i) => (
                  <tr key={i}>
                    <th scope="row">{i + 1}</th>
                    <td>{PARS[i]}</td>
                    <td>{score}</td>
                    <td>{scoreName(score, PARS[i])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="actions">
              <button className="hit" onClick={share}>
                שיתוף התוצאה
              </button>
              {round.day !== today && (
                <button className="plain" onClick={() => start(daily(today), 'title')}>
                  למשחק של היום
                </button>
              )}
              <button className="plain" onClick={() => start(free())}>
                {round.day === null ? 'עוד משחק חופשי' : 'משחק חופשי'}
              </button>
              {round.day === today && <CupLinks className="plain" />}
              {roomsReady && (
                <button className="plain" onClick={() => openRooms('golf')}>
                  משחק עם חברים
                </button>
              )}
            </div>
            {round.day === today && (
              <>
                <dl className="stats">
                  <div>
                    <dt>רצף ימים</dt>
                    <dd>{stats.streak}</dd>
                  </div>
                  <div>
                    <dt>שיא</dt>
                    <dd>{stats.best}</dd>
                  </div>
                  <div>
                    <dt>ממוצע</dt>
                    <dd>{stats.played ? (stats.sum / stats.played).toFixed(1) : 0}</dd>
                  </div>
                </dl>
                <Countdown label="מסלול חדש בעוד" />
              </>
            )}
          </section>
          <Scorecard questions={questions} holes={round.holes} />
        </main>
      )}

      <p className="toast" role="status">
        {toast && <span>{toast}</span>}
      </p>
      {dialog === 'help' && <GolfHelp onClose={() => setDialog(null)} onPrivacy={() => setDialog('privacy')} />}
      {dialog === 'privacy' && <PrivacyDialog onClose={() => setDialog(null)} />}
      {dialog === 'archive' && <GolfArchive today={today} onPick={(day) => start(daily(day))} onClose={() => setDialog(null)} />}
    </div>
  )
}
