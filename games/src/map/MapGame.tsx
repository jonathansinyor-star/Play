import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { dateOfDay, dayNumber, formatCountdown, secondsToNextDay } from '../core/daily'
import { shareText } from '../core/share'
import { contentFor } from './content'
import { ArchiveDialog, HelpDialog, SettingsDialog } from './dialogs'
import { districtAt, type LatLon } from './geo'
import { Globe, type Padding } from './globe'
import { Overlay, type Mark } from './overlay'
import {
  finishTutorial,
  loadGuesses,
  loadSettings,
  loadStats,
  recordDaily,
  saveGuesses,
  saveSettings,
  tutorialDone,
} from './progress'
import { emojiFor, MULTIPLIERS, reactionFor, scoreGuess, type Place } from './scoring'

type Phase = 'loading' | 'failed' | 'tutorial' | 'guess' | 'result' | 'end'
type DialogName = 'archive' | 'help' | 'settings' | null

const AUTO_NEXT_MS = 9000
const LEVELS = ['קל', 'קל', 'בינוני', 'קשה', 'קשה']
const LEVEL_CLASS = ['easy', 'easy', 'medium', 'hard', 'hard']
const TUTORIAL_PLACE: Place = {
  name: 'תל אביב',
  area: 'מישור החוף',
  lat: 32.075,
  lon: 34.78,
  fact: 'זה הכול. עכשיו מתחילים באמת.',
}

const number = new Intl.NumberFormat('he-IL')
const kmText = (km: number) =>
  km < 1 ? 'פחות מקילומטר' : `${number.format(km < 10 ? Math.round(km * 10) / 10 : Math.round(km))} ק״מ`

/** Room taken by the interface on every side of the map. */
function paddingFor(phase: Phase, width: number, card: HTMLElement | null): Padding {
  const phone = width < 720
  if (phase === 'end') {
    return phone
      ? { top: 74, right: 0, bottom: 14, left: 0 }
      : { top: 72, right: Math.min(560, width * 0.46), bottom: 16, left: 0 }
  }
  if (phone) return { top: 168, right: 0, bottom: card ? card.offsetHeight + 40 : 20, left: 0 }
  // On a phone held sideways, the card is on the left, the prompt on the right and the map between them.
  if (card && innerHeight <= 520) return { top: 60, right: 310, bottom: 20, left: card.offsetWidth + 30 }
  return { top: 72, right: 0, bottom: 16, left: 0 }
}

const revealView = (view: Globe, { guess, place }: { guess: LatLon; place: LatLon }) =>
  view.viewOf([guess, place], innerWidth < 720 || innerHeight <= 520 ? 1.35 : 2.1)

export function MapGame() {
  const today = useMemo(() => dayNumber(), [])
  const [day, setDay] = useState(today)
  const content = contentFor(day)
  const [guesses, setGuesses] = useState<LatLon[]>(() => loadGuesses(today))
  const [phase, setPhase] = useState<Phase>('loading')
  const [ready, setReady] = useState(false)
  const [touched, setTouched] = useState(false)
  /** The player is looking around, so the next place waits. */
  const [hold, setHold] = useState(false)
  const [practice, setPractice] = useState<LatLon | null>(null)
  const [pending, setPending] = useState<LatLon | null>(null)
  const [settings, setSettings] = useState(loadSettings)
  const [stats, setStats] = useState(loadStats)
  const [dialog, setDialog] = useState<DialogName>(null)
  const [menu, setMenu] = useState(false)
  const [keyboard, setKeyboard] = useState(false)
  const [toast, setToast] = useState('')

  const stage = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const globe = useRef<Globe | null>(null)
  const overlay = useRef<Overlay | null>(null)

  const scores = useMemo(() => guesses.map((g, i) => scoreGuess(g, content.places[i], i)), [guesses, content])
  const total = scores.reduce((sum, s) => sum + s.points, 0)
  const inResult = phase === 'result'
  const round = inResult ? guesses.length - 1 : Math.min(guesses.length, 4)
  const tutorial = phase === 'tutorial'
  const place = tutorial ? TUTORIAL_PLACE : content.places[round]

  /** What the revealed round shows: a daily round or the practice tap. */
  const reveal = useMemo(() => {
    if (tutorial && practice) return { guess: practice, place, score: scoreGuess(practice, place, 0) }
    if (inResult) return { guess: guesses[round], place, score: scores[round] }
    return null
  }, [tutorial, practice, inResult, guesses, place, round, scores])

  const enter = useCallback((played: number) => {
    setPending(null)
    setPhase(!tutorialDone() && played === 0 ? 'tutorial' : played >= 5 ? 'end' : 'guess')
  }, [])

  // The globe lives as long as the page.
  useEffect(() => {
    let instance: Globe
    try {
      instance = new Globe(stage.current!)
    } catch {
      setPhase('failed')
      return
    }
    globe.current = instance
    const marks = new Overlay(instance, stage.current!, () => card.current)
    overlay.current = marks
    instance.onFrame = () => marks.update()
    instance.onMove = () => {
      setTouched(true)
      setHold(true)
    }
    let active = true
    instance.load('./textures/').then(
      () => active && setReady(true),
      () => active && setPhase('failed'),
    )
    return () => {
      active = false
      marks.destroy()
      instance.dispose()
    }
  }, [])

  useEffect(() => {
    if (ready) enter(loadGuesses(today).length)
  }, [ready, enter, today])

  // Keep the free part of the map in the middle, also when the window changes.
  useEffect(() => {
    const view = globe.current
    if (!view || phase === 'loading' || phase === 'failed') return
    const fit = () => view.setPadding(paddingFor(phase, innerWidth, card.current))
    fit()
    if (!reveal) void view.fly(view.home(), 1600)
    const refit = () => {
      fit()
      view.jump(reveal ? revealView(view, reveal) : view.home())
    }
    addEventListener('resize', refit)
    return () => removeEventListener('resize', refit)
  }, [phase, reveal, day])

  useEffect(() => {
    if (!reveal) return
    const view = globe.current
    if (view) void view.fly(revealView(view, reveal), 1300)
  }, [reveal])

  useEffect(() => {
    const past: Mark[] =
      phase === 'end' ? guesses.map((guess, i) => ({ guess, place: content.places[i], label: content.places[i].name })) : []
    overlay.current?.set({
      past,
      pending,
      current: reveal && {
        mark: { ...reveal, label: reveal.place.name },
        km: kmText(reveal.score.km),
        district: districtAt(reveal.place),
      },
    })
  }, [phase, guesses, content, pending, reveal])

  const lockGuess = useCallback(
    (point: LatLon) => {
      setPending(null)
      if (phase === 'tutorial') {
        if (!practice) setPractice(point)
        return
      }
      if (phase !== 'guess') return
      const next = [...guesses, point]
      setGuesses(next)
      saveGuesses(day, next)
      if (next.length === 5 && day === today) {
        const sum = next.reduce((s, g, i) => s + scoreGuess(g, content.places[i], i).points, 0)
        setStats(recordDaily(day, sum))
      }
      setHold(false)
      setPhase('result')
    },
    [phase, practice, guesses, day, today, content],
  )

  const next = useCallback(() => {
    if (phase === 'tutorial') {
      finishTutorial()
      setPractice(null)
      setPhase('guess')
    } else setPhase(guesses.length >= 5 ? 'end' : 'guess')
  }, [phase, guesses.length])

  useEffect(() => {
    const view = globe.current
    if (!view) return
    view.onTap = (point) => {
      setMenu(false)
      if (settings.confirm && !reveal && (phase === 'guess' || phase === 'tutorial')) setPending(point)
      else lockGuess(point)
    }
  }, [lockGuess, settings.confirm, phase, reveal])

  // The next place comes by itself, as long as nothing is open over the map.
  const calm = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const auto = inResult && !hold && !dialog && !menu && !calm
  useEffect(() => {
    if (!auto) return
    const timer = setTimeout(next, AUTO_NEXT_MS)
    return () => clearTimeout(timer)
  }, [auto, next])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(timer)
  }, [toast])

  const openDay = (target: number) => {
    setDialog(null)
    const saved = loadGuesses(target)
    setDay(target)
    setGuesses(saved)
    setPractice(null)
    enter(saved.length)
  }

  const onKey = (e: React.KeyboardEvent) => {
    const view = globe.current
    if (!view || e.target !== e.currentTarget) return
    const moves: Record<string, () => void> = {
      ArrowUp: () => view.nudge(0, 0.08),
      ArrowDown: () => view.nudge(0, -0.08),
      ArrowRight: () => view.nudge(0.08, 0),
      ArrowLeft: () => view.nudge(-0.08, 0),
      '+': () => view.nudge(0, 0, 0.8),
      '=': () => view.nudge(0, 0, 0.8),
      '-': () => view.nudge(0, 0, 1.25),
      Enter: () => (reveal ? next() : lockGuess(view.center)),
    }
    const move = moves[e.key]
    if (!move) return
    e.preventDefault()
    setKeyboard(true)
    move()
  }

  const share = async () => {
    const line = scores.map((s) => `${s.percent}${emojiFor(s.percent)}`).join(' ')
    // Inside another page's frame the address is not one that friends can open.
    const link = window.top === window ? `\n${location.origin}${location.pathname}` : ''
    const text = `איפה בארץ? ${dateOfDay(day)}\n${line}\nניקוד סופי: ${total}${link}`
    const result = await shareText(text)
    if (result === 'copied') setToast('התוצאה הועתקה')
    if (result === 'failed') setToast('לא הצלחנו להעתיק. נסו שוב.')
  }

  const open = (name: DialogName) => {
    setMenu(false)
    setDialog(name)
  }

  const playing = phase === 'guess' || phase === 'result' || tutorial
  const crosshair = keyboard && !reveal && playing ? globe.current?.centerOnScreen : null
  const links = (
    <>
      <button onClick={() => (setMenu(false), openDay(today))} aria-current={day === today || undefined}>
        המפה היומית
      </button>
      <button onClick={() => open('archive')}>ימים קודמים</button>
      <button onClick={() => open('help')}>איך משחקים</button>
      <button onClick={() => open('settings')}>הגדרות</button>
    </>
  )

  return (
    <div className={`game phase-${phase}`}>
      <div
        ref={stage}
        className="stage"
        tabIndex={playing ? 0 : -1}
        role="application"
        aria-label="מפת לוויין של ישראל. חצים מזיזים, פלוס ומינוס משנים מרחק, אנטר מסמן את מרכז המפה."
        onKeyDown={onKey}
        onPointerDown={() => setKeyboard(false)}
      />

      <header className="bar">
        <h1 className="brand">
          <img src="./favicon.svg" alt="" width="28" height="28" />
          איפה בארץ?
        </h1>
        <nav className="links" aria-label="ראשי">
          {links}
        </nav>
        <button className="menu-button" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>
          <span aria-hidden="true" className="lines" />
          תפריט
        </button>
        <p className="day">
          <span>מפה מס׳ {day}</span>
          <span>{dateOfDay(day)}</span>
        </p>
        {menu && (
          <nav id="menu" className="menu" aria-label="תפריט">
            {links}
          </nav>
        )}
      </header>

      {playing && (
        <section className="hud" aria-live="polite">
          <h2 className="prompt">
            מצאו את {place.name}, <span>{place.area}</span>
          </h2>
          {!tutorial && (
            <div className="rounds">
              <ol className="segments" aria-hidden="true">
                {LEVEL_CLASS.map((level, i) => (
                  <li key={i} className={`${level} ${i <= round ? 'on' : ''}`} />
                ))}
              </ol>
              <span dir="ltr">{round + 1}/5</span>
              <span className={`level ${LEVEL_CLASS[round]}`}>
                {LEVELS[round]}
                {MULTIPLIERS[round] > 1 && `, פי ${MULTIPLIERS[round]}`}
              </span>
            </div>
          )}
          <p className="pill">
            {tutorial && !practice
              ? touched
                ? 'עכשיו הקישו על תל אביב'
                : 'ברוכים הבאים! גררו את המפה כדי לזוז'
              : reveal && !tutorial
                ? `ניקוד ${total}`
                : tutorial
                  ? 'כל הכבוד'
                  : 'הקישו איפה שזה לדעתכם'}
          </p>
        </section>
      )}

      {crosshair && <div className="crosshair" style={{ left: crosshair.x, top: crosshair.y }} aria-hidden="true" />}

      {pending && !reveal && (
        <div className="confirm">
          <button className="primary" onClick={() => lockGuess(pending)}>
            זה כאן
          </button>
        </div>
      )}

      {reveal && (
        <div ref={card} className="result" key={tutorial ? 'tutorial' : round}>
          <div className="result-body" role="status">
            <p className="percent">
              <strong dir="ltr">{reveal.score.percent}%</strong>
              {!tutorial && MULTIPLIERS[round] > 1 && (
                <span className={`times ${LEVEL_CLASS[round]}`}>
                  <span dir="ltr">×{MULTIPLIERS[round]}</span> {reveal.score.points} נק׳
                </span>
              )}
            </p>
            <h3>{reveal.place.name}</h3>
            <p className="away">
              {reveal.score.km === 0 ? 'בדיוק במקום' : `במרחק ${kmText(reveal.score.km)}`}
              {reveal.score.boostFor && (
                <span>
                  {' '}
                  <bdi dir="ltr">+{reveal.score.boost}</bdi> על {reveal.score.boostFor === 'district' ? 'המחוז הנכון' : 'האזור הנכון'}
                </span>
              )}
            </p>
            <p className="fact">{reveal.place.fact}</p>
            {!tutorial && <p className="reaction">{reactionFor(reveal.score.percent, day + round)}</p>}
            <button className={`next ${auto ? 'auto' : ''}`} onClick={next}>
              <span>{tutorial ? 'למפה של היום' : guesses.length === 5 ? 'לסיפור ולתוצאה' : 'למקום הבא'}</span>
            </button>
          </div>
        </div>
      )}

      {phase === 'end' && (
        <main className="end">
          <h2>{content.title}</h2>
          <button className="share" onClick={share}>
            שתפו את הניקוד <span>{number.format(total)}</span>
          </button>
          <p className="out-of">מתוך 1,000 נקודות</p>
          <p className="intro">{content.intro}</p>
          <ol className="story">
            {content.places.map((p, i) => (
              <li key={p.name}>
                <button
                  onClick={() => {
                    const view = globe.current
                    void view?.fly(view.viewOf([p, guesses[i]], 1.9), 1100)
                  }}
                >
                  <span className="story-name">
                    {p.name}
                    <small>{p.area}</small>
                  </span>
                  <span className="story-score">
                    <b dir="ltr">
                      {scores[i].percent}% {emojiFor(scores[i].percent)}
                    </b>
                    <small>
                      {kmText(scores[i].km)}
                      {MULTIPLIERS[i] > 1 && (
                        <>
                          , <bdi dir="ltr">×{MULTIPLIERS[i]}</bdi>
                        </>
                      )}
                    </small>
                  </span>
                </button>
                <p>{p.fact}</p>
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
              <dd>{stats.best}</dd>
            </div>
            <div>
              <dt>ממוצע</dt>
              <dd>{stats.played ? Math.round(stats.sum / stats.played) : 0}</dd>
            </div>
          </dl>
          {day === today ? (
            <Countdown />
          ) : (
            <button className="secondary" onClick={() => openDay(today)}>
              למפה של היום
            </button>
          )}
          <button className="secondary" onClick={() => setDialog('archive')}>
            שחקו ביום קודם
          </button>
        </main>
      )}

      {phase === 'loading' && (
        <p className="loading" role="status">
          טוענים את המפה…
        </p>
      )}
      {phase === 'failed' && (
        <div className="failed" role="alert">
          <h2>המפה לא נטענה</h2>
          <p>בדקו את החיבור לאינטרנט, או נסו דפדפן שתומך בתלת־ממד.</p>
          <button className="primary" onClick={() => location.reload()}>
            נסו שוב
          </button>
        </div>
      )}

      <p className="toast" role="status">
        {toast && <span>{toast}</span>}
      </p>
      <p className="credit">
        תצלום: Copernicus Sentinel, NASA. נתוני מפה: <bdi>© OpenStreetMap</bdi>
      </p>

      {dialog === 'help' && <HelpDialog onClose={() => setDialog(null)} />}
      {dialog === 'archive' && <ArchiveDialog today={today} onPick={openDay} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && (
        <SettingsDialog
          settings={settings}
          onChange={(value) => {
            setSettings(value)
            saveSettings(value)
            if (!value.confirm) setPending(null)
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}

function Countdown() {
  const [seconds, setSeconds] = useState(secondsToNextDay)
  useEffect(() => {
    const timer = setInterval(() => {
      const left = secondsToNextDay()
      setSeconds((before) => {
        // The count jumps back up at midnight: a new map is ready.
        if (left > before) location.reload()
        return left
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <p className="countdown">
      המפה הבאה בעוד <time dir="ltr">{formatCountdown(seconds)}</time>
    </p>
  )
}
