import { useCallback, useEffect, useState } from 'react'
import { kmText } from '../core/format'
import { districtAt, type LatLon } from '../map/geo'
import { LoadFailed } from '../map/LoadFailed'
import { CLOSENESS, closenessOf, MULTIPLIERS } from '../map/scoring'
import { useGlobe } from '../map/useGlobe'
import type { MapGuess } from './api'
import { Clock, COLORS, Dot, ReadyButton, Strip, waitingText, type RoundProps } from './parts'

/** The satellite map under the whole room, with one round of the map game on it. */
export default function MapRound({ state, me, seconds, send, onReady }: RoundProps) {
  const { stage, card, globe, overlay, status } = useGlobe(() => {})
  const [pin, setPin] = useState<LatLon | null>(null)
  const [locking, setLocking] = useState(false)
  const [keyboard, setKeyboard] = useState(false)

  const { phase, round } = state
  const locked = !!me?.locked || locking
  const current = state.rounds[round - 1]
  const revealed = phase === 'reveal' && current?.guesses ? current : null
  const guesses = (revealed?.guesses ?? []) as MapGuess[]
  const roundKey = `${state.game}.${round}.${phase}`

  // A new round starts without a pin, or with the one placed before a reload.
  useEffect(() => {
    setPin(phase === 'guess' && state.myPin?.lat != null ? (state.myPin as LatLon) : null)
    setLocking(false)
    // Only when the round itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey])

  // The camera shows the whole country while guessing, and all pins in the reveal.
  useEffect(() => {
    const view = globe.current
    if (!view || status !== 'ready') return
    const frame = (jump: boolean) => {
      const phone = innerWidth < 720
      const panel = revealed ? card.current : null
      view.setPadding(
        phone
          ? { top: 176, right: 0, left: 0, bottom: panel ? panel.offsetHeight + 24 : 84 }
          : { top: innerHeight < 500 ? 60 : 84, right: 0, left: panel ? panel.offsetWidth + 40 : 0, bottom: 24 },
      )
      const to = revealed
        ? view.viewOf([{ lat: revealed.lat!, lon: revealed.lon! }, ...guesses], phone ? 1.4 : 1.5)
        : view.home()
      if (jump) view.jump(to)
      else void view.fly(to, 1300)
    }
    frame(false)
    const refit = () => frame(true)
    addEventListener('resize', refit)
    return () => removeEventListener('resize', refit)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey, status])

  useEffect(() => {
    overlay.current?.set({
      past: [],
      current: null,
      pending: phase === 'guess' ? pin : null,
      pendingColor: COLORS[state.mySeat - 1],
      group: revealed && {
        place: { lat: revealed.lat!, lon: revealed.lon! },
        district: districtAt({ lat: revealed.lat!, lon: revealed.lon! }),
        guesses: guesses.map((guess) => ({
          guess,
          // More names than this cover each other. The colours in the list tell who is who.
          name: guesses.length > 4 ? '' : (state.players.find((p) => p.seat === guess.seat)?.name ?? ''),
          color: COLORS[guess.seat - 1],
        })),
      },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey, pin, status])

  const drop = useCallback(
    (point: LatLon) => {
      if (phase !== 'guess' || locked || seconds === 0) return
      setPin(point)
      void send((seat) => seat.pin(round, { ...point }, false))
    },
    [phase, locked, seconds, round, send],
  )
  useEffect(() => {
    if (globe.current) globe.current.onTap = drop
  }, [drop, globe, status])

  const lock = () => {
    if (!pin || locked) return
    setLocking(true)
    void send((seat) => seat.pin(round, pin, true)).then(() => setLocking(false))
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
      Enter: () => drop(view.center),
    }
    if (!moves[e.key]) return
    e.preventDefault()
    setKeyboard(true)
    moves[e.key]()
  }

  const crosshair = keyboard && phase === 'guess' && !locked ? globe.current?.centerOnScreen : null

  return (
    <>
      <div
        ref={stage}
        className="stage"
        tabIndex={phase === 'guess' ? 0 : -1}
        role="application"
        aria-label="מפת לוויין של ישראל. חצים מזיזים, פלוס ומינוס משנים מרחק, אנטר מניח סיכה במרכז."
        onKeyDown={onKey}
        onPointerDown={() => setKeyboard(false)}
      />
      {status === 'loading' && phase !== 'lobby' && (
        <p className="loading" role="status">
          טוענים את המפה…
        </p>
      )}
      {status === 'failed' && <LoadFailed />}
      {current && (phase === 'guess' || phase === 'reveal') && (
        <>
          <section className="hud">
            <Strip state={state} />
            <h2 className="prompt" aria-live="polite">
              מצאו את {current.name}, <span>{current.area}</span>
            </h2>
            <div className="rounds">
              <span dir="ltr">{round}/5</span>
              {MULTIPLIERS[round - 1] > 1 && <span>ניקוד פי {MULTIPLIERS[round - 1]}</span>}
              {phase === 'guess' && <Clock seconds={seconds} />}
            </div>
          </section>
          {crosshair && <div className="crosshair" style={{ left: crosshair.x, top: crosshair.y }} aria-hidden="true" />}
          {phase === 'guess' && (
            <div className="confirm">
              {locked ? (
                <p className="pill">{waitingText(state, (p) => p.locked)}</p>
              ) : pin ? (
                <button className="primary" onClick={lock}>
                  זה כאן
                </button>
              ) : (
                <p className="pill">הקישו איפה שזה לדעתכם</p>
              )}
            </div>
          )}
          {revealed && (
            <div ref={card} className="round-card">
              <p className="fact">{revealed.fact}</p>
              <ol>
                {state.players
                  .filter((p) => p.playing)
                  .map((p) => ({ p, g: guesses.find((g) => g.seat === p.seat) }))
                  .sort((a, b) => (b.g?.percent ?? -1) - (a.g?.percent ?? -1))
                  .map(({ p, g }) => (
                    <li key={p.seat}>
                      <Dot seat={p.seat} />
                      <span className="who">{p.name}</span>
                      <small>{g ? `${CLOSENESS[closenessOf(g.km)]}, ${kmText(g.km)}` : 'בלי סיכה'}</small>
                      <b>
                        <bdi dir="ltr">+{g?.points ?? 0}</bdi>
                      </b>
                    </li>
                  ))}
              </ol>
              <ReadyButton
                state={state}
                me={me}
                label={round === 5 ? 'לתוצאה הסופית' : 'למקום הבא'}
                onReady={onReady}
              />
            </div>
          )}
        </>
      )}
      {phase !== 'final' && phase !== 'lobby' && (
        <p className="credit">
          תצלום: Copernicus Sentinel, NASA. נתוני מפה: <bdi>© OpenStreetMap</bdi>
        </p>
      )}
    </>
  )
}
