import { useEffect, useMemo, useState } from 'react'
import { kmText, number } from '../core/format'
import type { LatLon } from '../map/geo'
import { GuessBoard } from '../photo/GuessBoard'
import { PhotoResult, type Answer } from '../photo/PhotoResult'
import type { PhotoRoomGuess } from './api'
import { Clock, COLORS, Dot, ReadyButton, Strip, waitingText, type RoundProps } from './parts'

/** One round of the photo game in a room. */
export default function PhotoRound({ state, me, seconds, send, onReady }: RoundProps) {
  const { phase, round } = state
  const [pin, setPin] = useState<LatLon | null>(null)
  const [year, setYear] = useState<number | null>(null)
  const [locking, setLocking] = useState(false)
  const locked = !!me?.locked || locking || seconds === 0
  const current = state.rounds[round - 1]
  const roundKey = `${state.game}.${round}.${phase}`

  // A new round starts empty, or with what was chosen before a reload.
  useEffect(() => {
    const saved = phase === 'guess' ? state.myPin : null
    setPin(saved?.lat != null ? { lat: saved.lat, lon: saved.lon! } : null)
    setYear(saved?.year ?? null)
    setLocking(false)
    // Only when the round itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey])

  const place = (at: LatLon) => {
    setPin(at)
    void send((seat) => seat.pin(round, { ...at, year }, false))
  }
  // The slider moves through many years, and only the one it rests on is sent.
  useEffect(() => {
    if (phase !== 'guess' || year === null || locked) return
    const timer = setTimeout(() => void send((seat) => seat.pin(round, { ...pin, year }, false)), 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year])

  const lock = () => {
    setLocking(true)
    void send((seat) => seat.pin(round, { ...pin, year }, true)).then(() => setLocking(false))
  }

  const guesses = useMemo(() => (phase === 'reveal' ? ((current?.guesses ?? []) as PhotoRoomGuess[]) : []), [phase, current])
  const answer = useMemo<Answer | null>(
    () =>
      phase === 'reveal' && current?.lat !== undefined
        ? ({ ...current, id: current.photo, place: current.name } as unknown as Answer)
        : null,
    // The server sends the same answer again and again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roundKey, current?.lat],
  )
  const entries = useMemo(
    () =>
      guesses
        .filter((g) => g.lat !== null)
        .map((g) => ({
          key: g.seat,
          guess: { lat: g.lat!, lon: g.lon!, year: g.year ?? 0 },
          color: COLORS[g.seat - 1],
          label: guesses.length > 4 ? undefined : state.players.find((p) => p.seat === g.seat)?.name,
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [answer, guesses.length],
  )

  if (!current || (phase !== 'guess' && phase !== 'reveal')) return null
  return (
    <>
      <div className="photo-status">
        <Strip state={state} />
        <p>
          <span>
            צילום <bdi dir="ltr">{round}/5</bdi>
          </span>
          {phase === 'guess' && <Clock seconds={seconds} />}
        </p>
      </div>
      {phase === 'guess' && (
        <GuessBoard
          photo={{ id: current.photo!, ratio: current.ratio! }}
          pin={pin}
          year={year}
          color={COLORS[state.mySeat - 1]}
          locked={locked}
          onPin={place}
          onYear={setYear}
          onGuess={lock}
          waiting={waitingText(state, (p) => p.locked)}
        />
      )}
      {answer && (
        <PhotoResult answer={answer} entries={entries}>
          <ol className="photo-players">
            {state.players
              .filter((p) => p.playing)
              .map((p) => ({ p, g: guesses.find((g) => g.seat === p.seat) }))
              .sort((a, b) => (b.g?.points ?? -1) - (a.g?.points ?? -1))
              .map(({ p, g }) => (
                <li key={p.seat}>
                  <Dot seat={p.seat} />
                  <span className="who">{p.name}</span>
                  <small>
                    {g?.year ? <bdi>{g.year}</bdi> : 'בלי שנה'}, {g?.km != null ? kmText(g.km) : 'בלי סיכה'}
                  </small>
                  <b>
                    <bdi dir="ltr">+{number.format(g?.points ?? 0)}</bdi>
                  </b>
                </li>
              ))}
          </ol>
          <ReadyButton state={state} me={me} label={round === 5 ? 'לתוצאה הסופית' : 'לצילום הבא'} onReady={onReady} />
        </PhotoResult>
      )}
    </>
  )
}
